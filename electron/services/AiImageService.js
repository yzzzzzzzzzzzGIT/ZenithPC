/**
 * AI 图像生成服务（主进程）。
 *
 * 调用 agnes 平台的 /v1/images/generations 生成图片，返回图片 URL。
 * 密钥仅存于主进程，不下发渲染层。
 */

const API_URL = 'https://ai.yzzzzzzzz.cn/v1/images/generations'
import { getAiKey } from './AiKeyStore.js'

const DEFAULT_KEY = getAiKey()
const DEFAULT_MODEL = 'agnes-image-2.5-flash'

/** 强制 IPv6 的连接分发器（该域名当前仅 IPv6 可达） */
let _dispatcher
async function getDispatcher() {
  if (_dispatcher !== undefined) return _dispatcher
  try {
    const { Agent } = await import('undici')
    _dispatcher = new Agent({ connect: { family: 6, timeout: 8000 } })
  } catch {
    _dispatcher = null
  }
  return _dispatcher
}

async function aiFetch(url, init) {
  const dispatcher = await getDispatcher()
  if (dispatcher) {
    try {
      return await fetch(url, { ...init, dispatcher })
    } catch {
      /* 回退默认 */
    }
  }
  return await fetch(url, init)
}

export class AiImageService {
  /**
   * 生成图片。
   * @param {{prompt:string, size?:string, model?:string, apiKey?:string}} opts
   * @returns {Promise<{success:boolean, url?:string, error?:string}>}
   */
  static async generate(opts = {}) {
    const prompt = String(opts.prompt || '').trim()
    if (!prompt) return { success: false, error: '请输入图片描述' }
    const model = String(opts.model || '').trim() || DEFAULT_MODEL
    const size = String(opts.size || '').trim() || '1024x1024'
    const key = String(opts.apiKey || '').trim() || DEFAULT_KEY

    try {
      const res = await aiFetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model, prompt, n: 1, size }),
        signal: AbortSignal.timeout(180000)
      })

      if (!res.ok) {
        let detail = ''
        try {
          const j = await res.json()
          detail = (j && j.error && j.error.message) || (j && j.message) || ''
        } catch {
          /* 忽略 */
        }
        return { success: false, error: '生图接口返回 HTTP ' + res.status + (detail ? '：' + detail : '') }
      }

      const json = await res.json()
      const item = json && json.data && json.data[0]
      const url = item && (item.url || (item.b64_json ? 'data:image/png;base64,' + item.b64_json : ''))
      if (!url) return { success: false, error: '生图接口未返回图片' }
      return { success: true, url }
    } catch (err) {
      return { success: false, error: (err && err.message) || '生图请求失败' }
    }
  }
}

export default AiImageService