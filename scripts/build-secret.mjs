/**
 * 生成内置 AI 密钥的密文，写入 electron/generated/aiSecret.js。
 *
 * 用法（只在需要注入/轮换 key 时执行一次）：
 *   PowerShell:  $env:ZPC_AI_KEY='sk-...'; node scripts/build-secret.mjs
 *   Bash:        ZPC_AI_KEY='sk-...' node scripts/build-secret.mjs
 *
 * 生成的密文可以提交到仓库，日常 `vite build` / 打包不需要环境变量。
 * 若未提供 ZPC_AI_KEY，会写入空密钥（AI 功能需用户在设置里自行填写）。
 *
 * 说明：这里做的是「提高提取门槛」，不是真正的保密。解密逻辑同样在客户端，
 * 逆向仍可能拿到明文。真正需要保密的东西必须走服务端代理。
 */
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const out = path.join(root, 'electron', 'generated', 'aiSecret.js')

// 必须与 electron/services/AiKeyStore.js 中的口令碎片一致
const PARTS = ['z7q2', 'm4k9', 'v1s6', 'w8e3', 'r5t0', 'y2u7', 'i9o4', 'p3a8']

/** 明文块固定 64 字节：1 字节长度 + 内容 + 随机填充，加密后长度不暴露密钥长短 */
const SLOT = 64
const ITERATIONS = 120000

function deriveKey(salt) {
  return crypto.pbkdf2Sync(PARTS.join(''), salt, ITERATIONS, 32, 'sha512')
}

/** 把任意长度的 base64 串打散成若干片段，避免整串被一次 grep 到 */
function splitIntoChunks(str, count) {
  const chunks = []
  const size = Math.ceil(str.length / count)
  for (let i = 0; i < count; i++) chunks.push(str.slice(i * size, (i + 1) * size))
  return chunks
}

const key = String(process.env.ZPC_AI_KEY || '').trim()
const salt = crypto.randomBytes(16)

let blob
if (key) {
  const raw = Buffer.from(key, 'utf8')
  if (raw.length > SLOT - 1) throw new Error('密钥过长：最多 ' + (SLOT - 1) + ' 字节')

  const plain = crypto.randomBytes(SLOT)
  plain.writeUInt8(raw.length, 0)
  raw.copy(plain, 1)

  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(salt), iv)
  const data = Buffer.concat([cipher.update(plain), cipher.final()])

  blob = {
    s: salt.toString('base64'),
    i: iv.toString('base64'),
    t: cipher.getAuthTag().toString('base64'),
    d: splitIntoChunks(data.toString('base64'), 4)
  }
} else {
  blob = { s: salt.toString('base64'), i: '', t: '', d: [] }
}

const body = [
  '/* 自动生成，请勿手改（scripts/build-secret.mjs） */',
  'export default ' + JSON.stringify(blob, null, 2),
  ''
].join('\n')

fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, body)
console.log(key ? '[secret] 已写入加密密钥（' + key.length + ' 字符）' : '[secret] 未提供 ZPC_AI_KEY，已写入空密钥')
