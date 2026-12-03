/**
 * AI 语音朗读工具（AI 助手面板与灵动岛共用）。
 *
 * 要点：
 *  - 剥离 Markdown 语法，只读纯文本（不读出 ** ` # | 等符号）
 *  - 合并多句为较长文本块再合成：每句单独合成会在音频切换处产生明显停顿
 *    （尤其是中文“！”后的短句），合并后大幅减少停顿。
 *  - 并行合成、串行播放：每块一确定就立即发起 TTS 合成，播放按顺序进行。
 *  - 单一音色朗读（不做任何音色融合）。
 *  - 语音开关读取 localStorage('zenithpc.aiVoice')，与 AI 助手页共享。
 */

const VOICE_KEY = 'zenithpc.aiVoice'
const SETTINGS_KEY = 'zenithpc.aiVoiceSettings'

/** 默认声音设置（voice 为微软音色，spd: 1~5，pitch: -20~20%，volume: 0~100） */
export const DEFAULT_VOICE_SETTINGS = {
  voice: 'zh-CN-XiaoxiaoNeural',
  spd: 3,
  pitch: 0,
  volume: 100,
  style: '',
  role: '',
  styledegree: 1
}

/** 读取声音设置 */
export function getVoiceSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    const obj = raw ? JSON.parse(raw) : null
    if (!obj || typeof obj !== 'object') return { ...DEFAULT_VOICE_SETTINGS }
    // 兼容旧版本遗留的多音色字段（voices / mix），这里只保留单音色
    const merged = { ...DEFAULT_VOICE_SETTINGS, ...obj }
    delete merged.voices
    delete merged.mix
    return merged
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS }
  }
}

/** 保存声音设置（合并） */
export function saveVoiceSettings(patch) {
  const next = { ...getVoiceSettings(), ...(patch || {}) }
  delete next.voices
  delete next.mix
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
  } catch {
    /* 忽略 */
  }
  return next
}

/** 把音量应用到 <audio>（音调已在服务端 SSML 处理，这里只控音量） */
export function applyVoiceSettings(el) {
  if (!el) return
  const s = getVoiceSettings()
  try {
    el.volume = Math.max(0, Math.min(1, Number(s.volume) / 100))
  } catch {
    /* 忽略 */
  }
}

/** 剥离 Markdown 语法，得到适合朗读的纯文本 */
export function stripMarkdown(src) {
  let t = String(src == null ? '' : src)
  t = t.replace(/```[\s\S]*?```/g, '（代码块）')
  t = t.replace(/`([^`]+)`/g, '$1')
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  t = t.replace(/^\s*#{1,6}\s+/gm, '')
  t = t.replace(/^\s*>\s?/gm, '')
  t = t.replace(/^\s*(-{3,}|\*{3,}|_{3,})\s*$/gm, '')
  t = t.replace(/\*\*([^*]+)\*\*/g, '$1')
  t = t.replace(/__([^_]+)__/g, '$1')
  t = t.replace(/~~([^~]+)~~/g, '$1')
  t = t.replace(/\*([^*\n]+)\*/g, '$1')
  t = t.replace(/(^|[^a-zA-Z0-9_])_([^_\n]+)_(?![a-zA-Z0-9_])/g, '$1$2')
  t = t.replace(/^\s*[-*+]\s+/gm, '')
  t = t.replace(/^\s*\d+\.\s+/gm, '')
  t = t.replace(/\|/g, ' ')
  t = t.replace(/[\u{1F000}-\u{1FAFF}]/gu, '')
  t = t.replace(/[\u{2600}-\u{27BF}]/gu, '')
  t = t.replace(/[\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}]/gu, '')
  t = t.replace(/[\u{FE00}-\u{FE0F}\u{200D}]/gu, '')
  t = t.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
  t = t.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim()
  return t
}

/** 文本是否含有可朗读的实义字符 */
function hasContent(t) {
  return /[A-Za-z0-9\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(t)
}

/** 语音开关是否开启 */
export function isVoiceOn() {
  try {
    return localStorage.getItem(VOICE_KEY) === '1'
  } catch {
    return false
  }
}

/** 创建朗读器：合并文本块 + 并行合成 + 串行播放（单音色） */
export function createSpeaker() {
  let audioEl = null
  let seq = 0
  let queue = []
  let running = false
  let buf = ''

  const MIN_CHUNK = 32
  const MAX_CHUNK = 120
  const BOUNDARY = /[。！？!?\n]/

  /** 合成：单个音色请求一次 */
  function synth(text) {
    const api = typeof window !== 'undefined' ? window.electronAPI : null
    if (!api?.ttsSpeak) return Promise.resolve(null)
    const s = getVoiceSettings()
    return api
      .ttsSpeak({
        text,
        spd: s.spd,
        voice: s.voice,
        pitch: s.pitch,
        style: s.style,
        role: s.role,
        styledegree: s.styledegree
      })
      .then((res) => (res?.success && res.dataUrl ? res : null))
      .catch(() => null)
  }

  async function run() {
    running = true
    const mySeq = seq
    while (queue.length) {
      if (mySeq !== seq || !isVoiceOn()) {
        queue = []
        break
      }
      const item = queue.shift()
      const result = await item.dataPromise
      if (mySeq !== seq || !isVoiceOn()) {
        queue = []
        break
      }
      if (!result?.dataUrl) continue

      if (audioEl) {
        try { audioEl.pause() } catch { /* 忽略 */ }
      }
      const el = new Audio(result.dataUrl)
      applyVoiceSettings(el)
      audioEl = el
      await el.play().catch(() => {})
      await new Promise((resolve) => {
        el.onended = () => resolve()
        el.onerror = () => resolve()
      })
      if (audioEl === el) audioEl = null
    }
    running = false
  }

  function pushChunk(raw) {
    const text = stripMarkdown(raw)
    if (!text || !hasContent(text)) return
    queue.push({ dataPromise: synth(text) })
    if (!running) run()
  }

  function drain(force) {
    if (force) {
      if (buf.trim()) {
        pushChunk(buf)
        buf = ''
      }
      return
    }
    while (true) {
      if (buf.length >= MAX_CHUNK) {
        let cut = -1
        const limit = Math.min(buf.length, MAX_CHUNK)
        for (let i = limit - 1; i >= 0; i--) {
          if (BOUNDARY.test(buf[i])) { cut = i + 1; break }
        }
        if (cut <= 0) cut = MAX_CHUNK
        pushChunk(buf.slice(0, cut))
        buf = buf.slice(cut)
        continue
      }
      let last = -1
      for (let i = buf.length - 1; i >= 0; i--) {
        if (BOUNDARY.test(buf[i])) { last = i + 1; break }
      }
      if (last >= MIN_CHUNK) {
        pushChunk(buf.slice(0, last))
        buf = buf.slice(last)
        continue
      }
      break
    }
  }

  /** 推入流式文本片段 */
  function feed(text) {
    if (!isVoiceOn()) return
    buf += String(text == null ? '' : text)
    drain(false)
  }

  /** 结束本轮：把剩余文本全部读出 */
  function end() {
    drain(true)
  }

  function stop() {
    seq++
    queue = []
    buf = ''
    running = false
    if (audioEl) {
      try { audioEl.pause() } catch { /* 忽略 */ }
      audioEl = null
    }
    try {
      const api = typeof window !== 'undefined' ? window.electronAPI : null
      api?.ttsStop?.().catch?.(() => {})
    } catch { /* 忽略 */ }
  }

  return { feed, end, stop, isVoiceOn }
}

export default createSpeaker
