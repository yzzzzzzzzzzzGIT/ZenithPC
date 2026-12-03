import fs from 'fs/promises'
import fsSync from 'fs'
import path from 'path'
import crypto from 'crypto'
import { spawn, spawnSync } from 'child_process'
import { GamePaths } from './GamePaths.js'
import { readZip } from './Zip.js'

/**
 * EasyTier 内核管理（私人聊天使用）
 *
 * 职责：
 *  - 首次使用按需下载 EasyTier 内核（Windows x64 zip）
 *  - 校验 SHA256 后解压到 <LauncherRoot>/runtime/easytier
 *  - 以 sidecar 进程方式启动，解析虚拟 IP 与成员列表
 *
 * 注意：创建虚拟网卡（wintun）需要管理员权限；未以管理员运行时
 * 会把错误原样上报给渲染层提示用户。
 */

const VERSION = 'v2.6.4'
const ASSET = `easytier-windows-x86_64-${VERSION}.zip`
const SHA256 = '27af91e270e554709b048bd32327fefd2dfce5062ae1e8701af7550c6f525f84'
const DOWNLOAD_URLS = [
  `https://github.com/EasyTier/EasyTier/releases/download/${VERSION}/${ASSET}`,
  `https://ghfast.top/https://github.com/EasyTier/EasyTier/releases/download/${VERSION}/${ASSET}`,
  `https://gh-proxy.com/https://github.com/EasyTier/EasyTier/releases/download/${VERSION}/${ASSET}`
]

const POLL_INTERVAL = 3000
const DOWNLOAD_TIMEOUT = 300000

export class EasyTierService {
  static _state = {
    installed: false,
    version: '',
    status: 'idle', // idle | downloading | starting | online | error
    downloadProgress: 0,
    downloadStage: '',
    virtualIp: '',
    peers: [],
    room: '',
    hostname: '',
    errorType: '',
    errorMessage: ''
  }

  static _listeners = new Set()
  static _child = null
  static _pollTimer = null
  static _manualStop = false
  static _retries = 0
  static _output = ''
  static _startToken = 0

  /* ---------------- 状态订阅 ---------------- */

  static onState(cb) {
    if (typeof cb === 'function') this._listeners.add(cb)
  }

  static offState(cb) {
    this._listeners.delete(cb)
  }

  static _emit(patch = {}) {
    Object.assign(this._state, patch)
    const snapshot = this.getStateSnapshot()
    for (const cb of this._listeners) {
      try {
        cb(snapshot)
      } catch {
        /* 忽略单个订阅者异常 */
      }
    }
    return snapshot
  }

  static getStateSnapshot() {
    return {
      ...this._state,
      peers: this._state.peers.map((p) => ({ ...p }))
    }
  }

  static async getState() {
    const installed = await this._isInstalled()
    return this._emit({ installed, version: VERSION })
  }

  /* ---------------- 路径 ---------------- */

  static installDir() {
    return path.join(GamePaths.LauncherRoot, 'runtime', 'easytier', VERSION.replace(/^v/, ''))
  }

  static corePath() {
    return this._findSync('easytier-core.exe')
  }

  static cliPath() {
    return this._findSync('easytier-cli.exe')
  }

  static _findSync(name) {
    const root = this.installDir()
    const direct = path.join(root, name)
    if (fsSync.existsSync(direct)) return direct
    const stack = [{ dir: root, depth: 0 }]
    while (stack.length) {
      const { dir, depth } = stack.pop()
      if (depth > 3) continue
      let entries = []
      try {
        entries = fsSync.readdirSync(dir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const e of entries) {
        const full = path.join(dir, e.name)
        if (e.isDirectory()) stack.push({ dir: full, depth: depth + 1 })
        else if (e.name.toLowerCase() === name.toLowerCase()) return full
      }
    }
    return ''
  }

  static async _isInstalled() {
    return !!(this.corePath() && this.cliPath())
  }

  /** 当前进程是否具备管理员权限（Windows 下用 net session 探测） */
  static _isElevated() {
    if (process.platform !== 'win32') return true
    try {
      const res = spawnSync('net', ['session'], { windowsHide: true, timeout: 4000 })
      return res.status === 0
    } catch {
      return false
    }
  }

  /* ---------------- 下载与安装 ---------------- */

  static async download() {
    this._emit({
      status: 'downloading',
      downloadProgress: 0,
      downloadStage: 'preparing',
      errorType: '',
      errorMessage: ''
    })
    let tempZip = ''
    try {
      if (process.platform !== 'win32' || process.arch !== 'x64') {
        const msg = `当前系统/架构（${process.platform}/${process.arch}）暂不支持私聊内核`
        this._emit({ status: 'error', errorType: 'os', errorMessage: msg, downloadStage: '' })
        return { success: false, error: 'os', message: msg }
      }

      const dir = this.installDir()
      await fs.mkdir(dir, { recursive: true })

      let buffer = null
      const failures = []
      for (const url of DOWNLOAD_URLS) {
        try {
          this._emit({ downloadStage: 'downloading', downloadProgress: 0.02 })
          const res = await fetch(url, {
            headers: { 'User-Agent': 'ZenithPC-Launcher', Accept: '*/*' },
            redirect: 'follow',
            signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT)
          })
          if (!res.ok) {
            failures.push(`${url}: HTTP ${res.status}`)
            continue
          }
          buffer = await this._readWithProgress(res)
          break
        } catch (err) {
          failures.push(`${url}: ${err?.message || err}`)
        }
      }
      if (!buffer) throw new Error(`所有下载源均失败：${failures.join('；')}`)

      // SHA256 校验：防止下载被劫持 / 文件损坏
      this._emit({ downloadStage: 'verifying', downloadProgress: 0.82 })
      const actual = crypto.createHash('sha256').update(buffer).digest('hex')
      if (actual.toLowerCase() !== SHA256.toLowerCase()) {
        throw new Error(`内核校验失败（期望 ${SHA256.slice(0, 12)}…，实际 ${actual.slice(0, 12)}…）`)
      }

      this._emit({ downloadStage: 'extracting', downloadProgress: 0.88 })
      tempZip = path.join(dir, '_download.zip')
      await fs.writeFile(tempZip, buffer)
      const entries = await readZip(tempZip)
      for (const entry of entries) {
        const rel = entry.name.replace(/\\/g, '/').replace(/^\/+/, '')
        if (!rel || rel.includes('..')) continue
        const target = path.join(dir, rel)
        if (entry.dir) {
          await fs.mkdir(target, { recursive: true })
          continue
        }
        await fs.mkdir(path.dirname(target), { recursive: true })
        await fs.writeFile(target, entry.data)
      }

      this._emit({ downloadStage: 'installing', downloadProgress: 0.96 })
      if (!(await this._isInstalled())) throw new Error('内核解压后未找到 easytier-core.exe / easytier-cli.exe')

      this._emit({
        installed: true,
        version: VERSION,
        status: 'idle',
        downloadProgress: 1,
        downloadStage: 'complete',
        errorType: '',
        errorMessage: ''
      })
      return { success: true, version: VERSION, dir }
    } catch (err) {
      const msg = String(err?.message || err)
      const type = /fetch|network|timeout|ENOTFOUND|ECONN|下载源|HTTP/i.test(msg) ? 'network' : 'install'
      this._emit({ status: 'error', downloadStage: '', errorType: type, errorMessage: `内核下载失败：${msg}` })
      return { success: false, error: type, message: `内核下载失败：${msg}` }
    } finally {
      if (tempZip) {
        try {
          await fs.unlink(tempZip)
        } catch {
          /* 忽略 */
        }
      }
    }
  }

  static async _readWithProgress(res) {
    const chunks = []
    let received = 0
    const total = Number(res.headers.get('content-length') || 0)
    if (!res.body || typeof res.body.getReader !== 'function') {
      return Buffer.from(await res.arrayBuffer())
    }
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(Buffer.from(value))
      received += value.length
      if (total > 0) {
        const p = Math.min(0.8, 0.02 + (received / total) * 0.78)
        this._emit({ downloadProgress: p })
      }
    }
    return Buffer.concat(chunks)
  }

  /* ---------------- 启动 / 停止 ---------------- */

  /**
   * 启动内核
   * @param {{ room: string, secret: string, hostname: string, relay?: string }} opts
   */
  static async start(opts = {}) {
    const room = String(opts.room || '').trim()
    const secret = String(opts.secret || '').trim()
    const hostname = String(opts.hostname || '').trim()
    if (!room || !secret || !hostname) {
      return { success: false, error: 'invalid', message: '房间名、密钥、主机名不能为空' }
    }
    if (!(await this._isInstalled())) {
      const msg = '未安装 EasyTier 内核，请先下载'
      this._emit({ status: 'error', errorType: 'install', errorMessage: msg })
      return { success: false, error: 'not-installed', message: msg }
    }

    // 创建 wintun 虚拟网卡必须管理员权限，提前判断避免无谓等待
    if (!this._isElevated()) {
      const msg = '创建虚拟网卡需要管理员权限，请以管理员身份重新启动启动器后重试'
      this._emit({ status: 'error', errorType: 'admin', errorMessage: msg })
      return { success: false, error: 'admin', message: msg }
    }

    await this.stop()

    const core = this.corePath()
    const args = [
      '-d',
      '--network-name',
      room,
      '--network-secret',
      secret,
      '--hostname',
      hostname,
      '-i',
      '10.144.0.0/24'
    ]
    const relay = String(opts.relay || '').trim()
    if (relay) args.push('-p', relay)

    this._manualStop = false
    this._retries = 0
    this._output = ''
    this._secret = secret
    this._relay = relay
    const token = ++this._startToken
    this._emit({
      status: 'starting',
      room,
      hostname,
      virtualIp: '',
      peers: [],
      errorType: '',
      errorMessage: ''
    })

    try {
      const child = spawn(core, args, {
        cwd: this.installDir(),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })
      this._child = child
      child.stdout?.on('data', (d) => this._capture(d))
      child.stderr?.on('data', (d) => this._capture(d))
      child.on('error', (err) => {
        if (token !== this._startToken) return
        this._child = null
        this._emit({ status: 'error', errorType: 'os', errorMessage: `内核启动失败：${err?.message || err}` })
      })
      child.on('exit', (code) => this._handleExit(token, code))

      const ip = await this._waitForVirtualIp(token, 30000)
      if (token !== this._startToken) return { success: false, error: 'cancelled', message: '已取消' }
      if (!ip) {
        const detail = this._tailOutput()
        this._killChild()
        const adminHint = /admin|permission|access|wintun|driver|特权|拒绝/i.test(detail)
        const msg = adminHint
          ? '创建虚拟网卡失败：请以管理员身份运行启动器后重试'
          : detail
            ? `内核启动超时：${detail}`
            : '内核启动超时，请重试'
        this._emit({
          status: 'error',
          errorType: adminHint ? 'admin' : 'easytier',
          errorMessage: msg
        })
        return { success: false, error: adminHint ? 'admin' : 'timeout', message: msg }
      }

      this._emit({ status: 'online', virtualIp: ip, errorType: '', errorMessage: '' })
      this._startPolling(token)
      return { success: true, virtualIp: ip }
    } catch (err) {
      this._child = null
      this._emit({ status: 'error', errorType: 'os', errorMessage: `内核启动异常：${err?.message || err}` })
      return { success: false, error: 'os', message: `内核启动异常：${err?.message || err}` }
    }
  }

  static async stop() {
    this._manualStop = true
    this._startToken++
    this._stopPolling()
    this._killChild()
    if (this._state.status !== 'idle') {
      this._emit({ status: 'idle', virtualIp: '', peers: [], room: '', hostname: '' })
    }
    return { success: true }
  }

  static _killChild() {
    const child = this._child
    this._child = null
    if (!child || !child.pid) return
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
      } else {
        child.kill('SIGKILL')
      }
    } catch {
      try {
        child.kill()
      } catch {
        /* 忽略 */
      }
    }
  }

  static _capture(data) {
    this._output += String(data)
    if (this._output.length > 20000) this._output = this._output.slice(-12000)
  }

  static _tailOutput() {
    const lines = this._output
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^\s*$/.test(l))
    return lines.slice(-4).join(' | ').slice(0, 600)
  }

  static _handleExit(token, code) {
    if (token !== this._startToken) return
    this._child = null
    this._stopPolling()
    if (this._manualStop) return
    // 异常退出：最多自动重启 3 次
    if (this._retries < 3 && this._state.status === 'online') {
      this._retries++
      const room = this._state.room
      const hostname = this._state.hostname
      this._emit({ status: 'starting', errorType: '', errorMessage: '' })
      setTimeout(() => {
        this.start({ room, secret: this._secret, hostname, relay: this._relay }).catch(() => {})
      }, 3000)
      return
    }
    this._emit({
      status: 'error',
      errorType: 'easytier',
      errorMessage: `内核已退出（代码 ${code == null ? '未知' : code}）`
    })
  }

  /* ---------------- 轮询虚拟网络状态 ---------------- */

  static _startPolling(token) {
    this._stopPolling()
    const tick = async () => {
      if (token !== this._startToken) return
      try {
        const info = await this._query()
        if (token !== this._startToken) return
        this._emit({
          virtualIp: info.virtualIp || this._state.virtualIp,
          peers: info.peers,
          status: 'online'
        })
      } catch {
        /* 单次查询失败不影响运行 */
      }
      if (token === this._startToken) this._pollTimer = setTimeout(tick, POLL_INTERVAL)
    }
    this._pollTimer = setTimeout(tick, 1200)
  }

  static _stopPolling() {
    if (this._pollTimer) clearTimeout(this._pollTimer)
    this._pollTimer = null
  }

  static async _waitForVirtualIp(token, timeout) {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      if (token !== this._startToken) return ''
      if (!this._child) return ''
      try {
        const info = await this._query()
        if (info.virtualIp) return info.virtualIp
      } catch {
        /* 继续等待 */
      }
      await new Promise((r) => setTimeout(r, 1000))
    }
    return ''
  }

  /** 执行 easytier-cli，返回节点的虚拟 IP 与成员列表 */
  static async _query() {
    const cli = this.cliPath()
    if (!cli) return { virtualIp: '', peers: [] }
    const [nodeOut, peerOut] = await Promise.all([
      this._run(cli, ['node']).catch(() => ''),
      this._run(cli, ['peer']).catch(() => '')
    ])
    const peers = this._parsePeers(peerOut, this._state.hostname)
    let virtualIp = this._parseVirtualIp(nodeOut)
    if (!virtualIp) {
      const self = peers.find((p) => p.hostname === this._state.hostname)
      if (self) virtualIp = self.ipv4
    }
    return { virtualIp, peers: peers.filter((p) => p.ipv4 !== virtualIp) }
  }

  static _parseVirtualIp(text) {
    const m = String(text || '').match(/Virtual\s*IP[^\d]{0,24}(\d{1,3}(?:\.\d{1,3}){3})/i)
    return m ? m[1] : ''
  }

  static _parsePeers(text, selfHost) {
    const rows = []
    for (const raw of String(text || '').split(/\r?\n/)) {
      if (!raw.includes('|')) continue
      const cells = raw
        .split('|')
        .map((c) => c.trim())
        .filter((c) => c !== '')
      if (cells.length < 2) continue
      const ipv4 = cells[0]
      if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ipv4)) continue
      const hostname = cells[1] || ''
      if (!hostname || hostname === selfHost) continue
      const lat = Number(cells[3])
      rows.push({
        ipv4,
        hostname,
        latency: Number.isFinite(lat) ? Math.round(lat) : 0,
        tunnel: cells[7] || '',
        natType: cells[8] || ''
      })
    }
    return rows
  }

  static _run(cmd, args) {
    return new Promise((resolve, reject) => {
      let out = ''
      let done = false
      const child = spawn(cmd, args, { windowsHide: true })
      const timer = setTimeout(() => {
        if (done) return
        done = true
        try {
          child.kill()
        } catch {
          /* 忽略 */
        }
        reject(new Error('timeout'))
      }, 5000)
      child.stdout?.on('data', (d) => {
        out += String(d)
      })
      child.stderr?.on('data', (d) => {
        out += String(d)
      })
      child.on('error', (err) => {
        if (done) return
        done = true
        clearTimeout(timer)
        reject(err)
      })
      child.on('exit', () => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve(out)
      })
    })
  }

  /** 记录本次启动参数，供崩溃自动重启复用 */
  static rememberSession(secret, relay) {
    this._secret = secret
    this._relay = relay
  }
}

export default EasyTierService
