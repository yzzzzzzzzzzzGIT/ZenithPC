/**
 * 下载镜像切换：官方源 <-> BMCLAPI（国内加速）
 *
 * 覆盖：版本清单 / 版本 JSON / 依赖库(maven) / Forge maven。
 * 不含 assets 资源文件（BMCLAPI 代理已不可用，走官方源更快）。
 * 镜像失败时 DownloadService 会自动回退官方源。
 */
export class MirrorService {
  // 默认关闭：实测 BMCLAPI 已严重劣化（库 39KB/s、清单 8.8s 超时、maven 429 限流），
  // 直接用官方源（官方库实测 610KB/s）更快。用户可在设置里手动开启。
  static useMirror = false

  static OFFICIAL_MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
  static MIRROR_MANIFEST = 'https://bmclapi2.bangbang93.com/mc/game/version_manifest_v2.json'

  static RULES = [
    ['https://launchermeta.mojang.com', 'https://bmclapi2.bangbang93.com'],
    ['https://piston-meta.mojang.com', 'https://bmclapi2.bangbang93.com'],
    ['https://launcher.mojang.com', 'https://bmclapi2.bangbang93.com'],
    // 注意：游戏资源文件 assets 不做镜像。BMCLAPI 的 /assets 代理已不可用
    // （实测 200 个对象全部超时失败），镜像后反而每个文件都等到超时而极慢；
    // 官方源在并发下可达数 MB/s，直接使用官方源更快。
    ['https://libraries.minecraft.net', 'https://bmclapi2.bangbang93.com/maven'],
    ['https://maven.minecraftforge.net', 'https://bmclapi2.bangbang93.com/maven'],
    ['https://files.minecraftforge.net/maven', 'https://bmclapi2.bangbang93.com/maven'],
    ['https://cdn.jsdelivr.net/gh/Furry-Xiyi/WinUIonWeb', ''], // 本地使用
  ]

  /**
   * 镜像健康状态：
   *  - null  尚未探测（乐观，先尝试镜像）
   *  - true  可用
   *  - false 不可用（本次会话内直接使用官方源）
   *
   * 背景：BMCLAPI 偶发整体不可用（TCP 可连但 HTTP 长时间无响应）。
   * 此时若仍逐个文件先请求镜像再回退官方，会因每个文件都等待超时而极慢，
   * 因此这里做一次带超时的健康探测，不可用就直接走官方源。
   */
  static _healthy = null
  static _healthCheckedAt = 0
  static _HEALTH_TTL = 60 * 1000
  static _HEALTH_TIMEOUT = 4000

  /**
   * 是否应使用镜像。
   * 注意：未探测时（_healthy === null）默认不使用镜像——实测 BMCL 已严重劣化，
   * 乐观先用镜像会导致启动初期大量文件走慢源。DownloadService 会在下载前
   * 主动 await probe() 再调用 rewrite()。
   */
  static get effective() {
    return this.useMirror && this._healthy === true
  }

  /**
   * 探测镜像是否「又快又可用」（结果缓存 TTL）。
   *
   * 只看镜像是否返回 200 并不够：BMCLAPI 偶发整体变慢（HTTP 200 但耗时数秒），
   * 此时仍用镜像反而比官方慢。因此同时探测镜像与官方，只有镜像不慢于官方时才算健康。
   * 调用方在发起下载前 await 一次即可（TTL 内几乎零开销）。
   * @param {boolean} force 强制重新探测
   * @returns {Promise<boolean>}
   */
  static async probe(force = false) {
    if (!this.useMirror) {
      this._healthy = false
      return false
    }
    const now = Date.now()
    if (!force && this._healthy !== null && now - this._healthCheckedAt < this._HEALTH_TTL) {
      return this._healthy
    }

    const timing = async (url) => {
      const t0 = Date.now()
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': 'ZenithPC/1.0' },
          signal: AbortSignal.timeout(this._HEALTH_TIMEOUT)
        })
        try { await res.body?.cancel() } catch { /* 忽略 */ }
        return res.ok ? Date.now() - t0 : Infinity
      } catch {
        return Infinity
      }
    }

    const [mirrorMs, officialMs] = await Promise.all([
      timing(this.MIRROR_MANIFEST),
      timing(this.OFFICIAL_MANIFEST)
    ])
    // 镜像必须「不慢于官方」才使用（此前允许慢 1.8 倍，实测镜像已劣化到 15 倍慢）
    const ok = mirrorMs !== Infinity && (officialMs === Infinity || mirrorMs <= officialMs)
    this._healthy = ok
    this._healthCheckedAt = now
    return ok
  }

  /**
   * 运行时快速降级：某个镜像 URL 下载失败/超时时调用，
   * 立即标记本次会话不健康，避免后续文件继续等超时。
   */
  static markUnhealthy() {
    this._healthy = false
    this._healthCheckedAt = Date.now()
    // 本会话内不再尝试镜像（TTL 设长，避免反复探测又切回慢源）
    this._HEALTH_TTL = 30 * 60 * 1000
  }

  static rewrite(url) {
    if (!this.effective || !url) return url
    for (const [from, to] of this.RULES) {
      if (url.toLowerCase().startsWith(from.toLowerCase())) {
        return to + url.slice(from.length)
      }
    }
    return url
  }

  static get manifestUrl() {
    return this.effective ? this.MIRROR_MANIFEST : this.OFFICIAL_MANIFEST
  }

  static rewriteCandidates(url) {
    const mirrored = this.rewrite(url)
    return mirrored === url ? [url] : [mirrored, url]
  }

  static manifestCandidates() {
    return this.effective
      ? [this.MIRROR_MANIFEST, this.OFFICIAL_MANIFEST]
      : [this.OFFICIAL_MANIFEST]
  }
}

export default MirrorService
