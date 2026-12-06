import { shell } from 'electron'

/**
 * 微软账户登录（设备码流程 Device Code Flow）
 *
 * 端点选择（关键）：
 *  - Live SDK 公开标识 00000000402b5328 → login.live.com（旧版 Live Connect）
 *  - 自建 Azure 应用（Entra ID）→ login.microsoftonline.com/consumers（v2.0）
 *
 * 自建应用要求：
 *  - 「支持的账户类型」选择包含个人 Microsoft 账户；
 *  - 「身份验证」中开启「允许公共客户端流」（设备码流程需要）。
 *
 * 完整链路：
 *   设备码 -> 用户在浏览器授权 -> 轮询拿 Microsoft token
 *   -> Xbox Live -> XSTS -> Minecraft token -> 玩家档案 -> 皮肤
 */
export class MicrosoftAuthService {
  static LIVE_CLIENT_ID = '00000000402b5328'
  static LIVE_DEVICE_CODE_URL = 'https://login.live.com/oauth20_connect.srf'
  static LIVE_TOKEN_URL = 'https://login.live.com/oauth20_token.srf'
  static ENTRA_DEVICE_CODE_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode'
  static ENTRA_TOKEN_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token'
  static SCOPE = 'XboxLive.signin offline_access'
  /** 默认使用自建 Azure 应用的 client id（可在设置中覆盖） */
  static CLIENT_ID = 'b26fdc83-5f17-42f4-aab6-83c5018ceb7e'

  /** 按 client id 选择端点：Live SDK 标识走旧端点，其余按 Entra v2.0 处理 */
  static endpointsOf(clientId) {
    if (String(clientId) === MicrosoftAuthService.LIVE_CLIENT_ID) {
      return {
        deviceCode: MicrosoftAuthService.LIVE_DEVICE_CODE_URL,
        token: MicrosoftAuthService.LIVE_TOKEN_URL
      }
    }
    return {
      deviceCode: MicrosoftAuthService.ENTRA_DEVICE_CODE_URL,
      token: MicrosoftAuthService.ENTRA_TOKEN_URL
    }
  }

  /**
   * 登录主流程（设备码）
   * @param {(info:{userCode:string, verificationUri:string, expiresIn:number})=>void} onDeviceCode
   * @param {(msg:string)=>void} progress
   * @param {AbortController|null} ct
   * @param {string} clientId Azure 应用 client id（留空用默认值）
   */
  async loginWithDeviceCode(onDeviceCode, progress = () => {}, ct = null, clientId = '') {
    const cid = String(clientId || '').trim() || MicrosoftAuthService.CLIENT_ID
    const endpoints = MicrosoftAuthService.endpointsOf(cid)

    // 1. 申请设备码
    progress('正在申请登录代码…')
    const device = await this.requestDeviceCode(cid, endpoints.deviceCode)
    if (!device.device_code || !device.user_code) {
      throw new Error('获取登录代码失败：' + (device.error_description || device.error || '未知错误'))
    }

    // 2. 通知 UI 展示设备码
    const verificationUri = device.verification_uri || 'https://microsoft.com/devicelogin'
    try {
      onDeviceCode?.({
        userCode: device.user_code,
        verificationUri,
        expiresIn: Number(device.expires_in) || 900
      })
    } catch { /* 忽略 */ }

    // 3. 自动打开浏览器
    try {
      await shell.openExternal(verificationUri)
    } catch {
      try {
        const { exec } = await import('child_process')
        exec(`start "" "${verificationUri}"`).catch(() => {})
      } catch { /* 忽略 */ }
    }

    progress('请在浏览器中输入代码并完成登录…')

    // 4. 轮询 token
    const msToken = await this.pollForToken(cid, device.device_code, device.interval, device.expires_in, ct, endpoints.token)
    if (!msToken.access_token) {
      throw new Error('微软登录失败：' + (msToken.error_description || msToken.error || '未获取到令牌'))
    }

    // 5. Xbox Live
    progress('正在验证 Xbox Live…')
    const xbl = await this.xboxLiveAuth(msToken.access_token)

    // 6. XSTS
    progress('正在获取 XSTS 令牌…')
    const xsts = await this.xstsAuth(xbl.Token)

    // 7. Minecraft
    progress('正在登录 Minecraft…')
    const mcToken = await this.minecraftAuth(xsts)

    // 8. 玩家档案
    progress('正在获取玩家信息…')
    const profile = await this.getProfile(mcToken.access_token)

    // 9. 皮肤
    let skinUrl = ''
    try {
      skinUrl = await this.getSkinUrl(profile.id)
    } catch { /* 皮肤失败不影响登录 */ }

    return {
      name: profile.name,
      uuid: profile.id,
      accessToken: mcToken.access_token,
      refreshToken: msToken.refresh_token,
      msAccessToken: msToken.access_token,
      expiresIn: mcToken.expires_in,
      userType: 'mojang',
      source: 'microsoft',
      // 续期时必须用登录时的同一个 client id，否则 refresh_token 无效
      clientId: cid,
      skinUrl,
      avatarUrl: skinUrl
    }
  }

  /**
   * 用 refresh_token 静默续期：
   * Microsoft 的 accessToken 只有约 1 小时，refresh_token 长期有效，
   * 因此第二天启动时走这里换新令牌，而不是继续用旧账户对象。
   *
   * @param {{refreshToken?:string, clientId?:string}} account 已保存的账户
   * @param {string} clientId Azure 应用 client id（留空用账户里记录的 / 默认值）
   * @returns {Promise<object>} 与 loginWithDeviceCode 同结构的账户对象
   */
  async refreshAccount(account = {}, clientId = '') {
    const refreshToken = String(account?.refreshToken || '').trim()
    if (!refreshToken) throw new Error('该账户没有 refresh token，需要重新登录')

    const cid = String(clientId || account?.clientId || '').trim() || MicrosoftAuthService.CLIENT_ID
    const endpoints = MicrosoftAuthService.endpointsOf(cid)

    // 1) refresh_token -> 新的 Microsoft token
    const body = new URLSearchParams({
      client_id: cid,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      scope: MicrosoftAuthService.SCOPE
    }).toString()

    const res = await fetch(endpoints.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(20000)
    })
    const msToken = await res.json().catch(() => ({}))
    if (!msToken.access_token) {
      throw new Error(
        '刷新微软令牌失败：' + (msToken.error_description || msToken.error || '未返回令牌')
      )
    }

    // 2) 走完整链路拿新的 Minecraft 令牌
    const xbl = await this.xboxLiveAuth(msToken.access_token)
    const xsts = await this.xstsAuth(xbl.Token)
    const mcToken = await this.minecraftAuth(xsts)
    const profile = await this.getProfile(mcToken.access_token)

    let skinUrl = ''
    try {
      skinUrl = await this.getSkinUrl(profile.id)
    } catch { /* 皮肤失败不影响续期 */ }

    return {
      ...account,
      name: profile.name,
      uuid: profile.id,
      accessToken: mcToken.access_token,
      // 微软可能轮换 refresh_token，必须用新的
      refreshToken: msToken.refresh_token || refreshToken,
      msAccessToken: msToken.access_token,
      expiresIn: mcToken.expires_in,
      userType: 'mojang',
      source: 'microsoft',
      clientId: cid,
      skinUrl,
      avatarUrl: skinUrl
    }
  }

  /* ================= 设备码 ================= */

  async requestDeviceCode(clientId, deviceCodeUrl) {
    // 设备码端点：Live Connect 需 response_type=device_code；Entra v2.0 不需要
    const body = new URLSearchParams({
      client_id: clientId,
      scope: MicrosoftAuthService.SCOPE,
      response_type: 'device_code'
    }).toString()

    const res = await fetch(deviceCodeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(30000)
    })
    return await res.json()
  }

  async pollForToken(clientId, deviceCode, intervalSec, expiresInSec, ct, tokenUrl) {
    const interval = Math.max(3, Number(intervalSec) || 5) * 1000
    const deadline = Date.now() + (Number(expiresInSec) || 900) * 1000

    // 连续网络失败计数：允许偶发抖动，但连续 6 次失败才判定为真的断网
    let netFailCount = 0

    while (Date.now() < deadline) {
      if (ct?.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')

      const body = new URLSearchParams({
        client_id: clientId,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: deviceCode
      }).toString()

      let json = {}
      try {
        const res = await fetch(tokenUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
          signal: AbortSignal.timeout(20000)
        })
        json = await res.json()
        netFailCount = 0 // 请求成功则重置计数
      } catch (e) {
        if (ct?.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
        netFailCount++
        const cause = e?.cause?.code || e?.message || e
        // 偶发网络抖动（DNS、代理闪断、临时超时）：等一会儿重试，不立刻失败
        if (netFailCount < 6) {
          await this._sleep(2000, ct)
          continue
        }
        throw new Error(
          '请求令牌失败（连续 ' + netFailCount + ' 次网络错误：' + cause + '）。' +
          '请检查网络或代理后重试'
        )
      }

      if (json.access_token) return json

      const err = String(json.error || '')
      if (err === 'authorization_pending') {
        await this._sleep(interval, ct)
        continue
      }
      if (err === 'slow_down') {
        await this._sleep(interval + 3000, ct)
        continue
      }
      if (err === 'authorization_declined') {
        throw new Error('登录被拒绝（用户在浏览器中取消了授权）')
      }
      if (err === 'expired_token' || err === 'code_expired') {
        throw new Error('登录代码已过期，请重试')
      }
      if (err === 'bad_verification_code') {
        throw new Error('登录代码无效，请重试')
      }
      throw new Error('登录失败：' + (json.error_description || err || '未知错误'))
    }
    throw new Error('登录超时，请重试')
  }

  _sleep(ms, ct) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms)
      const onAbort = () => {
        clearTimeout(timer)
        reject(new DOMException('Cancelled', 'AbortError'))
      }
      ct?.signal?.addEventListener('abort', onAbort, { once: true })
    })
  }

  /**
   * 带重试的 POST 请求：偶发网络错误自动重试，避免一次抖动导致登录失败。
   * @returns {{ ok: boolean, status: number, json: any }}
   */
  async _postJson(url, bodyObj, { retries = 4, label = '请求' } = {}) {
    let lastErr = null
    for (let i = 0; i < retries; i++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(bodyObj),
          signal: AbortSignal.timeout(25000)
        })
        const json = await res.json().catch(() => ({}))
        return { ok: res.ok, status: res.status, json }
      } catch (e) {
        lastErr = e
        if (i < retries - 1) await this._sleep(1500, null)
      }
    }
    const cause = lastErr?.cause?.code || lastErr?.message || lastErr
    throw new Error(label + ' 网络请求失败（重试 ' + retries + ' 次后放弃）：' + cause)
  }

  /* ================= Xbox Live ================= */

  async xboxLiveAuth(msAccessToken) {
    const body = {
      Properties: {
        AuthMethod: 'RPS',
        SiteName: 'user.auth.xboxlive.com',
        RpsTicket: 'd=' + msAccessToken
      },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT'
    }
    const { ok, status, json } = await this._postJson(
      'https://user.auth.xboxlive.com/user/authenticate',
      body,
      { label: 'Xbox Live 认证' }
    )
    if (!ok) throw new Error('Xbox Live 认证失败（HTTP ' + status + '）：' + JSON.stringify(json).slice(0, 200))
    if (!json.Token) throw new Error('Xbox Live 未返回 Token：' + JSON.stringify(json).slice(0, 200))
    return json
  }
  /* ================= XSTS ================= */

  async xstsAuth(xblToken) {
    const body = {
      Properties: { SandboxId: 'RETAIL', UserTokens: [xblToken] },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT'
    }
    const { ok, status, json: err } = await this._postJson(
      'https://xsts.auth.xboxlive.com/xsts/authorize',
      body,
      { label: 'XSTS 认证' }
    )
    if (!ok) {
      if (err.XErr === 2148916233) throw new Error('该微软账户尚未购买 Minecraft')
      if (err.XErr === 2148916235) throw new Error('该地区不支持 Xbox Live')
      if (err.XErr === 2148916238) throw new Error('该账户为未成年人，需先加入家庭组')
      if (err.XErr === 2148916227) throw new Error('该账户已被 Xbox Live 封禁')
      if (err.XErr === 2148916237) throw new Error('Xbox Live 服务在你所在地区不可用')
      const detail = err.Message || err.Redirect || JSON.stringify(err).slice(0, 200)
      throw new Error('XSTS 认证失败（HTTP ' + status + '）：' + detail)
    }
    if (!err.DisplayClaims?.xui?.[0]?.uhs) {
      throw new Error('XSTS 返回数据异常：' + JSON.stringify(err).slice(0, 200))
    }
    return {
      userHash: err.DisplayClaims.xui[0].uhs,
      token: err.Token
    }
  }
  /* ================= Minecraft ================= */

  async minecraftAuth(xsts) {
    const body = {
      identityToken: 'XBL3.0 x=' + xsts.userHash + ';' + xsts.token
    }
    const { ok, status, json } = await this._postJson(
      'https://api.minecraftservices.com/authentication/login_with_xbox',
      body,
      { label: 'Minecraft 登录' }
    )
    if (!ok) {
      throw new Error('Minecraft 登录失败（HTTP ' + status + '）：' + JSON.stringify(json).slice(0, 200))
    }
    if (!json.access_token) throw new Error('Minecraft 未返回令牌：' + JSON.stringify(json).slice(0, 200))
    return json
  }
  async getProfile(mcAccessToken) {
    const res = await fetch('https://api.minecraftservices.com/minecraft/profile', {
      headers: { Authorization: 'Bearer ' + mcAccessToken },
      signal: AbortSignal.timeout(30000)
    })
    if (!res.ok) {
      if (res.status === 404) throw new Error('该账户未拥有 Minecraft Java 版')
      throw new Error('获取玩家档案失败（HTTP ' + res.status + '）')
    }
    const json = await res.json()
    if (!json.id || !json.name) throw new Error('该账户未拥有 Minecraft Java 版')
    return json
  }

  async getSkinUrl(uuid) {
    const res = await fetch(
      'https://sessionserver.mojang.com/session/minecraft/profile/' + uuid,
      { signal: AbortSignal.timeout(20000) }
    )
    if (!res.ok) return ''
    const json = await res.json()
    const texture = (json.properties || []).find((p) => p.name === 'textures')
    if (!texture) return ''
    try {
      const decoded = JSON.parse(Buffer.from(texture.value, 'base64').toString('utf8'))
      return decoded.textures?.SKIN?.url || ''
    } catch {
      return ''
    }
  }
}

export default MicrosoftAuthService
