import https from 'https'
import http from 'http'
import fs from 'fs/promises'
import fsSync from 'fs'
import crypto from 'crypto'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { MirrorService } from './MirrorService.js'
import { NetworkProxy } from './NetworkProxy.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** 分片下载的最小文件大小（1MB 以下走单连接，避免小文件多线程反而更慢） */
const MIN_CHUNK_SIZE = 1024 * 1024
/** 每个分片的最小大小，避免碎片过多 */
const MIN_PART_SIZE = 512 * 1024

/**
 * 下载控制令牌：支持取消 / 暂停 / 继续 / 限速。
 * 通过 fetch 的 signal 实现取消，通过读取循环中的 await 门闸实现真正的暂停与限速
 * （暂停时不读取流，TCP 背压会让服务器暂停发送，不浪费流量）。
 */
export class DownloadControl {
  constructor() {
    this.aborted = false
    this.paused = false
    /** 每秒允许的字节数，0 表示不限速 */
    this.rateLimit = 0
    this._ac = new AbortController()
    this.signal = this._ac.signal
    this._waiters = []
    this._throttleStart = 0
    this._throttleBytes = 0
  }

  /** 取消下载（不可恢复） */
  abort() {
    this.aborted = true
    this.paused = false
    this._flush()
    try {
      this._ac.abort()
    } catch {
      /* ignore */
    }
  }

  /** 暂停下载 */
  pause() {
    if (this.aborted) return
    this.paused = true
  }

  /** 继续下载 */
  resume() {
    if (this.aborted) return
    this.paused = false
    this._flush()
  }

  /** 设置限速（字节/秒），0 表示不限速 */
  setRateLimit(bytesPerSec) {
    this.rateLimit = Math.max(0, Number(bytesPerSec) || 0)
    this._throttleStart = Date.now()
    this._throttleBytes = 0
  }

  _flush() {
    const waiters = this._waiters
    this._waiters = []
    for (const resolve of waiters) resolve()
  }

  /** 暂停门闸：暂停时挂起，取消时抛错 */
  async gate() {
    if (this.aborted) throw new Error('Download cancelled')
    while (this.paused && !this.aborted) {
      await new Promise((resolve) => this._waiters.push(resolve))
    }
    if (this.aborted) throw new Error('Download cancelled')
  }

  /** 限速：按累计字节与耗时进行节流 */
  async throttle(bytes) {
    if (!this.rateLimit) return
    const now = Date.now()
    if (!this._throttleStart) {
      this._throttleStart = now
      this._throttleBytes = 0
    }
    this._throttleBytes += bytes
    const elapsed = now - this._throttleStart
    const expected = (this._throttleBytes / this.rateLimit) * 1000
    if (expected > elapsed) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(1000, Math.ceil(expected - elapsed))))
    }
    if (Date.now() - this._throttleStart > 1000) {
      this._throttleStart = Date.now()
      this._throttleBytes = 0
    }
  }
}

/**
 * 下载文件到本地，支持 SHA1/大小校验、多线程（分片）下载、自动重试。
 * 与 PCL 一致：对支持 Range 的服务器启用多线程分片下载，显著提速。
 */
export class DownloadService {
  constructor(httpClient = null, threads = 0) {
    this.httpClient = httpClient
    // 默认 16 线程（用户可在设置中调整；大文件分片并发显著提速）
    this.threads = threads > 0 ? threads : 16
  }

  static createClient() {
    // Node.js 原生 HTTP 客户端
    return {
      get: (url, options = {}) => new Promise((resolve, reject) => {
        const client = url.startsWith('https') ? https : http
        const parsed = new URL(url)
        const reqOptions = {
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
          path: parsed.pathname + parsed.search,
          method: 'GET',
          headers: {
            'User-Agent': 'ZenithPC/1.0',
            ...options.headers
          }
        }
        const req = client.request(reqOptions, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            resolve({ redirect: res.headers.location, statusCode: res.statusCode })
          } else {
            resolve(res)
          }
        })
        req.on('error', reject)
        req.setTimeout(30000, () => {
          req.destroy(new Error('Request timeout'))
        })
      }),
      post: (url, body, options = {}) => new Promise((resolve, reject) => {
        const client = url.startsWith('https') ? https : http
        const parsed = new URL(url)
        const reqOptions = {
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
          path: parsed.pathname + parsed.search,
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'ZenithPC/1.0',
            ...options.headers
          }
        }
        const req = client.request(reqOptions, (res) => resolve(res))
        req.on('error', reject)
        req.write(body)
        req.end()
      })
    }
  }

  /**
   * 下载 url 到 dest。跳过判断优先级：文件大小匹配 > SHA1 匹配
   */
  async downloadAsync(url, dest, sha1 = null, size = 0, progress = null, ct = null) {
    // 快速跳过：大小匹配即信任
    try {
      const stat = await fs.stat(dest)
      if (size > 0 && stat.size === size) return
      if (size <= 0 && sha1) {
        const currentSha1 = await this.computeSha1(dest)
        if (currentSha1.toLowerCase() === sha1.toLowerCase()) return
      }
    } catch {
      // 文件不存在，继续下载
    }

    // 确保镜像健康状态已探测（未探测时 rewrite 会保守地走官方源）
    try {
      await MirrorService.probe()
    } catch {
      /* 探测失败按官方源处理 */
    }

    let candidates = []
    const isForgeMaven = url.includes('maven.minecraftforge.net') ||
                         url.includes('files.minecraftforge.net') ||
                         url.includes('maven.neoforged.net')

    if (isForgeMaven) {
      // 针对 Forge/NeoForge 的 Maven 源，即使全局镜像关闭，也优先尝试镜像（官方源在国内极慢）
      let bmclUrl = url
      if (url.includes('maven.minecraftforge.net')) {
        bmclUrl = url.replace('https://maven.minecraftforge.net', 'https://bmclapi2.bangbang93.com/maven')
      } else if (url.includes('files.minecraftforge.net/maven')) {
        bmclUrl = url.replace('https://files.minecraftforge.net/maven', 'https://bmclapi2.bangbang93.com/maven')
      } else if (url.includes('maven.neoforged.net/releases')) {
        bmclUrl = url.replace('https://maven.neoforged.net/releases', 'https://bmclapi2.bangbang93.com/maven')
      }
      
      if (bmclUrl !== url) {
        candidates = [bmclUrl, url]
      } else {
        candidates = [url]
      }
    } else {
      const mirrored = MirrorService.rewrite(url)
      const isMirrored = mirrored !== url
      candidates = isMirrored ? [mirrored, url] : [url]
    }

    const maxRetries = 3

    let lastError = null
    for (let ci = 0; ci < candidates.length; ci++) {
      const candidateUrl = candidates[ci]
      // 镜像候选只试 1 次（劣化时快速回退官方，避免每个文件都等满重试）
      const isMirrorCandidate = candidates.length > 1 && ci === 0
      const attempts = isMirrorCandidate ? 1 : maxRetries
      for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
          await this.downloadOnce(candidateUrl, dest, sha1, size, progress, ct, isMirrorCandidate)
          return
        } catch (err) {
          lastError = err
          console.error(
            `[下载失败] ${path.basename(dest)} <- ${candidateUrl}（尝试 ${attempt}/${attempts}）：${err?.name || ''} ${err?.message || err}`
          )
          if (ct?.aborted) throw new Error('Download cancelled')
          // 镜像失败：立即标记不健康，后续全部走官方源
          if (isMirrorCandidate) MirrorService.markUnhealthy()

          // 如果本次是官方源的第一次失败，稍微等一下再重试
          if (!isMirrorCandidate && attempt < attempts) {
            await new Promise(r => setTimeout(r, 2000))
          }
        }
      }
    }
    if (lastError) {
      const e = new Error(`${lastError.message || lastError}（${path.basename(dest)}）`)
      e.cause = lastError
      throw e
    }
    return
  }

  /**
   * 单次下载：优先多线程分片，服务器不支持 Range 时回退单连接。
   */
  async downloadOnce(url, dest, sha1, size = 0, progress = null, ct = null, isMirror = false) {
    const destDir = path.dirname(dest)
    await fs.mkdir(destDir, { recursive: true })

    // 已知是小文件时无需探测，直接单连接下载（避免多余的一次请求）
    if (size > 0 && size < MIN_CHUNK_SIZE) {
      await this._downloadSingle(url, dest, size, progress, ct, isMirror)
      if (sha1) {
        const computed = await this.computeSha1(dest)
        if (computed.toLowerCase() !== sha1.toLowerCase()) {
          await fs.unlink(dest).catch(() => {})
          throw new Error(`SHA1 mismatch for ${dest}`)
        }
      }
      return
    }

    // 探测是否支持 Range，以及文件总大小
    let probe = { range: false, total: 0 }
    try {
      probe = await this._probe(url, ct, isMirror)
    } catch (err) {
      // 探测失败（如服务器不支持 Range 探测）时直接走单连接
      if (ct?.aborted) throw err
      probe = { range: false, total: 0 }
    }

    const total = probe.total
    const useParallel =
      probe.range &&
      total >= MIN_CHUNK_SIZE &&
      this.threads > 1 &&
      Math.floor(total / this.threads) >= MIN_PART_SIZE

    if (useParallel) {
      try {
        await this._downloadParallel(url, dest, total, progress, ct)
      } catch (err) {
        // 分片失败（某个分片反复超时 / 服务器对并发连接不稳定）时，
        // 降级为单连接重下一次，通常更稳。取消操作不降级。
        if (ct?.aborted) throw err
        console.error(`[分片回退单连接] ${path.basename(dest)}：${err?.message || err}`)
        if (progress) progress({ done: 0, total })
        await this._downloadSingle(url, dest, total, progress, ct)
      }
    } else {
      await this._downloadSingle(url, dest, total, progress, ct)
    }

    // SHA1 校验
    if (sha1) {
      const computed = await this.computeSha1(dest)
      if (computed.toLowerCase() !== sha1.toLowerCase()) {
        await fs.unlink(dest).catch(() => {})
        throw new Error(`SHA1 mismatch for ${dest}`)
      }
    }
  }

  /**
   * 组合「用户取消信号」与「超时信号」。
   * 注：这里用于「探测」这种只读响应头的短请求，总耗时超时即可。
   */
  _signal(ct, timeoutMs) {
    const signals = []
    if (ct?.signal) signals.push(ct.signal)
    signals.push(AbortSignal.timeout(timeoutMs))
    return signals.length === 1 ? signals[0] : AbortSignal.any(signals)
  }

  /**
   * 创建「空闲超时」信号。
   * 下载大文件（如 Forge 安装器）时，国内网络可能只有几十 KB/s，
   * 如果按总耗时限制（例如 120 秒），大文件必然被强行中断。
   * 这里改为只要在 idleMs 内有数据到达，就不断重置计时器，永不超时；
   * 只有当连接挂起（例如彻底卡死）超过 idleMs 才触发中止。
   */
  _createIdleSignal(ct, idleMs) {
    const ac = new AbortController()
    let timer = null

    const reset = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        ac.abort(new DOMException('Idle timeout', 'TimeoutError'))
      }, idleMs)
    }
    reset()

    if (ct?.signal) {
      ct.signal.addEventListener('abort', () => ac.abort(ct.signal.reason), { once: true })
    }

    return {
      signal: ac.signal,
      reset,
      dispose: () => {
        if (timer) clearTimeout(timer)
      }
    }
  }

  /* ================= 探测 ================= */

  async _probe(url, ct, isMirror = false) {
    const isDomestic = /bangbang93\.com|bmclapi/i.test(url)
    const dispatcher = isDomestic ? await NetworkProxy.getDirectAgent() : undefined
    const res = await fetch(url, {
      headers: { 'User-Agent': 'ZenithPC/1.0', Range: 'bytes=0-0' },
      signal: this._signal(ct, 10000),
      ...(dispatcher ? { dispatcher } : {})
    })
    if (!res.ok && res.status !== 206) {
      if (res.status === 404 || res.status === 403) {
        throw new Error(`File not found (HTTP ${res.status}): ${url}`)
      }
      throw new Error(`HTTP ${res.status}: ${url}`)
    }

    let range = false
    let total = 0
    if (res.status === 206) {
      range = true
      const cr = res.headers.get('content-range') || ''
      const m = cr.match(/\/(\d+)\s*$/)
      total = m ? parseInt(m[1], 10) : parseInt(res.headers.get('content-length') || '0', 10) || 0
    } else {
      range = String(res.headers.get('accept-ranges') || '').toLowerCase() === 'bytes'
      total = parseInt(res.headers.get('content-length') || '0', 10) || 0
    }

    try {
      await res.body?.cancel()
    } catch {
      /* ignore */
    }
    return { range, total, status: res.status }
  }

  /* ================= 单连接下载 ================= */

  async _downloadSingle(url, dest, knownTotal, progress, ct) {
    const idle = this._createIdleSignal(ct, 30000)
    const isDomestic = /bangbang93\.com|bmclapi/i.test(url)
    const dispatcher = isDomestic ? await NetworkProxy.getDirectAgent() : undefined
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'ZenithPC/1.0' },
        signal: idle.signal,
        ...(dispatcher ? { dispatcher } : {})
      })
      if (!res.ok) {
        if (res.status === 404 || res.status === 403) {
          throw new Error(`File not found (HTTP ${res.status}): ${url}`)
        }
        throw new Error(`HTTP ${res.status}: ${url}`)
      }

      const total = knownTotal || parseInt(res.headers.get('content-length') || '0', 10) || 0
      const fh = await fs.open(dest, 'w')
      let downloaded = 0
      let lastCheckBytes = 0
      let lastCheckTime = Date.now()
      try {
        const reader = res.body.getReader()
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (ct?.aborted) throw new Error('Download cancelled')
          if (ct?.gate) await ct.gate()
          await fh.write(value)
          downloaded += value.length
          if (progress) progress({ done: downloaded, total })
          if (ct?.throttle) await ct.throttle(value.length)
          idle.reset()

          // 速度极低检测：每 10 秒检查一次，如果平均速度 < 2KB/s 则主动中断
          const now = Date.now()
          if (now - lastCheckTime > 10000) {
            const bytesSinceLast = downloaded - lastCheckBytes
            const speed = bytesSinceLast / ((now - lastCheckTime) / 1000)
            if (speed < 2048 && (total <= 0 || downloaded < total)) {
              throw new Error(`Download too slow (${Math.round(speed)} B/s)`)
            }
            lastCheckBytes = downloaded
            lastCheckTime = now
          }
        }
      } finally {
        await fh.close()
      }
    } finally {
      idle.dispose()
    }
  }

  /* ================= 多线程分片下载 ================= */

  async _downloadParallel(url, dest, total, progress, ct) {
    // 分片数取「用户线程数」与「文件大小 / 每片最小大小」的较小值，
    // 且不超过 8：过多并发连接（尤其对 Forge/第三方 maven）反而容易被限流而超时。
    const bySize = Math.max(1, Math.floor(total / MIN_PART_SIZE))
    const count = Math.max(1, Math.min(this.threads, bySize, 16))
    const partSize = Math.ceil(total / count)
    const ranges = []
    for (let i = 0; i < count; i++) {
      const start = i * partSize
      const end = Math.min(total - 1, start + partSize - 1)
      if (start > end) break
      ranges.push({ start, end })
    }

    const fh = await fs.open(dest, 'w')
    const doneArr = new Array(ranges.length).fill(0)
    const report = () => {
      if (!progress) return
      let sum = 0
      for (const n of doneArr) sum += n
      progress({ done: sum, total })
    }

    try {
      await Promise.all(
        ranges.map((r, idx) => this._downloadRangeWithRetry(url, fh, r, (n) => {
          doneArr[idx] = n
          report()
        }, ct))
      )
    } finally {
      await fh.close()
    }
  }

  async _downloadRangeWithRetry(url, fh, range, onBytes, ct) {
    let lastError = null
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await this._downloadRange(url, fh, range, onBytes, ct)
        return
      } catch (err) {
        lastError = err
        console.error(
          `[分片失败] ${url} [${range.start}-${range.end}]（尝试 ${attempt + 1}）：${err?.name || ''} ${err?.message || err}`
        )
        if (ct?.aborted) throw new Error('Download cancelled')
        onBytes(0)
      }
    }
    throw lastError
  }

  async _downloadRange(url, fh, { start, end }, onBytes, ct) {
    const idle = this._createIdleSignal(ct, 30000)
    const isDomestic = /bangbang93\.com|bmclapi/i.test(url)
    const dispatcher = isDomestic ? await NetworkProxy.getDirectAgent() : undefined
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'ZenithPC/1.0', Range: `bytes=${start}-${end}` },
        signal: idle.signal,
        ...(dispatcher ? { dispatcher } : {})
      })
      if (res.status !== 206 && res.status !== 200) {
        throw new Error(`HTTP ${res.status}: ${url}`)
      }

      const expect = end - start + 1
      const reader = res.body.getReader()
      let pos = start
      let got = 0
      let lastCheckBytes = 0
      let lastCheckTime = Date.now()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (ct?.aborted) throw new Error('Download cancelled')
        if (ct?.gate) await ct.gate()
        await fh.write(value, 0, value.length, pos)
        pos += value.length
        got += value.length
        onBytes(got)
        if (ct?.throttle) await ct.throttle(value.length)
        idle.reset()

        const now = Date.now()
        if (now - lastCheckTime > 10000) {
          const bytesSinceLast = got - lastCheckBytes
          const speed = bytesSinceLast / ((now - lastCheckTime) / 1000)
          if (speed < 2048 && got < expect) {
            throw new Error(`Download too slow (${Math.round(speed)} B/s)`)
          }
          lastCheckBytes = got
          lastCheckTime = now
        }
      }

      if (got !== expect) {
        throw new Error(`Range incomplete: expected ${expect} got ${got}`)
      }
    } finally {
      idle.dispose()
    }
  }

  /* ================= 校验 ================= */

  async computeSha1(filePath) {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha1')
      const stream = fsSync.createReadStream(filePath)
      stream.on('data', (d) => hash.update(d))
      stream.on('end', () => resolve(hash.digest('hex')))
      stream.on('error', reject)
    })
  }
}

export default DownloadService

