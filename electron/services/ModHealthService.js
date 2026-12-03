import fs from 'fs/promises'
import path from 'path'
import { GamePaths } from './GamePaths.js'
import { readModMeta } from './ModMetaParser.js'

/**
 * 模组体检服务（ModHealthService）
 *
 * 扫描实例的 mods/ 目录，逐个解析模组 jar 内的元数据
 * （fabric.mod.json / META-INF/mods.toml / mcmod.info），
 * 检测：前置缺失、重复模组、损坏文件、空文件。
 */

/** 平台/系统级 modId，不视为「缺失前置」 */
const SYSTEM_MODIDS = new Set([
  'minecraft',
  'forge',
  'neoforge',
  'fabricloader',
  'fabric',
  'fabricloader',
  'quilt_loader',
  'java',
  'mixinextras'
])

export class ModHealthService {
  /**
   * 体检一个实例（或 .minecraft 根）的 mods 目录。
   * @param {string} targetVersionId 实例 id；空串表示默认 .minecraft
   * @returns {Promise<object>} 体检报告
   */
  static async scan(targetVersionId = '') {
    const modsDir = GamePaths.DirForKind('mod', targetVersionId || '')
    let files = []
    try {
      files = (await fs.readdir(modsDir)).filter((n) => n.toLowerCase().endsWith('.jar'))
    } catch {
      return { modsDir, total: 0, mods: [], issues: [], summary: { error: 0, warn: 0 } }
    }

    const mods = []
    const issues = []

    // 并发 4 解析
    const CONCURRENCY = 4
    let cursor = 0
    const worker = async () => {
      while (cursor < files.length) {
        const name = files[cursor++]
        const full = path.join(modsDir, name)
        let stat = null
        try {
          stat = await fs.stat(full)
        } catch {
          continue
        }
        if (stat.size === 0) {
          issues.push({ kind: 'empty', file: name, severity: 'error', message: '空文件（下载中断残留）' })
          continue
        }
        let meta = null
        try {
          meta = await readModMeta(full)
        } catch (e) {
          issues.push({ kind: 'broken', file: name, severity: 'error', message: '无法读取 jar：' + (e?.message || e) })
          continue
        }
        if (!meta || !meta.modId) {
          mods.push({ file: name, modId: '', name, version: '', loader: '' })
          continue
        }
        mods.push({
          file: name,
          modId: meta.modId,
          name: meta.name || meta.modId,
          version: meta.version || '',
          loader: meta.loader,
          deps: meta.deps
        })
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length || 1) }, worker))

    const installed = new Set(mods.map((m) => m.modId).filter(Boolean))

    // 重复模组
    const byId = new Map()
    for (const m of mods) {
      if (!m.modId) continue
      if (!byId.has(m.modId)) byId.set(m.modId, [])
      byId.get(m.modId).push(m)
    }
    for (const [modId, list] of byId) {
      if (list.length > 1) {
        issues.push({
          kind: 'duplicate',
          modId,
          files: list.map((m) => m.file),
          severity: 'warn',
          message: '重复安装：' + list.map((m) => m.file).join('、')
        })
      }
    }

    // 前置缺失
    const missing = new Map()
    for (const m of mods) {
      for (const dep of m.deps || []) {
        if (!dep.mandatory) continue
        if (SYSTEM_MODIDS.has(String(dep.modId).toLowerCase())) continue
        if (installed.has(dep.modId)) continue
        if (!missing.has(dep.modId)) missing.set(dep.modId, new Set())
        missing.get(dep.modId).add(m.name || m.modId)
      }
    }
    for (const [modId, requiredBy] of missing) {
      issues.push({
        kind: 'missing_dependency',
        modId,
        requiredBy: [...requiredBy],
        severity: 'error',
        message: '缺少前置「' + modId + '」，被 ' + [...requiredBy].join('、') + ' 依赖'
      })
    }

    const summary = {
      error: issues.filter((i) => i.severity === 'error').length,
      warn: issues.filter((i) => i.severity === 'warn').length
    }
    return { modsDir, total: files.length, mods, issues, summary }
  }

  /**
   * 执行修复动作。
   * @param {string} targetVersionId
   * @param {{ deleteDuplicates?: boolean, deleteBroken?: boolean }} actions
   */
  static async repair(targetVersionId = '', actions = {}) {
    const { deleteDuplicates = false, deleteBroken = false } = actions
    const modsDir = GamePaths.DirForKind('mod', targetVersionId || '')
    const deleted = []
    const errors = []

    if (deleteDuplicates || deleteBroken) {
      const report = await ModHealthService.scan(targetVersionId)
      const toDelete = new Set()
      if (deleteDuplicates) {
        for (const issue of report.issues) {
          if (issue.kind === 'duplicate' && Array.isArray(issue.files)) {
            for (const f of issue.files.slice(1)) toDelete.add(f)
          }
        }
      }
      if (deleteBroken) {
        for (const issue of report.issues) {
          if (issue.kind === 'broken' || issue.kind === 'empty') toDelete.add(issue.file)
        }
      }
      for (const name of toDelete) {
        try {
          await fs.rm(path.join(modsDir, name), { force: true })
          deleted.push(name)
        } catch (e) {
          errors.push({ file: name, error: e?.message || String(e) })
        }
      }
    }
    return { deleted, errors }
  }
}

export default ModHealthService
