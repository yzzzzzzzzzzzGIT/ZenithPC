import path from 'path'
import fs from 'fs'
import { app } from 'electron'

/**
 * 依赖标记文件名：版本目录下存在该文件时，表示它只是被加载器（Forge/OptiFine）
 * 作为父版本自动安装的依赖，不应出现在「已安装版本」列表中。
 */
export const DEP_FLAG = '.zenith-dependency'

/**
 * 集中管理目录布局。
 *
 * 游戏目录（.minecraft）允许多个并存：
 *  - primary   启动器目录下的 .minecraft（默认主用）
 *  - secondary %APPDATA%\.minecraft（默认备用，官方启动器目录）
 *  - custom    用户自己添加的任意目录
 *
 * 列表只用于「多目录扫描与展示」，真正读写时始终有一个 ActiveRoot：
 * 启动某个版本 / 安装某个版本时，会先把它所在的目录设为 ActiveRoot，
 * 其余取目录路径的旧代码（game-paths:* / ModsDirFor 等）因此不需要改签名。
 */
export class GamePaths {
  /**
   * 数据根目录 = exe 所在目录。
   * 单文件便携版（electron-builder portable）运行时会被解压到临时目录，
   * 此时 app.getPath('exe') 指向临时解压目录而非用户 exe 所在位置；
   * electron-builder 会注入 PORTABLE_EXECUTABLE_DIR 指向真实 exe 目录，需优先使用。
   */
  static get exeDirectory() {
    const portableDir = process.env.PORTABLE_EXECUTABLE_DIR
    if (portableDir && portableDir.trim()) {
      return portableDir
    }
    return path.dirname(app.getPath('exe'))
  }

  /** 主用游戏目录的显式覆盖（旧配置项 minecraftRoot，保留兼容） */
  static _customMinecraftRoot = ''

  /** 用户添加的游戏目录列表：[{ id, name, path, role }] */
  static _gameDirs = []

  /** 当前生效的目录 id（空串表示列表第一项，通常是 primary） */
  static _activeRootId = ''

  /** 由主进程在加载设置后调用，应用自定义主用游戏目录 */
  static setMinecraftRoot(dir) {
    const d = String(dir || '').trim()
    this._customMinecraftRoot = d && path.isAbsolute(d) ? d : ''
  }

  /** 由主进程在加载设置后调用，应用完整游戏目录列表 */
  static setGameDirs(list) {
    this._gameDirs = Array.isArray(list)
      ? list
          .filter((x) => x && String(x.path || '').trim())
          .map((x) => ({
            id: String(x.id || ''),
            name: String(x.name || ''),
            path: String(x.path),
            role: String(x.role || 'custom')
          }))
      : []
  }

  /** 全部游戏目录；未配置时退回单项（exe 同级 .minecraft） */
  static get GameDirs() {
    if (this._gameDirs.length) return this._gameDirs
    return [
      {
        id: 'primary',
        name: '主用目录',
        path: this._customMinecraftRoot || path.join(this.exeDirectory, '.minecraft'),
        role: 'primary'
      }
    ]
  }

  static setActiveRoot(id) {
    const key = String(id || '')
    this._activeRootId = this.GameDirs.some((x) => x.id === key) ? key : ''
  }

  static get ActiveRoot() {
    return this.GameDirs.find((x) => x.id === this._activeRootId) || this.GameDirs[0]
  }

  /**
   * 找出某个版本实际所在的游戏目录：
   * 依次在全部目录里找 versions/<id>，找不到（如尚未安装）时回退到 ActiveRoot。
   */
  static rootForVersion(versionId) {
    const id = String(versionId || '').trim()
    if (id) {
      for (const dir of this.GameDirs) {
        try {
          if (fs.existsSync(path.join(dir.path, 'versions', id))) return dir
        } catch {
          /* 忽略无权访问的目录 */
        }
      }
    }
    return this.ActiveRoot
  }

  static get MinecraftRoot() {
    return this.ActiveRoot.path || this._customMinecraftRoot || path.join(this.exeDirectory, '.minecraft')
  }

  static get LauncherRoot() {
    return path.join(this.exeDirectory, 'ZenithPC')
  }

  static get RuntimeRoot() {
    return path.join(this.LauncherRoot, 'runtime')
  }

  static get VersionsRoot() {
    return path.join(this.MinecraftRoot, 'versions')
  }

  static get LibrariesRoot() {
    return path.join(this.MinecraftRoot, 'libraries')
  }

  static get AssetsRoot() {
    return path.join(this.MinecraftRoot, 'assets')
  }

  static get InstancesRoot() {
    return path.join(this.MinecraftRoot, 'instances')
  }

  static get ManifestCachePath() {
    return path.join(this.MinecraftRoot, 'version_manifest_v2.json')
  }

  /**
   * 版本隔离模式下，每个版本有独立游戏目录
   */
  static VersionIsolation = true

  /** 由主进程在加载设置后调用 */
  static setVersionIsolation(on) {
    this.VersionIsolation = on !== false
  }

  /** 全局下载线程数（分片并发），由设置驱动 */
  static DownloadThreads = 16

  static setDownloadThreads(n) {
    const v = Number(n)
    this.DownloadThreads = Number.isFinite(v) ? Math.max(1, Math.min(64, v)) : 16
  }

  static VersionDir(versionId) {
    const root = this.rootForVersion(versionId)
    return path.join(root.path || this.MinecraftRoot, 'versions', String(versionId || ''))
  }

  static VersionJsonPath(versionId) {
    return path.join(this.VersionDir(versionId), `${versionId}.json`)
  }

  static VersionJarPath(versionId) {
    return path.join(this.VersionDir(versionId), `${versionId}.jar`)
  }

  static NativesDir(versionId) {
    return path.join(this.VersionDir(versionId), 'natives')
  }

  /**
   * 某个版本对应的游戏目录（.minecraft 根或 instances/<id>）。
   *
   * 关键：必须先按版本定位它真正所在的游戏目录（rootForVersion），
   * 否则备用目录里的版本会被当成主用目录的版本——装模组、更新、删除
   * 全都落在错误的目录里。版本尚未安装时 rootForVersion 会回退到 ActiveRoot，
   * 与旧行为一致。
   */
  static GameDirFor(versionId) {
    const id = String(versionId || '').trim()
    const root = this.rootForVersion(id)
    const base = root.path || this.MinecraftRoot
    // 未指定版本 或 关闭隔离：统一使用该目录的游戏根，
    // 避免生成 instances/（空 id）这种永远不被游戏读取的错误目录
    if (!this.VersionIsolation || !id) {
      return base
    }
    return path.join(path.join(base, 'instances'), id)
  }

  static ModsDirFor(versionId) {
    return path.join(this.GameDirFor(versionId), 'mods')
  }

  static ResourcePacksDirFor(versionId) {
    return path.join(this.GameDirFor(versionId), 'resourcepacks')
  }

  static ShaderPacksDirFor(versionId) {
    return path.join(this.GameDirFor(versionId), 'shaderpacks')
  }

  static DataPacksDirFor(versionId) {
    return path.join(this.GameDirFor(versionId), 'datapacks')
  }

  /**
   * 按资源类型返回应放入的游戏目录
   * @param {string} kind mod | resourcepack | shader | datapack | modpack | other
   */
  static DirForKind(kind, versionId) {
    switch (String(kind || '').toLowerCase()) {
      case 'mod':
        return this.ModsDirFor(versionId)
      case 'resourcepack':
        return this.ResourcePacksDirFor(versionId)
      case 'shader':
        return this.ShaderPacksDirFor(versionId)
      case 'datapack':
        return this.DataPacksDirFor(versionId)
      default:
        return this.ModsDirFor(versionId)
    }
  }

  static ensureBaseDirectories() {
    for (const dir of this.GameDirs) {
      try {
        fs.mkdirSync(dir.path, { recursive: true })
      } catch {
        /* 忽略目录创建失败 */
      }
    }
    try {
      fs.mkdirSync(this.LauncherRoot, { recursive: true })
    } catch {
      /* 忽略 */
    }
  }
}

export default GamePaths
