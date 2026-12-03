/**
 * 把内置 AI Key 加密写入 electron/generated/aiSecret.js。
 *
 * 用法（只在需要注入/轮换 key 时执行一次）：
 *   PowerShell:  $env:ZPC_AI_KEY='sk-...'; node scripts/build-secret.mjs
 *   Bash:        ZPC_AI_KEY='sk-...' node scripts/build-secret.mjs
 *
 * 生成的密文可以提交到仓库，日常 `vite build` / 打包不需要环境变量。
 * 若未提供 ZPC_AI_KEY，会写入空密钥（AI 功能需用户在设置里自行填写）。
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

const key = String(process.env.ZPC_AI_KEY || '').trim()
const salt = crypto.randomBytes(12).toString('base64')

let blob = { salt, iv: '', tag: '', data: '' }
if (key) {
  const derived = crypto.createHash('sha256').update(PARTS.join('') + ':' + salt).digest()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', derived, iv)
  const data = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()])
  blob = {
    salt,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64')
  }
}

fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, `/* 自动生成，请勿手改（scripts/build-secret.mjs） */\nexport default ${JSON.stringify(blob)}\n`)
console.log(key ? '[secret] 已写入加密密钥' : '[secret] 未提供 ZPC_AI_KEY，已写入空密钥')
