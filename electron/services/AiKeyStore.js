/**
 * 内置 AI Key 的运行时解密。
 *
 * 源码和安装包里不再出现明文 key：
 *   - 构建时 scripts/build-secret.mjs 用 AES-256-GCM 把 key 加密成
 *     electron/generated/aiSecret.js 里的密文；
 *   - 运行时只在主进程内存中解密，不落盘、不打日志、不经 IPC 暴露给渲染层。
 *
 * 注意：这只是“提高提取门槛”，不是绝对安全。解密逻辑同样在客户端，
 * 逆向仍可能拿到；要做到真正拿不到，必须走服务端代理。
 */
import { createDecipheriv, createHash } from 'crypto'
import SECRET from '../generated/aiSecret.js'

// 口令碎片分散存放，避免一次性搜到完整字符串
const PARTS = ['z7q2', 'm4k9', 'v1s6', 'w8e3', 'r5t0', 'y2u7', 'i9o4', 'p3a8']

let cache = null

function deriveKey() {
  return createHash('sha256').update(PARTS.join('') + ':' + (SECRET?.salt || '')).digest()
}

/** 取出内置 key（首次调用时解密，之后复用内存中的结果） */
export function getAiKey() {
  if (cache !== null) return cache
  try {
    if (!SECRET || !SECRET.data || !SECRET.iv || !SECRET.tag) {
      cache = ''
      return cache
    }
    const decipher = createDecipheriv('aes-256-gcm', deriveKey(), Buffer.from(SECRET.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(SECRET.tag, 'base64'))
    cache = Buffer.concat([decipher.update(Buffer.from(SECRET.data, 'base64')), decipher.final()]).toString('utf8')
  } catch {
    cache = ''
  }
  return cache
}

export default getAiKey
