import fs from 'fs/promises'
import path from 'path'
import { spawn } from 'child_process'
import { GamePaths } from './GamePaths.js'

/**
 * 启动器自动更新（适配便携版 exe）。
 *
 * 便携版无法使用 electron-updater，这里采用自定义更新源：
 * 更新源是一个 JSON 清单，形如：
 * {
 *   "version": "1.0.1-beta",
 *   "notes": "更新说明",
 *   "url": "https://.../ZenithPC 1.0.1-beta.exe",
 *   "sha1": "……",
 *   "size": 123456789,
 *   "mandatory": false
 * }
 *
 * 流程：检查 → 下载到 <LauncherRoot>/updates/ → 生成替换脚本并重启。
 */
export class UpdaterService {
  static get UpdateDir() {
    return path.join(GamePaths.LauncherRoot, 'updates')
  }

  /** 版本号比较：a > b 返回 1，相等 0，小于 -1 */
  static compareVersion(a, b) {
    const pa = String(a || '').replace(/^v/i, '').split(/[.\-+]/).map((x) => parseInt(x, 10) || 0)
    const pb = String(b || '').replace(/^v/i, '').split(/[.\-+]/).map((x) => parseInt(x, 10) || 0)
    const len = Math.max(pa.length, pb.length)
    for (let i = 0; i < len; i++) {
      const x = pa[i] || 0
      const y = pb[i] || 0
      if (x > y) return 1
      if (x < y) return -1
    }
    return 0
  }

  /**
   * 解析更新源：
   *  - owner/repo                         → GitHub Releases API
   *  - https://github.com/owner/repo      → GitHub Releases API
   *  - https://api.github.com/repos/...   → GitHub Releases API
   *  - 其它 http(s) 地址                   → JSON 清单
   */
  static resolveFeed(feedUrl) {
    const raw = String(feedUrl || '').trim().replace(/\/+$/, '')
    if (!raw) return null
    // owner/repo 简写
    if (/^[\w.-]+\/[\w.-]+$/.test(raw)) {
      return { type: 'github', api: `https://api.github.com/repos/${raw}/releases/latest` }
    }
    try {
      const u = new URL(raw)
      if (u.hostname === 'github.com') {
        const parts = u.pathname.split('/').filter(Boolean)
        if (parts.length >= 2) {
          return {
            type: 'github',
            api: `https://api.github.com/repos/${parts[0]}/${parts[1]}/releases/latest`
          }
        }
      }
      if (u.hostname === 'api.github.com' && /\/repos\/[^/]+\/[^/]+\/?/.test(u.pathname)) {
        const api = /\/releases(\/latest)?\/?$/.test(u.pathname) ? raw : `${raw}/releases/latest`
        return { type: 'github', api }
      }
    } catch {
      /* 不是完整 URL，按 JSON 清单处理 */
    }
    return { type: 'json', url: raw }
  }

  /** 从 Release 资产里挑选 Windows 更新包 */
  static pickExeAsset(assets) {
    const list = Array.isArray(assets) ? assets : []
    const exes = list.filter(
      (a) =>
        a &&
        /\.exe$/i.test(String(a.name || '')) &&
        !/blockmap|\.sha|checksum/i.test(String(a.name || ''))
    )
    // 优先便携版（无 Setup / Installer 字样）
    return exes.find((a) => !/setup|install/i.test(a.name)) || exes[0] || null
  }

  /**
   * 检查更新。
   * @param {{feedUrl:string, currentVersion:string}} opts
   */
  static async check(opts = {}) {
    const { feedUrl = '', currentVersion = '0.0.0' } = opts
    const feed = this.resolveFeed(feedUrl)
    if (!feed) {
      return { success: false, error: '未配置更新源地址', configured: false }
    }
    const target = feed.type === 'github' ? feed.api : feed.url
    try {
      const res = await fetch(target, {
        headers: {
          'User-Agent': 'ZenithPC/1.0',
          Accept: 'application/vnd.github+json, application/json'
        },
        signal: AbortSignal.timeout(15000)
      })
      if (!res.ok) return { success: false, error: `更新源返回 HTTP ${res.status}`, configured: true }
      const data = await res.json()

      if (feed.type === 'github') {
        if (!data || data.message) {
          return { success: false, error: data?.message || 'GitHub 返回数据异常', configured: true }
        }
        const latest = String(data.tag_name || data.name || '').trim()
        if (!latest) return { success: false, error: '仓库没有可用的 Release', configured: true }
        const asset = this.pickExeAsset(data.assets)
        if (!asset) {
          return { success: false, error: '最新 Release 未上传 exe 更新包', configured: true }
        }
        return {
          success: true,
          configured: true,
          source: 'github',
          currentVersion,
          latest,
          hasUpdate: this.compareVersion(latest, currentVersion) > 0,
          notes: String(data.body || data.name || ''),
          url: String(asset.browser_download_url || ''),
          sha1: null,
          size: Number(asset.size) || 0,
          assetName: String(asset.name || ''),
          mandatory: false
        }
      }

      const latest = String(data.version || '').trim()
      if (!latest) return { success: false, error: '更新源缺少 version 字段', configured: true }
      return {
        success: true,
        configured: true,
        source: 'json',
        currentVersion,
        latest,
        hasUpdate: this.compareVersion(latest, currentVersion) > 0,
        notes: String(data.notes || ''),
        url: String(data.url || ''),
        sha1: data.sha1 || null,
        size: data.size || 0,
        mandatory: !!data.mandatory
      }
    } catch (err) {
      return { success: false, error: err?.message || '检查更新失败', configured: true }
    }
  }

  /**
   * 下载更新包。
   * @param {{url:string, sha1?:string, size?:number, version:string, onProgress?:Function}} opts
   */
  static async download(opts = {}) {
    const { url, sha1 = null, size = 0, version = '', onProgress = () => {} } = opts
    if (!url) return { success: false, error: '缺少下载地址' }
    await fs.mkdir(this.UpdateDir, { recursive: true })
    const safeVersion = String(version || 'latest').replace(/[^\w.\-]/g, '_')
    const dest = path.join(this.UpdateDir, `ZenithPC-${safeVersion}.exe`)

    const { DownloadService } = await import('./DownloadService.js')
    const svc = new DownloadService()
    await svc.downloadAsync(url, dest, sha1, size, (p) => {
      const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0
      onProgress({ percent: pct, done: p.done, total: p.total })
    })
    return { success: true, file: dest, version }
  }

  /**
   * 安装已下载的更新包：生成替换脚本，退出当前进程并重启。
   * @param {{file:string}} opts
   */
  static async install(opts = {}) {
    const { file } = opts
    if (!file) return { success: false, error: '缺少更新包路径' }
    try {
      await fs.access(file)
    } catch {
      return { success: false, error: '更新包不存在，请重新下载' }
    }

    const target = process.execPath
    if (process.platform !== 'win32') {
      return { success: false, error: '当前平台不支持自动替换，请手动更新', file, target }
    }

    const script = path.join(this.UpdateDir, 'apply-update.bat')
    const pid = process.pid
    // 等待当前进程退出 → 覆盖 exe → 重新启动 → 删除自身
    const bat = [
      '@echo off',
      'chcp 65001 >nul',
      'setlocal',
      ':waitloop',
      `tasklist /FI "PID eq ${pid}" 2>nul | find "${pid}" >nul`,
      'if not errorlevel 1 (',
      '  timeout /t 1 /nobreak >nul',
      '  goto waitloop',
      ')',
      `copy /y "${file}" "${target}" >nul`,
      `start "" "${target}"`,
      `del "%~f0"`,
      'endlocal'
    ].join('\r\n')
    await fs.writeFile(script, bat, 'utf8')

    const child = spawn('cmd.exe', ['/c', script], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    })
    child.unref()

    return { success: true, script, file, target }
  }

  /** 清理已下载的更新包 */
  static async cleanup() {
    try {
      await fs.rm(this.UpdateDir, { recursive: true, force: true })
    } catch {
      /* ignore */
    }
    return { success: true }
  }
}

export default UpdaterService
