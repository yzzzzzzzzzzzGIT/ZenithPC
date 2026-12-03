import fs from 'fs/promises'
import path from 'path'
import { MirrorService } from './MirrorService.js'
import { GamePaths, DEP_FLAG } from './GamePaths.js'

/**
 * 负责获取版本清单与单个版本的详细 JSON
 */
export class VersionService {
  constructor(httpClient = null) {
    this.httpClient = httpClient
  }

  static createClient() {
    return fetch
  }

  async getManifestAsync() {
    const candidates = MirrorService.manifestCandidates()
    let lastError = null

    for (const url of candidates) {
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': 'ZenithPC/1.0' },
          signal: AbortSignal.timeout(15000)
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const json = await res.text()
        
        // 写入缓存
        try {
          await fs.mkdir(GamePaths.MinecraftRoot, { recursive: true })
          await fs.writeFile(GamePaths.ManifestCachePath, json)
        } catch { /* 缓存失败不影响主流程 */ }

        return JSON.parse(json)
      } catch (err) {
        lastError = err
      }
    }
    throw lastError || new Error('No available manifest source')
  }

  /**
   * 获取版本 JSON。
   * 重要：从网络拉取到的原版 JSON 只会写入独立的缓存目录（.minecraft/cache/versions），
   * 绝不写入 versions/<id>/<id>.json —— 否则解析 Fabric/Quilt 的 inheritsFrom 父版本时
   * 会在 versions 目录里留下一个只有 JSON、没有 jar 的“幽灵版本”，
   * 被 getInstalledVersions() 当成已安装版本列出。
   *
   * @param {string} versionId
   * @param {{persist?: boolean}} options persist=false 时不写任何磁盘缓存
   */
  async getVersionDetailAsync(versionId, options = {}) {
    const { persist = true } = options

    // 1) 已安装版本：直接读取 versions/<id>/<id>.json
    const cachePath = GamePaths.VersionJsonPath(versionId)
    try {
      const cached = await fs.readFile(cachePath, 'utf-8')
      return JSON.parse(cached)
    } catch {
      // 未安装，继续
    }

    // 2) 网络 JSON 缓存（与已安装版本目录隔离）
    const netCachePath = path.join(GamePaths.MinecraftRoot, 'cache', 'versions', `${versionId}.json`)
    try {
      const cached = await fs.readFile(netCachePath, 'utf-8')
      return JSON.parse(cached)
    } catch {
      // 缓存不存在，从网络获取
    }

    // 3) 从清单中查找
    const manifest = await this.getManifestAsync()
    const version = manifest.versions?.find(v => v.id === versionId)
    if (!version) throw new Error(`Version ${versionId} not found in manifest`)

    const url = MirrorService.rewrite(version.url)
    const res = await fetch(url, {
      headers: { 'User-Agent': 'ZenithPC/1.0' },
      signal: AbortSignal.timeout(15000)
    })
    
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`)
    const json = await res.text()

    // 写入独立缓存目录（不污染 versions 目录）
    if (persist) {
      try {
        await fs.mkdir(path.dirname(netCachePath), { recursive: true })
        await fs.writeFile(netCachePath, json)
      } catch { /* 缓存失败不影响主流程 */ }
    }

    return JSON.parse(json)
  }

  async getInstalledVersions() {
    const versions = []
    // 扫描全部游戏目录（主用 / 备用 / 用户自建），同一版本 id 只保留第一处
    const seen = new Set()
    for (const root of GamePaths.GameDirs) {
      const versionsRoot = path.join(root.path, 'versions')
      let versionDirs = []
      try {
        versionDirs = await fs.readdir(versionsRoot, { withFileTypes: true })
      } catch {
        continue // 目录不存在
      }
      for (const dir of versionDirs) {
        if (!dir.isDirectory()) continue
        if (seen.has(dir.name)) continue
        const jsonPath = path.join(versionsRoot, dir.name, `${dir.name}.json`)
        let data
        try {
          const content = await fs.readFile(jsonPath, 'utf-8')
          data = JSON.parse(content)
        } catch {
          continue // 忽略无效版本文件
        }

        // 跳过「仅作为依赖安装」的原版：
        // 安装 Forge / OptiFine 时会自动补一份原版作为其父版本，
        // 该原版带依赖标记，不应出现在用户的「已安装版本」列表中。
        try {
          await fs.access(path.join(versionsRoot, dir.name, DEP_FLAG))
          continue
        } catch {
          /* 无标记，正常收录 */
        }

        // 只收录“真正安装完成”的版本：
        //  - 有对应主 jar，或
        //  - 属于继承版本（Fabric/Forge 等 loader，本体 jar 由父版本提供）
        let hasJar = false
        try {
          await fs.access(path.join(versionsRoot, dir.name, `${dir.name}.jar`))
          hasJar = true
        } catch {
          hasJar = false
        }
        if (!hasJar && !data.inheritsFrom) continue

        seen.add(dir.name)
        versions.push({
          id: dir.name,
          type: data.type || 'release',
          time: data.time,
          releaseTime: data.releaseTime,
          // 该版本实际所在游戏目录（多目录时用于面板上标注与小箭头定位）
          rootId: root.id,
          rootPath: root.path,
          rootRole: root.role
        })
      }
    }
    return versions.sort((a, b) => new Date(b.time) - new Date(a.time))
  }
}

export default VersionService
