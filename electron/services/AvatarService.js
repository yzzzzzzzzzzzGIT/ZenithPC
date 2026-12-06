import path from 'path'
import fs from 'fs/promises'
import fsSync from 'fs'
import { GamePaths } from './GamePaths.js'

/**
 * 头像 / 账户皮肤服务
 *
 * 目标：登录后自动把账户的真实皮肤（头像）拉到本地，
 * 让启动器里的头像始终跟随账户当前皮肤，而不是一直显示旧的/占位头像。
 *
 * 数据来源：
 *  - Microsoft 正版：accessToken -> XBL -> XSTS -> Minecraft 服务 -> 档案（uuid / name / 皮肤直链）
 *  - LittleSkin / Yggdrasil：/sessionserver/session/minecraft/profile/{uuid} -> textures -> 皮肤直链
 *  - 离线：直接使用本地皮肤文件
 */
export class AvatarService {
  static get AvatarsDir() {
    return path.join(GamePaths.LauncherRoot, 'avatars')
  }

  static ensureDirs() {
    try {
      fsSync.mkdirSync(this.AvatarsDir, { recursive: true })
    } catch {
      /* 忽略 */
    }
  }

  /**
   * 刷新账户头像 / 皮肤
   * @param {{source?:string,uuid?:string,name?:string,accessToken?:string,msAccessToken?:string,apiRoot?:string,offlineSkinPath?:string}} opts
   * @returns {Promise<{source:string,uuid:string,name:string,skinPath:string,skinUrl:string,error?:string}>}
   */
  static async refresh(opts = {}) {
    this.ensureDirs()
    const source = opts.source || 'offline'
    const result = {
      source,
      uuid: opts.uuid || '',
      name: opts.name || '',
      skinPath: '',
      skinUrl: ''
    }

    if (source === 'microsoft') {
      if (!opts.accessToken && !opts.msAccessToken) {
        result.error = '缺少 Microsoft 访问令牌'
        return result
      }
      const profile = await this.resolveMicrosoftProfile({
        accessToken: opts.accessToken,
        msAccessToken: opts.msAccessToken
      })
      result.uuid = profile.id || result.uuid
      result.name = profile.name || result.name
      result.skinUrl = profile.skinUrl || ''
    } else if (source === 'littleskin' || source === 'custom') {
      const profile = await this.resolveYggdrasilProfile(opts.apiRoot, opts.uuid, opts.accessToken)
      if (profile) {
        result.uuid = profile.id || result.uuid
        result.name = profile.name || result.name
        result.skinUrl = profile.skinUrl || ''
      }
    } else {
      // 离线账户：直接沿用本地皮肤
      result.skinPath = opts.offlineSkinPath || ''
      return result
    }

    if (result.skinUrl) {
      const dest = path.join(this.AvatarsDir, `${sanitize(result.name || result.uuid || source)}-skin.png`)
      try {
        await this.fetchToFile(result.skinUrl, dest, { 'User-Agent': 'ZenithPC/1.0' })
        result.skinPath = dest
      } catch (err) {
        result.error = err?.message || String(err)
      }
    }

    return result
  }

  /* ================= Microsoft ================= */

  /**
   * 通过 Microsoft 账户信息解析 Minecraft 档案（uuid / name / 皮肤直链）
   *
   * 关键：opts.accessToken 是 Minecraft 令牌，不能拿去走 Xbox Live
   * （XBL 要的是微软令牌，拿 MC 令牌去换必然 401）。这里分两条路：
   *  - 有 msAccessToken（微软令牌）-> 走完整 XBL -> XSTS -> MC 链路
   *  - 否则直接用 MC 令牌请求 Minecraft profile 接口
   * @param {{accessToken?:string, msAccessToken?:string}} opts
   */
  static async resolveMicrosoftProfile(opts = {}) {
    const mcAccessToken = String(opts.accessToken || '').trim()
    const msAccessToken = String(opts.msAccessToken || '').trim()

    // 1) 有微软令牌：换一个新的 Minecraft 令牌，能顺带校验账户是否仍然有效
    if (msAccessToken) {
      try {
        const xbl = await this._postJson('https://user.auth.xboxlive.com/user/authenticate', {
          Properties: {
            AuthMethod: 'RPS',
            SiteName: 'user.auth.xboxlive.com',
            RpsTicket: `d=${msAccessToken}`
          },
          RelyingParty: 'http://auth.xboxlive.com',
          TokenType: 'JWT'
        })
        const uhs = xbl?.DisplayClaims?.xui?.[0]?.uhs
        if (xbl?.Token && uhs) {
          const xsts = await this._postJson('https://xsts.auth.xboxlive.com/xsts/authorize', {
            Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] },
            RelyingParty: 'rp://api.minecraftservices.com/',
            TokenType: 'JWT'
          })
          if (xsts?.Token) {
            const mc = await this._postJson(
              'https://api.minecraftservices.com/authentication/login_with_xbox',
              { identityToken: `XBL3.0 x=${uhs};${xsts.Token}` }
            )
            if (mc?.access_token) return await this._profileOf(mc.access_token)
          }
        }
      } catch {
        /* 微软令牌失效，退回用 MC 令牌直接查档案 */
      }
    }

    if (!mcAccessToken) throw new Error('缺少 Microsoft 访问令牌')
    return await this._profileOf(mcAccessToken)
  }

  /** 用 Minecraft accessToken 直接拉档案 */
  static async _profileOf(mcAccessToken) {
    const res = await fetch('https://api.minecraftservices.com/minecraft/profile', {
      headers: { Authorization: `Bearer ${mcAccessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(20000)
    })
    if (!res.ok) throw new Error(`获取 Minecraft 档案失败（HTTP ${res.status}）`)
    const profile = await res.json()

    const skins = Array.isArray(profile?.skins) ? profile.skins : []
    const active = skins.find((s) => s?.state === 'ACTIVE') || skins[0]
    return {
      id: profile?.id || '',
      name: profile?.name || '',
      skinUrl: active?.url || '',
      model: active?.variant === 'SLIM' ? 'slim' : 'classic'
    }
  }

  /* ================= Yggdrasil / LittleSkin ================= */

  /** 通过 Yggdrasil 档案接口解析皮肤直链 */
  static async resolveYggdrasilProfile(apiRoot, uuid, accessToken = '') {
    const root = normalizeRoot(apiRoot)
    if (!root || !uuid) return null

    const headers = { Accept: 'application/json', 'User-Agent': 'ZenithPC/1.0' }
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`

    const res = await fetch(
      `${root}/sessionserver/session/minecraft/profile/${encodeURIComponent(uuid)}`,
      { headers, signal: AbortSignal.timeout(15000) }
    )
    if (!res.ok) return null
    const json = await res.json()

    let skinUrl = ''
    let model = 'classic'
    const texturesProp = (json?.properties || []).find((p) => p?.name === 'textures')
    if (texturesProp?.value) {
      try {
        const decoded = JSON.parse(Buffer.from(texturesProp.value, 'base64').toString('utf8'))
        const skin = decoded?.textures?.SKIN
        if (skin?.url) skinUrl = skin.url
        if (skin?.metadata?.model === 'slim') model = 'slim'
      } catch {
        /* 纹理解析失败则忽略 */
      }
    }

    return { id: json?.id || uuid, name: json?.name || '', skinUrl, model }
  }

  /* ================= 工具 ================= */

  static async _postJson(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000)
    })
    if (!res.ok) {
      let detail = ''
      try {
        detail = await res.text()
      } catch {
        /* 忽略 */
      }
      throw new Error(`HTTP ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`)
    }
    return res.json()
  }

  static async fetchToFile(url, dest, headers = {}) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`)
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 64) throw new Error('下载到的图片文件无效')
    await fs.mkdir(path.dirname(dest), { recursive: true })
    await fs.writeFile(dest, buf)
    return dest
  }
}

function normalizeRoot(root) {
  const value = String(root || '').trim().replace(/\/+$/, '')
  return value
}

function sanitize(name) {
  return (
    String(name || 'avatar')
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 60) || 'avatar'
  )
}

export default AvatarService
