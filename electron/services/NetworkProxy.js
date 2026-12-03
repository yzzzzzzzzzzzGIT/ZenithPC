import { spawn } from 'child_process'

/**
 * 网络代理服务（"梯子"）
 *
 * 背景：Electron 主进程的全局 fetch 默认直连，不会读取系统代理设置，
 * 也不会读取 HTTP_PROXY 等环境变量。国内直连 Mojang / Forge 的 maven 时
 * 经常出现请求超时（表现为"下载失败：The operation was aborted due to timeout"）。
 *
 * 原理：Node 的全局 fetch 底层是 undici，可通过 setGlobalDispatcher() 切换
 * 连接分发器；把它设为 ProxyAgent 后，所有 fetch（含下载）都会走代理。
 * （已实测：设置 ProxyAgent 后全局 fetch 立即经由该代理）
 *
 * 支持三种模式：
 *  - 关闭：直连（默认 undici Agent）
 *  - 自动：读取 Windows 系统代理（Internet 设置里的 ProxyServer）
 *  - 手动：用户填写 http://127.0.0.1:7890 之类的地址
 */
export class NetworkProxy {
  static enabled = false
  static url = ''
  static autoDetect = true
  static _applied = null
  static _directAgent = null

  /** 获取用于绕过代理的直连 Agent（给 undici fetch 使用） */
  static async getDirectAgent() {
    if (this._directAgent) return this._directAgent
    try {
      const undici = await import('undici')
      this._directAgent = new undici.Agent()
    } catch {
      // 忽略，拿不到时退回默认行为
    }
    return this._directAgent
  }

  /**
   * 决定实际生效的代理地址。
   * @returns {string} 代理 URL；空串表示直连
   */
  static async resolveUrl() {
    if (!this.enabled) return ''
    if (this.url && this.url.trim()) return this.url.trim()
    if (this.autoDetect) {
      const sys = await this.detectSystemProxy()
      return sys || ''
    }
    return ''
  }

  /**
   * 应用代理设置到全局 fetch（undici dispatcher）。
   * @param {{enabled?:boolean, url?:string, autoDetect?:boolean}} [config]
   * @returns {Promise<{applied:boolean, url:string}>}
   */
  static async apply(config = null) {
    if (config && typeof config === 'object') {
      if ('enabled' in config) this.enabled = config.enabled !== false
      if ('url' in config) this.url = String(config.url || '')
      if ('autoDetect' in config) this.autoDetect = config.autoDetect !== false
    }

    let undici
    try {
      undici = await import('undici')
    } catch {
      return { applied: false, url: '' }
    }

    const target = await this.resolveUrl()
    // 与上次相同则不重复切换
    const key = target || '__direct__'
    if (this._applied === key) return { applied: !!target, url: target }

    try {
      if (target) {
        undici.setGlobalDispatcher(new undici.ProxyAgent(target))
      } else {
        // 恢复默认（自建 Agent，保持连接池行为）
        undici.setGlobalDispatcher(new undici.Agent())
      }
      this._applied = key
      return { applied: !!target, url: target }
    } catch (e) {
      // 代理地址非法：回退直连，避免整个启动器不可用
      try {
        undici.setGlobalDispatcher(new undici.Agent())
      } catch { /* 忽略 */ }
      this._applied = '__direct__'
      return { applied: false, url: '', error: e?.message || String(e) }
    }
  }

  /**
   * 读取 Windows 系统代理（HKCU Internet Settings）。
   * @returns {Promise<string>} 形如 http://127.0.0.1:7890；无则空串
   */
  static detectSystemProxy() {
    if (process.platform !== 'win32') return Promise.resolve('')
    return new Promise((resolve) => {
      let out = ''
      let child
      try {
        child = spawn(
          'reg',
          [
            'query',
            'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
            '/v',
            'ProxyEnable'
          ],
          { windowsHide: true }
        )
      } catch {
        return resolve('')
      }
      child.stdout.on('data', (c) => (out += c.toString()))
      child.on('error', () => resolve(''))
      child.on('close', async () => {
        // ProxyEnable 为 0x1 才启用
        if (!/ProxyEnable\s+REG_DWORD\s+0x1/i.test(out)) return resolve('')
        const server = await this._readProxyServer()
        resolve(server)
      })
      setTimeout(() => {
        try { child.kill() } catch { /* 忽略 */ }
        resolve('')
      }, 4000)
    })
  }

  static _readProxyServer() {
    return new Promise((resolve) => {
      let out = ''
      let child
      try {
        child = spawn(
          'reg',
          [
            'query',
            'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
            '/v',
            'ProxyServer'
          ],
          { windowsHide: true }
        )
      } catch {
        return resolve('')
      }
      child.stdout.on('data', (c) => (out += c.toString()))
      child.on('error', () => resolve(''))
      child.on('close', () => resolve(this._parseProxyServer(out)))
      setTimeout(() => {
        try { child.kill() } catch { /* 忽略 */ }
        resolve('')
      }, 4000)
    })
  }

  /** 从 reg 输出中解析 ProxyServer 值并补全协议 */
  static _parseProxyServer(regOutput) {
    const m = String(regOutput).match(/ProxyServer\s+REG_SZ\s+(.+)/i)
    if (!m) return ''
    let value = m[1].trim()
    // 可能是 "http=127.0.0.1:7890;https=127.0.0.1:7890" 形式
    if (value.includes('=')) {
      const parts = value.split(';')
      const https = parts.find((p) => /^https=/i.test(p))
      const http = parts.find((p) => /^http=/i.test(p))
      const pick = https || http || parts[0]
      value = pick.includes('=') ? pick.split('=')[1] : pick
    }
    value = value.trim()
    if (!value) return ''
    if (!/^https?:\/\//i.test(value)) value = 'http://' + value
    return value
  }

  /**
   * 测试当前代理配置下的连通性。
   * @param {string} [testUrl]
   * @returns {Promise<{ok:boolean, status?:number, ms:number, error?:string}>}
   */
  static async check(testUrl = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json') {
    const t0 = Date.now()
    try {
      const res = await fetch(testUrl, { signal: AbortSignal.timeout(15000) })
      const ok = res.ok
      try { await res.body?.cancel() } catch { /* 忽略 */ }
      return { ok, status: res.status, ms: Date.now() - t0 }
    } catch (e) {
      return { ok: false, ms: Date.now() - t0, error: e?.message || String(e) }
    }
  }
}

export default NetworkProxy
