import fs from 'fs/promises'
import path from 'path'
import crypto from 'crypto'
import { GamePaths } from './GamePaths.js'
import { readModMeta } from './ModMetaParser.js'

/**
 * 模组更新健康度分析（ModUpdateService）
 *
 * 目标：告诉用户「哪些模组该更新」，以及「更新了会不会崩」。
 *
 * 核心流程：
 *  1. 扫描实例 mods/ 目录，为每个 jar 计算 SHA1，解析元数据
 *  2. 批量调用 Modrinth /version_files 接口，按 SHA1 反查项目
 *  3. 对每个命中项目的模组，拉取版本列表
 *  4. 按当前游戏版本 / 加载器，找到「最新兼容版本」和「最新版本」
 *  5. 评估更新安全等级：safe / caution / risky
 *
 * 安全等级判定：
 *  - safe    最新版本与最新兼容版本一致，且新版依赖全部已满足
 *  - caution 最新版本跨度较大（落后 ≥ 2 个大版本），或需要新增前置
 *  - risky   加载器 / 游戏版本完全不兼容，或新版新增了强制前置但用户未装
 */

const MODRINTH = 'https://api.modrinth.com/v2'
const HEADERS = { 'User-Agent': 'ZenithPC/1.0 (launcher)', Accept: 'application/json' }

async function sha1OfFile(filePath) {
  const buf = await fs.readFile(filePath)
  return crypto.createHash('sha1').update(buf).digest('hex')
}

export class ModUpdateService {
  /**
   * 扫描实例的模组更新情况。
   * @param {string} targetVersionId 实例 id
   * @param {string} gameVersion 目标游戏版本（如 "1.20.1"）
   * @param {string} loader 加载器（fabric/forge/neoforge/quilt）
   * @returns {Promise<object>}
   */
  static async scan(targetVersionId = '', gameVersion = '', loader = '') {
    const modsDir = GamePaths.DirForKind('mod', targetVersionId || '')
    let files = []
    try {
      files = (await fs.readdir(modsDir)).filter((n) => n.toLowerCase().endsWith('.jar'))
    } catch {
      return { modsDir, total: 0, updates: [], summary: { outdated: 0, safe: 0, caution: 0, risky: 0 } }
    }

    // 1) 收集每个 jar 的信息
    const mods = []
    const sha1ToMod = new Map()
    for (const name of files) {
      const full = path.join(modsDir, name)
      let stat = null
      try {
        stat = await fs.stat(full)
      } catch {
        continue
      }
      if (stat.size === 0) continue
      let sha1 = ''
      try {
        sha1 = await sha1OfFile(full)
      } catch {
        continue
      }
      let meta = null
      try {
        meta = await readModMeta(full)
      } catch {
        /* 忽略无法解析的 */
      }
      const m = {
        file: name,
        fullPath: full,
        sha1,
        size: stat.size,
        modId: meta?.modId || '',
        name: meta?.name || meta?.modId || name,
        version: meta?.version || '',
        loader: meta?.loader || '',
        deps: meta?.deps || []
      }
      mods.push(m)
      sha1ToMod.set(sha1, m)
    }

    if (!mods.length) {
      return { modsDir, total: 0, updates: [], summary: { outdated: 0, safe: 0, caution: 0, risky: 0 } }
    }

    // 2) 批量查询 Modrinth，按 SHA1 反查项目
    const sha1List = mods.map((m) => m.sha1)
    let hashResults = {}
    const BATCH = 100
    for (let i = 0; i < sha1List.length; i += BATCH) {
      const batch = sha1List.slice(i, i + BATCH)
      try {
        const res = await fetch(`${MODRINTH}/version_files`, {
          method: 'POST',
          headers: { ...HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify({ hashes: batch, algorithm: 'sha1' }),
          signal: AbortSignal.timeout(20000)
        })
        if (res.ok) {
          const data = await res.json()
          Object.assign(hashResults, data)
        }
      } catch {
        /* 单批失败不影响后续 */
      }
    }

    // 3) 对每个命中的模组，查最新版本
    const installedModIds = new Set(mods.map((m) => m.modId).filter(Boolean))
    const updates = []

    // 并发限制 4
    const CONCURRENCY = 4
    const queue = []
    for (const m of mods) {
      const ver = hashResults[m.sha1]
      if (!ver || !ver.project_id) continue
      queue.push({ mod: m, projectId: ver.project_id, currentVersion: ver })
    }

    let cursor = 0
    const worker = async () => {
      while (cursor < queue.length) {
        const item = queue[cursor++]
        try {
          const upd = await this._analyzeOne(item, { gameVersion, loader, installedModIds })
          if (upd) updates.push(upd)
        } catch {
          /* 单个失败不影响其他 */
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))

    const summary = {
      outdated: updates.length,
      safe: updates.filter((u) => u.level === 'safe').length,
      caution: updates.filter((u) => u.level === 'caution').length,
      risky: updates.filter((u) => u.level === 'risky').length
    }

    return { modsDir, total: files.length, updates, summary }
  }

  /** 分析单个模组的更新安全等级 */
  static async _analyzeOne({ mod, projectId, currentVersion }, { gameVersion, loader, installedModIds }) {
    const res = await fetch(`${MODRINTH}/project/${projectId}/version`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(15000)
    })
    if (!res.ok) return null
    const versions = await res.json()
    if (!Array.isArray(versions) || !versions.length) return null

    // 找出最新版本和「与当前游戏版本 + 加载器兼容的最新版本」
    const compatible = versions.filter((v) => {
      if (gameVersion && !(v.game_versions || []).includes(gameVersion)) return false
      if (loader && !(v.loaders || []).includes(loader)) return false
      return true
    })

    const latest = versions[0]
    const latestCompatible = compatible[0]

    // 如果当前版本就是最新（兼容）版本，不需要更新
    if (latestCompatible && latestCompatible.id === currentVersion.id) return null

    // 如果完全没有兼容版本，说明这个项目不再支持当前组合
    if (!latestCompatible) {
      return {
        projectId,
        modName: mod.name,
        modId: mod.modId,
        currentFile: mod.file,
        currentVersion: currentVersion.version_number || mod.version,
        latestVersion: latest.version_number,
        latestCompatibleVersion: '',
        level: 'risky',
        reason: `该项目已不再支持 ${gameVersion || '当前游戏版本'} / ${loader || '当前加载器'}`,
        newDeps: [],
        downloadUrl: '',
        downloadSha1: '',
        downloadSize: 0,
        downloadFilename: ''
      }
    }

    // 评估安全等级
    const primaryFile = (latestCompatible.files || []).find((f) => f.primary) || latestCompatible.files?.[0]
    if (!primaryFile) return null

    // 分析依赖变化
    const newDeps = (latestCompatible.dependencies || [])
      .filter((d) => d.dependency_type === 'required')
      .map((d) => d.project_id)
      .filter((pid) => pid && !installedModIds.has(pid))

    // 版本跨度：当前版本落后多少个兼容版本
    const currentIdx = compatible.findIndex((v) => v.id === currentVersion.id)
    const behindCount = currentIdx >= 0 ? currentIdx : compatible.length

    let level = 'safe'
    let reason = ''

    // 情况 1：新版需要新增强制前置 → risky
    if (newDeps.length > 0) {
      level = 'risky'
      reason = `新版需要新增 ${newDeps.length} 个前置依赖`
    }
    // 情况 2：版本跨度较大（落后 ≥ 5 个版本）→ caution
    else if (behindCount >= 5) {
      level = 'caution'
      reason = `已落后 ${behindCount} 个版本，跨度较大`
    }
    // 情况 3：最新版本 ≠ 最新兼容版本（说明有过不兼容的更新）→ caution
    else if (latest.id !== latestCompatible.id) {
      level = 'caution'
      reason = '该项目有更新的版本，但与当前游戏版本不兼容'
    } else {
      level = 'safe'
      reason = '直接更新即可，依赖齐全'
    }

    return {
      projectId,
      modName: mod.name,
      modId: mod.modId,
      currentFile: mod.file,
      currentVersion: currentVersion.version_number || mod.version,
      latestVersion: latestCompatible.version_number,
      latestCompatibleVersion: latestCompatible.version_number,
      level,
      reason,
      newDeps,
      downloadUrl: primaryFile.url,
      downloadSha1: primaryFile.hashes?.sha1 || '',
      downloadSize: primaryFile.size || 0,
      downloadFilename: primaryFile.filename || ''
    }
  }

  /**
   * 执行更新：下载新文件，删除旧文件。
   * @param {string} targetVersionId
   * @param {object[]} updates 要应用的更新项
   * @param {function} onProgress
   */
  static async apply(targetVersionId = '', updates = [], onProgress = () => {}) {
    const modsDir = GamePaths.DirForKind('mod', targetVersionId || '')
    const results = { success: [], failed: [] }
    const { DownloadService } = await import('./DownloadService.js')
    const dl = new DownloadService(null, 4)

    for (let i = 0; i < updates.length; i++) {
      const u = updates[i]
      if (!u.downloadUrl) {
        results.failed.push({ mod: u.modName, error: '缺少下载地址' })
        continue
      }
      onProgress({ message: `正在更新 ${u.modName}（${i + 1}/${updates.length}）…` })
      try {
        const dest = path.join(modsDir, u.downloadFilename || `${u.modId}-${u.latestVersion}.jar`)
        await dl.downloadAsync(u.downloadUrl, dest, u.downloadSha1 || null, u.downloadSize || 0, null, null)
        // 删除旧文件（如果文件名不同）
        if (u.currentFile && u.currentFile !== path.basename(dest)) {
          try {
            await fs.rm(path.join(modsDir, u.currentFile), { force: true })
          } catch {
            /* 忽略 */
          }
        }
        results.success.push({ mod: u.modName, file: path.basename(dest) })
      } catch (e) {
        results.failed.push({ mod: u.modName, error: e?.message || String(e) })
      }
    }
    onProgress({ message: '更新完成' })
    return results
  }
}

export default ModUpdateService
