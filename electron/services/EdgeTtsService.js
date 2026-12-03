/**
 * 微软 Edge「大声朗读」在线合成服务（主进程侧，零体积、无需 Key）。
 *
 * - WebSocket 直连微软朗读接口，带 Sec-MS-GEC v2 签名（见 msGec.js）；
 * - 返回 MP3 base64，由渲染层 <audio> 在启动器内播放，不启动浏览器进程；
 * - 支持选择微软全部中文音色、语速、音调（服务端 SSML prosody）；
 * - 需要联网；失败时由调用方回退到百度在线。
 */
import WebSocket from 'ws'
import { generateSecMsGec, TRUSTED_CLIENT_TOKEN } from './msGec.js'

const WSS_BASE = 'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1'
const GEC_VERSION = '2-143.0.3650.75'
const TIMEOUT_MS = 20000
const CACHE_MAX = 60
const MAX_CONCURRENT = 3

const cache = new Map()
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
  const next = waiters.shift()
  if (next) next()
  else active--
}

function connId() {
  return crypto.randomUUID().replace(/-/g, '').toUpperCase()
}

function timestamp() {
  return new Date().toUTCString().replace('GMT', 'GMT+0000 (Coordinated Universal Time)')
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** 语速：1~5 → -40%~+40% */
function rateOf(spd) {
  const map = { 1: '-40%', 2: '-20%', 3: '+0%', 4: '+20%', 5: '+40%' }
  const n = Math.max(1, Math.min(5, Math.round(Number(spd) || 5)))
  return map[n]
}

/** 音调：-20~20 → -20%~+20% */
function pitchOf(pitch) {
  const n = Math.max(-20, Math.min(20, Math.round(Number(pitch) || 0)))
  return (n >= 0 ? '+' : '') + n + '%'
}

function buildConfig() {
  const json = JSON.stringify({
    context: {
      synthesis: {
        audio: {
          metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' },
          outputFormat: 'audio-24khz-48kbitrate-mono-mp3'
        }
      }
    }
  })
  return (
    `X-Timestamp:${timestamp()}\r\n` +
    'Content-Type:application/json; charset=utf-8\r\n' +
    'Path:speech.config\r\n\r\n' +
    json
  )
}

/** 情感风格/角色属性；仅部分音色支持，不支持的音色由调用方回退 */
function expressAttrs(express) {
  if (!express) return ''
  const style = String(express.style || '').trim()
  const role = String(express.role || '').trim()
  if (!style && !role) return ''
  const deg = Math.max(0.01, Math.min(2, Number(express.styledegree) || 1))
  const styleAttr = ` style='${style || 'general'}' styledegree='${deg}'`
  const roleAttr = role ? ` role='${role}'` : ''
  return styleAttr + roleAttr
}

function buildSsml(text, voice, rate, pitch, express) {
  const attrs = expressAttrs(express)
  const prosody =
    `<prosody rate='${rate}' pitch='${pitch}' volume='+0%'>` + escapeXml(text) + '</prosody>'
  const inner = attrs ? `<mstts:express-as${attrs}>${prosody}</mstts:express-as>` : prosody
  const body =
    "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xmlns:mstts='https://www.w3.org/2001/mstts' xml:lang='zh-CN'>" +
    `<voice name='${voice}'>${inner}</voice></speak>`
  return (
    `X-RequestId:${connId()}\r\n` +
    'Content-Type:application/ssml+xml\r\n' +
    `X-Timestamp:${timestamp()}Z\r\n` +
    'Path:ssml\r\n\r\n' +
    body
  )
}

/** 单次合成，返回 MP3 Buffer */
function synthesizeOnce(text, voice, rate, pitch, express) {
  return new Promise((resolve, reject) => {
    const token = generateSecMsGec()
    const url =
      `${WSS_BASE}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
      `&Sec-MS-GEC=${encodeURIComponent(token)}` +
      `&Sec-MS-GEC-Version=${GEC_VERSION}` +
      `&ConnectionId=${connId()}`

    let ws
    try {
      ws = new WebSocket(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
          Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold'
        }
      })
    } catch (e) {
      reject(e)
      return
    }

    const chunks = []
    let settled = false
    const timer = setTimeout(() => finish(new Error('语音合成超时')), TIMEOUT_MS)

    function finish(err) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { ws.close() } catch { /* 忽略 */ }
      if (err) reject(err)
      else if (!chunks.length) reject(new Error('未收到音频数据'))
      else resolve(Buffer.concat(chunks))
    }

    ws.on('open', () => {
      ws.send(buildConfig())
      ws.send(buildSsml(text, voice, rate, pitch, express))
    })

    ws.on('message', (data, isBinary) => {
      try {
        if (isBinary) {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)
          if (buf.length < 2) return
          const headerLen = buf.readUInt16BE(0)
          const header = buf.subarray(2, 2 + headerLen).toString('utf8')
          if (/Path:\s*audio/i.test(header)) {
            const payload = buf.subarray(2 + headerLen)
            if (payload.length) chunks.push(payload)
          }
        } else if (data.toString('utf8').includes('turn.end')) {
          finish(null)
        }
      } catch {
        /* 忽略单帧解析错误 */
      }
    })

    ws.on('unexpected-response', (_req, res) => {
      finish(new Error('握手失败 HTTP ' + res.statusCode))
      res.resume()
    })
    ws.on('error', (e) => finish(e))
    ws.on('close', () => {
      if (!settled) finish(chunks.length ? null : new Error('连接提前关闭'))
    })
  })
}

/** 合成一段文本 → data:audio/mpeg;base64,... */
export async function synthesize(text, opts = {}) {
  const content = String(text || '').trim()
  if (!content) throw new Error('文本为空')

  const voice = String(opts.voice || 'zh-CN-XiaoxiaoNeural')
  const rate = rateOf(opts.spd)
  const pitch = pitchOf(opts.pitch)
  // 只保留安全字符，避免拼进 SSML 时注入
  const style = String(opts.style || '').replace(/[^A-Za-z-]/g, '')
  const role = String(opts.role || '').replace(/[^A-Za-z]/g, '')
  const styledegree = Math.max(0.01, Math.min(2, Number(opts.styledegree) || 1))
  const express = style || role ? { style, role, styledegree } : null
  const expressKey = express ? `${style || 'general'}|${styledegree}|${role}` : ''

  const keyOf = (ek) => `${voice}|${rate}|${pitch}|${ek}|${content}`
  const key = keyOf(expressKey)

  const cached = cache.get(key)
  if (cached) return cached

  const running = inflight.get(key)
  if (running) return running

  const task = (async () => {
    await takeSlot()
    try {
      let buf
      try {
        buf = await synthesizeOnce(content, voice, rate, pitch, express)
      } catch (e) {
        // 该音色不支持 express-as：回退为普通 prosody，保证仍有声音
        if (express) {
          buf = await synthesizeOnce(content, voice, rate, pitch, null)
          // 同时用无风格键缓存，避免下次再走一次失败路径
          const baseKey = keyOf('')
          cache.set(baseKey, 'data:audio/mpeg;base64,' + buf.toString('base64'))
        } else {
          // 时间片刚过期时，用下一个 5 分钟窗口再试一次
          await new Promise((r) => setTimeout(r, 300))
          buf = await synthesizeOnce(content, voice, rate, pitch, null)
          if (!buf) throw e
        }
      }
      const dataUrl = 'data:audio/mpeg;base64,' + buf.toString('base64')
      cache.set(key, dataUrl)
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
      return dataUrl
    } finally {
      releaseSlot()
    }
  })()

  inflight.set(key, task)
  try {
    return await task
  } finally {
    inflight.delete(key)
  }
}

export default { synthesize }
