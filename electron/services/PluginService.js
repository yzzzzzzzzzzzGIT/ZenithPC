import fs from 'fs/promises'
import fsSync from 'fs'
import path from 'path'
import crypto from 'crypto'
import { GamePaths } from './GamePaths.js'
import { readZip, writeZip } from './Zip.js'
import { validateManifest, scanPluginCode } from './PluginScanner.js'

/**
 * 插件管理器（PluginService）
 *
 * 目录布局：
 *   <LauncherRoot>/plugins/
 *     index.json                         已安装插件索引
 *     <插件id>/
 *       manifest.json                    插件元信息
 *       main.js                          插件入口
 *       assets/                          静态资源
 *       .enabled                         启用标记（文件存在 = 启用）
 *       .installed.json                  安装元信息（时间、来源）
 *   <LauncherRoot>/plugins-data/<插件id>/  插件私有数据区
 */

const PLUGIN_ID_RE = /^[a-z0-9._-]{3,64}$/

export class PluginService {
  static get Root() {
    return path.join(GamePaths.LauncherRoot, 'plugins')
  }

  static get IndexPath() {
    return path.join(PluginService.Root, 'index.json')
  }

  static pluginDir(id) {
    if (!PLUGIN_ID_RE.test(String(id || ''))) {
      throw new Error('非法插件 id：' + id)
    }
    return path.join(PluginService.Root, id)
  }

  static dataDir(id) {
    if (!PLUGIN_ID_RE.test(String(id || ''))) {
      throw new Error('非法插件 id：' + id)
    }
    return path.join(GamePaths.LauncherRoot, 'plugins-data', id)
  }

  static async ensureDirs() {
    await fs.mkdir(PluginService.Root, { recursive: true })
  }

  static async readIndex() {
    try {
      const raw = await fs.readFile(PluginService.IndexPath, 'utf8')
      const j = JSON.parse(raw)
      return Array.isArray(j) ? j : []
    } catch {
      return []
    }
  }

  static async writeIndex(list) {
    await PluginService.ensureDirs()
    await fs.writeFile(PluginService.IndexPath, JSON.stringify(list, null, 2), 'utf8')
  }

  /** 读取所有已安装插件的信息（含启用状态、扫描结果） */
  static async list() {
    const index = await PluginService.readIndex()
    const out = []
    for (const entry of index) {
      try {
        const dir = PluginService.pluginDir(entry.id)
        const enabled = fsSync.existsSync(path.join(dir, '.enabled'))
        const manifest = JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8'))
        out.push({ ...entry, enabled, manifest })
      } catch {
        /* 目录损坏，跳过 */
      }
    }
    return out
  }

  /**
   * 安装 .zns 文件。
   * @param {string} znsPath .zns 文件绝对路径
   * @param {string[]} grantedPermissions 用户实际授权的权限（可与 manifest 声明不同，取交集）
   * @param {string} sourceLabel 来源标识（如 market 下载），留空则用文件名
   * @returns {Promise<{success:boolean, pluginId?:string, error?:string, scanResult?:object}>}
   */
  static async install(znsPath, grantedPermissions = null, sourceLabel = '') {
    try {
      const ext = path.extname(znsPath).toLowerCase()
      if (ext !== '.zns' && ext !== '.zip') {
        return { success: false, error: '插件文件必须是 .zns 格式' }
      }

      const entries = await readZip(znsPath)
      const byName = new Map(entries.map((e) => [e.name.replace(/\\/g, '/'), e]))

      const manifestEntry = byName.get('manifest.json')
      if (!manifestEntry) {
        return { success: false, error: '缺少 manifest.json' }
      }
      let manifest
      try {
        manifest = JSON.parse(manifestEntry.data.toString('utf8'))
      } catch (e) {
        return { success: false, error: 'manifest.json 解析失败：' + (e?.message || e) }
      }

      const validation = validateManifest(manifest)
      if (!validation.ok) {
        return { success: false, error: 'manifest 校验失败：' + validation.errors.join('；') }
      }

      const entryName = String(manifest.entry).replace(/\\/g, '/')
      const entryFile = byName.get(entryName)
      if (!entryFile) {
        return { success: false, error: '入口文件 ' + entryName + ' 不存在' }
      }

      // 静态扫描
      const codeText = entryFile.data.toString('utf8')
      const scanResult = scanPluginCode(codeText, manifest.permissions)

      // 已安装 → 拒绝（防止意外覆盖）
      const index = await PluginService.readIndex()
      if (index.some((p) => p.id === manifest.id)) {
        return { success: false, error: '插件 ' + manifest.id + ' 已安装，请先卸载' }
      }

      // 解压到插件目录
      const targetDir = PluginService.pluginDir(manifest.id)
      await fs.mkdir(targetDir, { recursive: true })

      for (const e of entries) {
        if (e.dir) continue
        const safeName = e.name.replace(/\\/g, '/')
        if (safeName.startsWith('/') || safeName.includes('..')) continue
        const dest = path.join(targetDir, safeName)
        const rel = path.relative(targetDir, dest)
        if (rel.startsWith('..') || path.isAbsolute(rel)) continue
        await fs.mkdir(path.dirname(dest), { recursive: true })
        await fs.writeFile(dest, e.data)
      }

      // 用户授权范围（取 manifest 声明与用户授权的交集）
      const granted = Array.isArray(grantedPermissions)
        ? manifest.permissions.filter((p) => grantedPermissions.includes(p))
        : manifest.permissions

      // 安装元信息
      const installedAt = Date.now()
      const meta = {
        id: manifest.id,
        name: manifest.name,
        nameEn: manifest.nameEn || '',
        version: manifest.version,
        author: manifest.author,
        authorId: manifest.authorId || '',
        signature: manifest.signature || '',
        description: manifest.description || '',
        icon: manifest.icon || '',
        homepage: manifest.homepage || '',
        entry: entryName,
        permissions: granted,
        declaredPermissions: manifest.permissions,
        installedAt,
        source: sourceLabel || path.basename(znsPath)
      }
      await fs.writeFile(path.join(targetDir, '.installed.json'), JSON.stringify(meta, null, 2), 'utf8')

      // 默认启用
      await fs.writeFile(path.join(targetDir, '.enabled'), '', 'utf8')

      // 创建插件数据目录
      await fs.mkdir(PluginService.dataDir(manifest.id), { recursive: true })

      // 加入索引
      index.push(meta)
      await PluginService.writeIndex(index)

      return { success: true, pluginId: manifest.id, scanResult }
    } catch (e) {
      return { success: false, error: '安装失败：' + (e?.message || String(e)) }
    }
  }

  /** 启用插件 */
  static async enable(id) {
    try {
      const dir = PluginService.pluginDir(id)
      await fs.writeFile(path.join(dir, '.enabled'), '', 'utf8')
      return { success: true }
    } catch (e) {
      return { success: false, error: e?.message || String(e) }
    }
  }

  /** 禁用插件 */
  static async disable(id) {
    try {
      const dir = PluginService.pluginDir(id)
      await fs.rm(path.join(dir, '.enabled'), { force: true })
      return { success: true }
    } catch (e) {
      return { success: false, error: e?.message || String(e) }
    }
  }

  /** 卸载插件 */
  static async uninstall(id, removeData = false) {
    try {
      const dir = PluginService.pluginDir(id)
      await fs.rm(dir, { recursive: true, force: true })
      if (removeData) {
        try { await fs.rm(PluginService.dataDir(id), { recursive: true, force: true }) } catch { /* 忽略 */ }
      }
      const index = await PluginService.readIndex()
      await PluginService.writeIndex(index.filter((p) => p.id !== id))
      return { success: true }
    } catch (e) {
      return { success: false, error: e?.message || String(e) }
    }
  }

  /**
   * 获取所有启用插件的入口代码（供渲染层加载）。
   * @returns {Promise<Array<{id:string, name:string, version:string, entry:string, code:string, manifest:object, permissions:string[]}>>}
   */
  static async getEnabledPlugins() {
    const list = await PluginService.list()
    const out = []
    for (const p of list) {
      if (!p.enabled) continue
      try {
        const dir = PluginService.pluginDir(p.id)
        const code = await fs.readFile(path.join(dir, p.manifest.entry || 'main.js'), 'utf8')
        out.push({
          id: p.id,
          name: p.name,
          nameEn: p.nameEn || '',
          version: p.version,
          author: p.author,
          description: p.description || '',
          icon: p.manifest.icon || '',
          entry: p.manifest.entry || 'main.js',
          code,
          manifest: p.manifest,
          permissions: p.permissions || []
        })
      } catch {
        /* 加载失败，跳过 */
      }
    }
    return out
  }

  /** 打开插件目录 */
  static async openFolder() {
    try {
      await PluginService.ensureDirs()
      const { shell } = await import('electron')
      shell.openPath(PluginService.Root)
      return true
    } catch {
      return false
    }
  }
}

export default PluginService
