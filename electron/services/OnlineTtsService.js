/**
 * 在线语音合成服务（主进程侧，零体积）。
 *
 * - 使用百度翻译网页端公开的朗读接口，无需 Key、无需登录；
 * - 返回 MP3 base64，由渲染层 <audio> 在启动器内播放（不启动任何浏览器进程）；
 * - 结果按文本做 LRU 缓存，重复句子不再请求；
 * - 需要联网；失败时返回明确错误，由渲染层跳过该句。
 */
import { net } from 'electron'

const ENDPOINT = 'https://fanyi.baidu.com/gettts'
const TIMEOUT_MS = 15000
const MAX_CONCURRENT = 3
const CACHE_MAX = 80

/** 已完成的合成结果：文本 -> dataUrl */
const cache = new Map()
/** 正在进行的请求：文本 -> Promise，避免同一句重复发起 */
const inflight = new Map()
let active = 0
const waiters = []

function takeSlot() {
  if (active < MAX_CONCURRENT) {
    active++
    return Promise.resolve()
  }
  return new Promise((resolve) => waiters.push(resolve))
}

function releaseSlot() {
  active--
  const next = waiters.shift()
  if (next) {
    active++
    next()
  }
}

function buildUrl(text, spd) {
  // lan=zh 中文；spd 1~5，越大越快
  return `${ENDPOINT}?lan=zh&text=${encodeURIComponent(text)}&spd=${spd}&source=web`
}

async function requestOnce(text, spd) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await net.fetch(buildUrl(text, spd), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
        Referer: 'https://fanyi.baidu.com/'
      }
    })
    if (!res.ok) throw new Error('语音服务返回 HTTP ' + res.status)
    const type = String(res.headers.get('content-type') || '')
    const buf = Buffer.from(await res.arrayBuffer())
    if (!buf.length) throw new Error('语音服务返回空数据')
    // 出错时百度会返回 JSON（{"code":...}），不是音频
    if (type.includes('json') || buf[0] === 0x7b) throw new Error('语音服务拒绝了该请求')
    return buf
  } finally {
    clearTimeout(timer)
  }
}

async function requestWithRetry(text, spd) {
  let lastErr = null
  for (let i = 0; i < 2; i++) {
    try {
      return await requestOnce(text, spd)
    } catch (e) {
      lastErr = e
      if (i === 0) await new Promise((r) => setTimeout(r, 600))
    }
  }
  throw lastErr || new Error('语音合成失败')
}

/** 合成一段文本 → data:audio/mpeg;base64,... */
export async function synthesize(text, opts = {}) {
  const content = String(text || '').trim()
  if (!content) throw new Error('文本为空')
  const spd = Math.max(1, Math.min(5, Math.round(Number(opts.spd) || 5)))

  const cacheKey = spd + '|' + content
  const cached = cache.get(cacheKey)
  if (cached) return cached

  const running = inflight.get(cacheKey)
  if (running) return running

  const task = (async () => {
    await takeSlot()
    try {
      const buf = await requestWithRetry(content, spd)
      const dataUrl = 'data:audio/mpeg;base64,' + buf.toString('base64')
      cache.set(cacheKey, dataUrl)
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
      return dataUrl
    } finally {
      releaseSlot()
    }
  })()

  inflight.set(cacheKey, task)
  try {
    return await task
  } finally {
    inflight.delete(cacheKey)
  }
}

const OnlineTtsService = { synthesize }
export default OnlineTtsService
