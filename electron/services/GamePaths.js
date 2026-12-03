import path from 'path'
import fs from 'fs'
import { app } from 'electron'

/**
 * 依赖标记文件名：版本目录下存在该文件时，表示它只是被加载器（Forge/OptiFine）
 * 作为父版本自动安装的依赖，不应出现在「已安装版本」列表中。
 */
export const DEP_FLAG = '.zenith-dependency'

/**
 * 集中管理目录布局：exe 同级创建 ZenithPC（启动器数据）与 .minecraft（游戏）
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

  /** 用户在设置中自定义的游戏根目录（绝对路径）；为空时用 exe 同级的 .minecraft */
  static _customMinecraftRoot = ''

  /** 由主进程在加载设置后调用，应用自定义游戏目录 */
  static setMinecraftRoot(dir) {
    const d = String(dir || '').trim()
    this._customMinecraftRoot = d && path.isAbsolute(d) ? d : ''
  }

  static get MinecraftRoot() {
    return this._customMinecraftRoot || path.join(this.exeDirectory, '.minecraft')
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
    return path.join(this.VersionsRoot, versionId)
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

  static GameDirFor(versionId) {
    const id = String(versionId || '').trim()
    // 未指定版本 或 关闭隔离：统一使用 .minecraft 根目录，
    // 避免生成 instances/（空 id）这种永远不被游戏读取的错误目录
    if (!this.VersionIsolation || !id) {
      return this.MinecraftRoot
    }
    return path.join(this.InstancesRoot, id)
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
    try {
      fs.mkdirSync(this.LauncherRoot, { recursive: true })
      fs.mkdirSync(this.MinecraftRoot, { recursive: true })
    } catch (e) {
      // 忽略目录创建失败
    }
  }
}

export default GamePaths
