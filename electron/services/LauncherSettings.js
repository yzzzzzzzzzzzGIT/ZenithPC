import path from 'path'
import fs from 'fs/promises'
import fsSync from 'fs'

/** 内置 CurseForge API Key（用户可在设置里覆盖） */
export const DEFAULT_CF_KEY = '$2a$10$IE5tELev7AvvQ344JVuW.uCAfJAimuhuEjrQV36KBpmCrdl295S.m'

/** 内置微软登录 client id（自建 Azure 应用） */
export const DEFAULT_MS_CLIENT_ID = 'b26fdc83-5f17-42f4-aab6-83c5018ceb7e'

/**
 * 启动器持久化设置（zenithpc.json）
 * 路径以启动器目录为基准存储为相对路径（minecraftRoot 例外，见 save()）
 */
export class LauncherSettings {
  basePath = ''
  filePath = ''

  /** 配置文件结构版本号，便于后续升级迁移 */
  configVersion = 1

  async init(basePath) {
    this.basePath = basePath
    this.filePath = path.join(basePath, 'zenithpc.json')
  }

  // ===== 默认值 =====
  playerName = 'Player'
  maxMemoryMb = 2048
  javaPath = null
  microsoftClientId = 'b26fdc83-5f17-42f4-aab6-83c5018ceb7e'
  minecraftRoot = ''
  useMirror = false
  versionIsolation = true

  /** 启动器当前选中的版本（下载模组等操作的目标版本） */
  selectedVersionId = ''

  /** 启动游戏时附加的 JVM 参数 */
  extraJvmArgs = []

  /** 启动前自动进行内存优化（需要管理员权限） */
  memoryOptimizeOnLaunch = false

  /** 下载线程数（分片并发），默认 16 */
  downloadThreads = 16

  /** 右下角下载坞渲染路径：portal（独立层）/ inline（窗口内） */
  dockRenderPath = 'portal'

  // 界面语言（默认中文）
  language = 'zh-CN'

  // 账户
  accountName = ''
  accountUuid = ''
  accountToken = ''
  accountClientToken = ''
  accountUserType = 'legacy'
  accountSource = 'offline'
  accountApiRoot = ''
  yggdrasilApiRoot = 'https://littleskin.cn'
  offlineName = 'Player'
  offlineAvatarPath = ''
  accountAvatarLocal = ''
  accountAvatarUrl = ''
  accountSkinUrl = ''
  /** 完整的登录账户对象（供 token 刷新 / 启动时注入凭据） */
  microsoftAccount = null
  littleSkinAccount = null

  // 离线皮肤
  offlineSkinPath = ''
  offlineSkinModel = 'classic' // classic | slim
  skinLibrary = []

  // 外观
  themeId = 'light'
  glassEffect = false
  glassOpacity = 88
  /** 界面过渡动画速度倍率（0.5 慢 ~ 1.6 快），1 为默认 */
  animSpeed = 1
  backgroundImage = ''
  backgroundMusic = ''
  backgroundVideo = ''

  // Java 缺失时自动下载安装
  autoInstallJava = true

  /** 启动器自动更新源（支持 GitHub 仓库 owner/repo、Releases API 或 JSON 清单） */
  updateFeedUrl = ''
  /** 启动时自动检查更新 */
  autoCheckUpdate = true

  /**
   * CurseForge API Key（内置一份可用的，用户可在设置里覆盖）。
   * 为空时主进程会退回免密钥镜像（速度与稳定性都差一些）。
   */
  curseforgeApiKey = DEFAULT_CF_KEY

  /** 多账户认证体系：账户列表（含离线账户） */
  accounts = []

  /**
   * 游戏目录列表：主用 + 备用 + 用户自建。
   *  - primary 默认是启动器目录下的 .minecraft
   *  - secondary 默认是 %APPDATA%\.minecraft
   * 存储结构：[{ id, name, path, role: 'primary'|'secondary'|'custom' }]
   */
  gameDirs = []

  /** 插件市场索引地址（留空则使用内置 plugins-index.json） */
  pluginMarketIndexUrl = ''

  /** OLED 纯黑模式 */
  oledMode = false

  /** 自定义强调色（空串跟随主题） */
  accentOverride = ''

  // 网络代理（"梯子"）：下载走代理，缓解国外源超时
  proxyEnabled = false
  proxyUrl = ''
  proxyAutoDetect = true

  // 启动失败 AI 解读
  aiGuided = false
  aiErrorAnalysis = true
  aiApiUrl = 'https://ai.yzzzzzzzz.cn/v1/chat/completions'
  /** 网关访问令牌（留空则用内置密钥） */
  aiApiKey = ''
  aiModel = 'agnes-2.5-flash'

  // ===== 加载 / 保存 =====
  async load() {
    try {
      if (!this.filePath) return this
      // 首次运行：先规范化（补全 minecraftRoot 等），再落盘一份默认配置，便于用户查看/编辑
      if (!(await this._exists(this.filePath))) {
        this.normalize()
        await this.save()
        return this
      }
      const content = await fs.readFile(this.filePath, 'utf-8')
      const data = JSON.parse(content)
      Object.assign(this, data)
      this.normalize()
      return this
    } catch {
      return this
    }
  }

  async _exists(file) {
    try {
      await fs.access(file)
      return true
    } catch {
      return false
    }
  }

  /** 写入 zenithpc.json；成功返回 true，失败返回 false（并打印日志） */
  async save() {
    if (!this.filePath) return false
    try {
      // 保存前把绝对路径转成相对启动器目录的形式
      const copy = {
        configVersion: this.configVersion,
        playerName: this.playerName,
        maxMemoryMb: this.maxMemoryMb,
        javaPath: this._toStorablePath(this.javaPath),
        microsoftClientId: this.microsoftClientId,
        // 游戏目录：写入绝对路径，便于用户直接查看/编辑；normalize() 会在路径失效时回退到默认目录
        minecraftRoot: this.minecraftRoot || path.join(this.basePath, '.minecraft'),
        useMirror: this.useMirror,
        versionIsolation: this.versionIsolation,
        language: this.language,
        selectedVersionId: this.selectedVersionId,
        extraJvmArgs: Array.isArray(this.extraJvmArgs) ? this.extraJvmArgs : [],
        memoryOptimizeOnLaunch: !!this.memoryOptimizeOnLaunch,
        downloadThreads: Number(this.downloadThreads) || 16,
        dockRenderPath: this.dockRenderPath === 'inline' ? 'inline' : 'portal',

        accountName: this.accountName,
        accountUuid: this.accountUuid,
        accountToken: this.accountToken,
        accountClientToken: this.accountClientToken,
        accountUserType: this.accountUserType,
        accountSource: this.accountSource,
        accountApiRoot: this.accountApiRoot,
        yggdrasilApiRoot: this.yggdrasilApiRoot,
        offlineName: this.offlineName,
        offlineAvatarPath: this._toStorablePath(this.offlineAvatarPath),
        accountAvatarLocal: this._toStorablePath(this.accountAvatarLocal),
        accountAvatarUrl: this.accountAvatarUrl,
        accountSkinUrl: this.accountSkinUrl,
        microsoftAccount: this.microsoftAccount || null,
        littleSkinAccount: this.littleSkinAccount || null,
        // 多账户认证体系：账户列表（缺失会导致重启后账户全部消失）
        accounts: Array.isArray(this.accounts) ? this.accounts : [],
        curseforgeApiKey: this.curseforgeApiKey || '',
        gameDirs: Array.isArray(this.gameDirs) ? this.gameDirs : [],

        offlineSkinPath: this._toStorablePath(this.offlineSkinPath),
        offlineSkinModel: this.offlineSkinModel,
        skinLibView: this.skinLibView === 'list' ? 'list' : 'grid',
        skinLibrary: Array.isArray(this.skinLibrary)
          ? this.skinLibrary.map((item) => ({
              ...item,
              path: this._toStorablePath(item.path)
            }))
          : [],

        themeId: this.themeId,
        glassEffect: this.glassEffect,
        glassOpacity: this.glassOpacity,
        animSpeed: this.animSpeed,
        backgroundImage: this._toStorablePath(this.backgroundImage),
        backgroundMusic: this._toStorablePath(this.backgroundMusic),
        backgroundVideo: this._toStorablePath(this.backgroundVideo),

        autoInstallJava: this.autoInstallJava,
        proxyEnabled: this.proxyEnabled === true,
        proxyUrl: this.proxyUrl || '',
        proxyAutoDetect: this.proxyAutoDetect !== false,
        updateFeedUrl: this.updateFeedUrl || '',
        autoCheckUpdate: this.autoCheckUpdate !== false,
        pluginMarketIndexUrl: this.pluginMarketIndexUrl || '',
        oledMode: !!this.oledMode,
        accentOverride: this.accentOverride || '',

        aiGuided: !!this.aiGuided,
        aiErrorAnalysis: this.aiErrorAnalysis,
        aiApiUrl: this.aiApiUrl,
        aiApiKey: this.aiApiKey,
        aiModel: this.aiModel
      }
      await fs.writeFile(this.filePath, JSON.stringify(copy, null, 2))
      return true
    } catch (e) {
      console.error('Failed to save settings:', e)
      return false
    }
  }

  normalize() {
    if (!this.basePath) return
    // 游戏目录的相对路径以 exe 所在目录为基准
    if (!this.minecraftRoot) {
      this.minecraftRoot = path.join(this.basePath, '.minecraft')
    } else if (!path.isAbsolute(this.minecraftRoot)) {
      this.minecraftRoot = path.resolve(this.basePath, this.minecraftRoot)
    }
    // 验证目录存在
    if (!this._dirExists(this.minecraftRoot)) {
      this.minecraftRoot = path.join(this.basePath, '.minecraft')
    }

    // Java path
    if (this.javaPath && !this._fileExists(this.javaPath)) {
      this.javaPath = null
    }

    // Clean invalid paths
    this.backgroundImage = this._keepIfExists(this.backgroundImage)
    this.backgroundMusic = this._keepIfExists(this.backgroundMusic)
    this.backgroundVideo = this._keepIfExists(this.backgroundVideo)
    this.offlineAvatarPath = this._keepIfExists(this.offlineAvatarPath)
    this.accountAvatarLocal = this._keepIfExists(this.accountAvatarLocal)
    this.offlineSkinPath = this._keepIfExists(this.offlineSkinPath)

    // 皮肤库：只保留仍然存在的文件
    if (Array.isArray(this.skinLibrary)) {
      this.skinLibrary = this.skinLibrary
        .map((item) => {
          const resolved = this._keepIfExists(item.path)
          return resolved ? { ...item, path: resolved } : null
        })
        .filter(Boolean)
    } else {
      this.skinLibrary = []
    }

    if (!this.language) this.language = 'zh-CN'
    if (this.offlineSkinModel !== 'slim') this.offlineSkinModel = 'classic'
    if (!Number.isFinite(Number(this.glassOpacity))) this.glassOpacity = 88
    if (!Number.isFinite(Number(this.animSpeed))) this.animSpeed = 1
    this.animSpeed = Math.min(1.6, Math.max(0.5, Number(this.animSpeed)))

    // 新增配置项的类型兜底
    if (!Number.isFinite(Number(this.configVersion))) this.configVersion = 1
    if (typeof this.selectedVersionId !== 'string') this.selectedVersionId = ''
    if (typeof this.updateFeedUrl !== 'string') this.updateFeedUrl = ''
    if (typeof this.autoCheckUpdate !== 'boolean') this.autoCheckUpdate = true
    this.oledMode = !!this.oledMode
    if (typeof this.accentOverride !== 'string') this.accentOverride = ''
    if (!Array.isArray(this.extraJvmArgs)) this.extraJvmArgs = []
    this.memoryOptimizeOnLaunch = !!this.memoryOptimizeOnLaunch
    this.downloadThreads = Math.max(1, Math.min(64, Number(this.downloadThreads) || 16))
    this.dockRenderPath = this.dockRenderPath === 'inline' ? 'inline' : 'portal'
    if (this.microsoftAccount === undefined) this.microsoftAccount = null
    if (this.littleSkinAccount === undefined) this.littleSkinAccount = null
    if (!Array.isArray(this.skinLibrary)) this.skinLibrary = []

    // CurseForge API Key（内置一份，留空时主进程退回免密钥镜像）
    if (typeof this.curseforgeApiKey !== 'string' || !this.curseforgeApiKey.trim()) {
      this.curseforgeApiKey = DEFAULT_CF_KEY
    }
    // 多账户认证体系：账户列表
    if (!Array.isArray(this.accounts)) this.accounts = []
    // 游戏目录：主用（启动器目录 .minecraft）+ 备用（%APPDATA%\.minecraft）+ 用户自建
    this.gameDirs = this._normalizeGameDirs(this.gameDirs)
    this.proxyEnabled = this.proxyEnabled === true
    if (typeof this.proxyUrl !== 'string') this.proxyUrl = ''
    this.proxyAutoDetect = this.proxyAutoDetect !== false
    // 皮肤库视图：grid | list
    if (this.skinLibView !== 'list') this.skinLibView = 'grid'
    // AI 助手引导状态：严格布尔
    this.aiGuided = this.aiGuided === true

    // 微软登录 client id：留空时使用内置默认（自建 Azure 应用）
    if (!String(this.microsoftClientId || '').trim()) {
      this.microsoftClientId = 'b26fdc83-5f17-42f4-aab6-83c5018ceb7e'
    }

    // 旧配置直连上游 AI 或旧的 Worker 代理，升级后统一迁移到内置网关
    const LEGACY_AI_URLS = [
      'https://api.agnes-ai.cn/v1/chat/completions',
      'https://apihub.agnes-ai.com/v1/chat/completions',
      'https://apiproxy.gaoxixi-studio.workers.dev/v1/chat/completions'
    ]
    if (!this.aiApiUrl || LEGACY_AI_URLS.includes(String(this.aiApiUrl).trim())) {
      this.aiApiUrl = 'https://ai.yzzzzzzzz.cn/v1/chat/completions'
    }
  }

  _dirExists(dir) {
    try {
      return fsSync.statSync(dir).isDirectory()
    } catch {
      return false
    }
  }

  /** 备用游戏目录：%APPDATA%\.minecraft（官方启动器目录） */
  get defaultSecondaryRoot() {
    const appdata =
      process.env.APPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Roaming')
    return path.join(appdata || this.basePath, '.minecraft')
  }

  /** 主用游戏目录：启动器目录下的 .minecraft */
  get defaultPrimaryRoot() {
    return path.join(this.basePath, '.minecraft')
  }

  /**
   * 规范化游戏目录列表：
   *  - 永远保证有 primary / secondary 两条（缺了就补默认值）
   *  - custom 条目去掉空路径与重复项
   *  - 全部转成绝对路径
   */
  _normalizeGameDirs(list) {
    const primary = this.defaultPrimaryRoot
    const secondary = this.defaultSecondaryRoot
    const out = []
    const seen = new Set()
    const push = (item, fallback) => {
      const raw = String(item?.path || '').trim()
      const abs = raw ? (path.isAbsolute(raw) ? raw : path.resolve(this.basePath, raw)) : fallback.path
      const key = abs.toLowerCase()
      if (!abs || seen.has(key)) return
      seen.add(key)
      out.push({
        id: String(item?.id || fallback.id),
        name: String(item?.name || fallback.name),
        path: abs,
        role: fallback.role
      })
    }

    const incoming = Array.isArray(list) ? list : []
    const find = (role) => incoming.find((x) => x && x.role === role)
    const customs = incoming.filter((x) => x && x.role === 'custom')

    push(find('primary'), { id: 'primary', name: '主用目录', path: primary, role: 'primary' })
    push(find('secondary'), { id: 'secondary', name: '备用目录', path: secondary, role: 'secondary' })
    for (const item of customs) push(item, { id: item?.id || '', name: item?.name || '自定义目录', role: 'custom' })
    return out
  }

  _fileExists(file) {
    try {
      return fsSync.statSync(file).isFile()
    } catch {
      return false
    }
  }

  _keepIfExists(stored) {
    if (!stored) return ''
    try {
      const resolved = this._resolvePath(stored)
      return this._fileExists(resolved) ? resolved : ''
    } catch {
      return ''
    }
  }

  _resolvePath(stored) {
    if (!stored) return ''
    return path.isAbsolute(stored) ? stored : path.resolve(this.basePath, stored)
  }

  _toStorablePath(absolute) {
    if (!absolute) return absolute
    const full = path.resolve(absolute)
    if (full.startsWith(this.basePath)) {
      const rel = path.relative(this.basePath, full)
      return rel === '.' ? '' : rel
    }
    return full
  }

  // ===== 账户相关方法 =====
  getAccount() {
    return {
      playerName: this.accountName || this.offlineName,
      uuid: this.accountUuid,
      accessToken: this.accountToken,
      userType: this.accountUserType,
      isOnline: this.accountSource !== 'offline',
      source: this.accountSource,
      apiRoot: this.accountApiRoot,
      clientToken: this.accountClientToken,
      avatarUrl: this.accountAvatarUrl,
      avatarLocalPath: this.accountAvatarLocal,
      skinUrl: this.accountSkinUrl
    }
  }

  setAccount(account) {
    this.accountName = account.playerName || ''
    this.accountUuid = account.uuid || ''
    this.accountToken = account.accessToken || ''
    this.accountUserType = account.userType || 'legacy'
    this.accountSource = account.source || 'offline'
    this.accountApiRoot = account.apiRoot || ''
    this.accountClientToken = account.clientToken || ''
    this.accountAvatarUrl = account.avatarUrl || ''
    this.accountAvatarLocal = account.avatarLocalPath || ''
    this.accountSkinUrl = account.skinUrl || ''
  }

  clearAccount() {
    this.accountName = ''
    this.accountUuid = ''
    this.accountToken = ''
    this.accountUserType = 'legacy'
    this.accountSource = 'offline'
    this.accountApiRoot = ''
    this.accountClientToken = ''
    this.accountAvatarUrl = ''
    this.accountAvatarLocal = ''
    this.accountSkinUrl = ''
  }
}

export default LauncherSettings
