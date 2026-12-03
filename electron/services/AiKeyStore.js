/**
 * 内置 AI 密钥的运行时解密。
 *
 * 源码和安装包里不出现明文 key：
 *   - 构建时 scripts/build-secret.mjs 用 AES-256-GCM 把 key 加密成
 *     electron/generated/aiSecret.js 里的密文；
 *   - 运行时只在主进程内存中解密，不落盘、不打日志、不经 IPC 暴露给渲染层。
 *
 * 注意：这只是「提高提取门槛」，不是绝对安全。解密逻辑同样在客户端，
 * 逆向仍可能拿到；要做到真正拿不到，必须走服务端代理。
 */
import { createDecipheriv, pbkdf2Sync } from 'crypto'
import SECRET from '../generated/aiSecret.js'

// 口令碎片分散存放，避免一次性搜到完整字符串
const PARTS = ['z7q2', 'm4k9', 'v1s6', 'w8e3', 'r5t0', 'y2u7', 'i9o4', 'p3a8']
const ITERATIONS = 120000
const SLOT = 64

let cache = null

function deriveKey(salt) {
  return pbkdf2Sync(PARTS.join(''), salt, ITERATIONS, 32, 'sha512')
}

/** 取出内置 key（首次调用时解密，之后复用内存中的结果） */
export function getAiKey() {
  if (cache !== null) return cache
  try {
    const chunks = SECRET && SECRET.d
    if (!chunks || !chunks.length || !SECRET.i || !SECRET.t) {
      cache = ''
      return cache
    }

    const data = Buffer.from(chunks.join(''), 'base64')
    const decipher = createDecipheriv('aes-256-gcm', deriveKey(Buffer.from(SECRET.s, 'base64')), Buffer.from(SECRET.i, 'base64'))
    decipher.setAuthTag(Buffer.from(SECRET.t, 'base64'))

    const plain = Buffer.concat([decipher.update(data), decipher.final()])
    const len = plain.readUInt8(0)
    if (len <= 0 || len > SLOT - 1) {
      cache = ''
      return cache
    }
    cache = plain.subarray(1, 1 + len).toString('utf8')
  } catch {
    cache = ''
  }
  return cache
}

export default getAiKey
