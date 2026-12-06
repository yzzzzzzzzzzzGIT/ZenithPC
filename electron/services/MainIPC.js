import path from 'path'
import fsSync from 'fs'
import { BrowserWindow, shell, app, dialog } from 'electron'
import LauncherSettings from './LauncherSettings.js'
import { GamePaths } from './GamePaths.js'

/**
 * 主界面 IPC 处理器
 *
 * 约定：
 *  - 所有耗时操作都会通过 `launch:progress` 推送到渲染进程，载荷形如
 *    { stage, stageIndex, percent, progress, message, done }
 *  - 同步驱动任务栏进度条（Windows 任务栏 / macOS Dock）
 */
export class MainIPC {
  static settings = null
  static versionService = null
  static downloadManager = null
  static mainWindow = null
  /** 当前运行中的本地 Yggdrasil 皮肤服务器（保证游戏进程存活期间可访问） */
  static skinServer = null

  /** AI agent 动作：等待渲染层回传结果的挂起表 */
  static _pendingActions = new Map()

  /** 当前正在进行的微软登录的 AbortController（供取消） */
  static _msLoginAbort = null

  static async init() {
    // 初始化游戏目录（exe 同级创建 ZenithPC / .minecraft）
    GamePaths.ensureBaseDirectories()

    this.settings = new LauncherSettings()
    await this.settings.init(GamePaths.LauncherRoot)
    await this.settings.load()

    // 应用用户自定义的游戏目录与版本隔离设置
    GamePaths.setMinecraftRoot(this.settings.minecraftRoot)
    GamePaths.setGameDirs(this.settings.gameDirs)
    GamePaths.setVersionIsolation(this.settings.versionIsolation)
    GamePaths.setDownloadThreads(this.settings.downloadThreads)
    // 确保全部游戏目录存在（主用 / 备用 / 自定义）
    GamePaths.ensureBaseDirectories()

    this.versionService = new (await import('./VersionService.js')).default()

    // 修复历史数据：早期版本安装 Forge / OptiFine 时会把原版父版本一并列出。
    // 这里扫描已安装版本，凡是「被某个继承版本 inheritsFrom 引用」且自身是纯原版的，
    // 补上依赖标记，使其从「已安装版本」列表隐藏（用户只看到自己主动装的版本）。
    try {
      await this._markDependencyParents()
    } catch (e) {
      console.error('修复依赖版本标记失败：', e)
    }
    this.downloadManager = (await import('./DownloadManager.js')).default.getInstance()

    // 启动时静默续期微软令牌：accessToken 约 24 小时过期，
    // 不续期第二天启动就是"无效会话"。
    // 注意：不在这里 await——续期要几十秒，阻塞 init 会让 setupHandlers 迟迟
    // 没注册，渲染层先发请求就会拿到 "No handler registered"。
    // 实际触发点放在 setupHandlers 末尾（见文件末尾的 deferred 调用）。

    // 下载任务变化时推送到渲染进程（右下角下载坞）
    this.downloadManager.setOnChange((tasks) => {
      const win = this._window()
      if (!win) return
      try {
        win.webContents.send('downloads:progress', tasks)
      } catch {
        /* 窗口可能已销毁 */
      }
    })

    // 陶瓦一键联机：状态变化实时推送到渲染进程
    const { TerracottaService } = await import('./TerracottaService.js')
    TerracottaService.onState((state) => {
      const win = this._window()
      if (!win) return
      try {
        win.webContents.send('terracotta:state', state)
      } catch {
        /* 窗口可能已销毁 */
      }
    })

    // 同步镜像开关，并探测镜像可用性：
    // BMCLAPI 偶发整体不可用，若仍逐个文件先试镜像会因每文件超时而极慢，
    // 探测失败则本次会话直接使用官方源。
    const { MirrorService } = await import('./MirrorService.js')
    MirrorService.useMirror = this.settings.useMirror !== false
    // 注意：探测必须「不阻塞」——否则会拖慢 setupHandlers，页面先加载完并发起
    // IPC 请求时 handlers 尚未注册，出现 "No handler registered" 报错。
    MirrorService.probe(true)
      .then((healthy) => {
        if (MirrorService.useMirror) {
          console.log(healthy ? '[ZenithPC] 镜像可用，使用 BMCLAPI 加速' : '[ZenithPC] 镜像不可用，本次使用官方源')
        }
      })
      .catch(() => {})

    // 应用网络代理（"梯子"）：必须在任何下载之前完成。
    // 注意：探测/应用失败不阻断启动，回退直连。
    try {
      const { NetworkProxy } = await import('./NetworkProxy.js')
      const res = await NetworkProxy.apply({
        enabled: this.settings.proxyEnabled === true,
        url: this.settings.proxyUrl || '',
        autoDetect: this.settings.proxyAutoDetect !== false
      })
      if (res.applied) console.log('[ZenithPC] 已启用网络代理：' + res.url)
      else if (this.settings.proxyEnabled) console.log('[ZenithPC] 网络代理已开启但未解析到可用地址，暂为直连')
    } catch (e) {
      console.error('应用网络代理失败：', e)
    }

    const { SkinService } = await import('./SkinService.js')
    SkinService.ensureDirs()

    const { AvatarService } = await import('./AvatarService.js')
    AvatarService.ensureDirs()

    // 主题：首次运行把内置主题写成 yml，方便用户查看 / 自制
    const { ThemeService } = await import('./ThemeService.js')
    ThemeService.ensureBuiltinThemes()

    // 语音功能已封锁（见 tts:speak）。如需恢复，取消下方注释并还原 handler。
    // setTimeout(() => {
    //   import('./EdgeTtsService.js').then((m) => m.EdgeTtsService.warmup()).catch(() => {})
    // }, 4000)

    // 私人聊天：内核状态与聊天事件统一推送到渲染进程
    try {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      const { default: EasyTierService } = await import('./EasyTierService.js')
      PrivateChatService.onEvent((payload) => {
        const win = this._window()
        if (!win) return
        try {
          win.webContents.send('chat:event', payload)
        } catch {
          /* 窗口可能已销毁 */
        }
      })
      EasyTierService.onState((state) => {
        const win = this._window()
        if (!win) return
        try {
          win.webContents.send('chat:event', {
            type: 'tier',
            ts: Date.now(),
            tier: {
              installed: state.installed,
              status: state.status,
              downloadProgress: state.downloadProgress,
              downloadStage: state.downloadStage,
              errorType: state.errorType,
              errorMessage: state.errorMessage,
              virtualIp: state.virtualIp,
              peers: state.peers
            }
          })
        } catch {
          /* 窗口可能已销毁 */
        }
      })
      PrivateChatService.init().catch(() => {})
      app.on('before-quit', () => {
        try {
          PrivateChatService.shutdown()
        } catch {
          /* 忽略 */
        }
        EasyTierService.stop().catch(() => {})
      })
    } catch (err) {
      console.error('[ZenithPC] 初始化私人聊天失败：', err)
    }
  }

  /**
   * 扫描 versions/ 下所有版本，找出「被其它版本 inheritsFrom 引用」的父版本，
   * 若该父版本本身不是加载器（即没有向下继承别的版本），则为它补上依赖标记。
   * 用于修复历史数据：安装 Forge 时自动补的原版会被一并列出。
   */
  /**
   * 扫描 versions/ 下所有版本，找出「被其它版本 inheritsFrom 引用」的父版本，
   * 若该父版本本身不是加载器（即没有向下继承别的版本），则为它补上依赖标记。
   * 用于修复历史数据：安装 Forge 时自动补的原版会被一并列出。
   *
   * 多游戏目录：逐个目录都扫一遍。只扫当前激活目录的话，
   * 备用目录里的原版父版本不会被标记，仍然会在列表里重复显示。
   */
  static async _markDependencyParents() {
    const fs = await import('fs/promises')
    const path = await import('path')
    const { DEP_FLAG } = await import('./GamePaths.js')

    for (const root of GamePaths.GameDirs) {
      try {
        await MainIPC._markDependencyInRoot(path.join(root.path || '', 'versions'), fs, path, DEP_FLAG)
      } catch {
        /* 单个目录失败不影响其它目录 */
      }
    }
  }

  /** 在单个 versions 目录内补依赖标记 */
  static async _markDependencyInRoot(versionsRoot, fs, path, DEP_FLAG) {
    if (!versionsRoot) return
    let dirs = []
    try {
      dirs = (await fs.readdir(versionsRoot, { withFileTypes: true }))
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
    } catch {
      return
    }

    // 建立 inheritsFrom 映射
    const jsonOf = {}
    const parents = new Set()
    for (const id of dirs) {
      try {
        const raw = await fs.readFile(path.join(versionsRoot, id, `${id}.json`), 'utf-8')
        const data = JSON.parse(raw)
        jsonOf[id] = data
        if (data.inheritsFrom) parents.add(data.inheritsFrom)
      } catch {
        /* 忽略无效版本 */
      }
    }

    for (const pid of parents) {
      if (!jsonOf[pid]) continue
      // 父版本自身若也在继承别的版本（说明它本身是加载器），则不标记
      if (jsonOf[pid].inheritsFrom) continue
      const flag = path.join(versionsRoot, pid, DEP_FLAG)
      try {
        await fs.access(flag)
      } catch {
        await fs.writeFile(flag, '1', 'utf8').catch(() => {})
      }
    }
  }

  /** 由 main.js 在主窗口创建后注入 */
  static setMainWindow(win) {
    this.mainWindow = win
  }

  /**
   * 读取某个实例（版本）的真实元信息：游戏版本 + 加载器。
   * 依次尝试：版本 JSON -> 实例元数据 -> 按 id 命名规则猜。
   * @param {string} id 版本 / 实例 id
   * @returns {Promise<{versionId:string,gameVersion:string,loader:string,loaderVersion:string}>}
   */
  static async _versionMetaOf(id) {
    const vid = String(id || '').trim()
    if (!vid) return { versionId: '', gameVersion: '', loader: '', loaderVersion: '' }

    // 1) 优先：解析版本 JSON
    try {
      const { VersionInstaller } = await import('./VersionInstaller.js')
      const installer = new VersionInstaller()
      const vjson = await installer.resolveVersionJson(vid)
      const loader = detectLoaderFromJson(vjson, vid)
      return {
        versionId: vid,
        gameVersion: String(vjson?.inheritsFrom || vid || ''),
        loader: loader.name,
        loaderVersion: loader.version
      }
    } catch {
      /* 继续回退 */
    }

    // 2) 回退：实例元数据里可能记录了 gameVersion / loader
    try {
      const { InstanceService } = await import('./InstanceService.js')
      const meta = await InstanceService.info(vid)
      if (meta && (meta.gameVersion || meta.loader)) {
        return {
          versionId: vid,
          gameVersion: String(meta.gameVersion || ''),
          loader: String(meta.loader || 'vanilla'),
          loaderVersion: String(meta.loaderVersion || '')
        }
      }
    } catch {
      /* 继续回退 */
    }

    // 3) 回退：按 id 命名规则解析（与前端 parseInstanceMetaLegacy 一致）
    const guess = (() => {
      const s = vid
      let m = s.match(/^fabric-loader-[\d.]+-(.+)$/i)
      if (m) return { gameVersion: m[1], loader: 'fabric' }
      m = s.match(/^quilt-loader-[\d.]+-(.+)$/i)
      if (m) return { gameVersion: m[1], loader: 'quilt' }
      m = s.match(/^(.+?)-forge-[\d.]+$/i)
      if (m) return { gameVersion: m[1], loader: 'forge' }
      m = s.match(/^(.+?)-Optifine_/i)
      if (m) return { gameVersion: m[1], loader: 'optifine' }
      if (/^neoforge-[\d.]+$/i.test(s)) return { gameVersion: '', loader: 'neoforge' }
      if (/^\d+\.\d+/.test(s)) return { gameVersion: s, loader: 'vanilla' }
      return { gameVersion: '', loader: 'vanilla' }
    })()

    return {
      versionId: vid,
      gameVersion: guess.gameVersion,
      loader: guess.loader,
      loaderVersion: ''
    }
  }

  /**
   * 启动时静默续期微软账户令牌。
   * 只有当前账户是微软账户且存了 refresh_token 才动手；
   * 任何失败（断网 / 令牌被吊销）都静默返回，等用户手动操作。
   */
  static async _refreshMicrosoftQuietly() {
    const s = this.settings
    if (!s || s.accountSource !== 'microsoft') return null
    const current = s.microsoftAccount
    if (!current?.refreshToken) return null
    try {
      const { MicrosoftAuthService } = await import('./MicrosoftAuthService.js')
      const account = await new MicrosoftAuthService().refreshAccount(
        current,
        String(s.microsoftClientId || '').trim()
      )
      s.microsoftAccount = account
      s.accountToken = account.accessToken || s.accountToken
      s.accountName = account.name || s.accountName
      s.accountUuid = account.uuid || s.accountUuid
      s.accountUserType = 'mojang'
      s.playerName = account.name || s.playerName
      if (account.skinUrl) s.accountSkinUrl = account.skinUrl
      if (account.avatarUrl) s.accountAvatarUrl = account.avatarUrl
      const list = Array.isArray(s.accounts) ? s.accounts.slice() : []
      let changed = false
      for (let i = 0; i < list.length; i++) {
        const a = list[i]
        if (a?.source !== 'microsoft') continue
        if ((a.uuid || a.name) !== (current.uuid || current.name)) continue
        list[i] = { ...a, token: account.accessToken || a.token, name: account.name || a.name }
        changed = true
      }
      if (changed) s.accounts = list
      await s.save()
      console.log('[ZenithPC] 微软账户令牌已静默续期')
      return account
    } catch (e) {
      console.warn('[ZenithPC] 微软令牌续期失败：', e?.message || e)
      return null
    }
  }

  /* ================= 内部工具 ================= */

  /**
   * 转成纯对象 / 纯数组，剥离类实例与代理，保证 IPC 结构化克隆可序列化。
   */
  static _plain(value) {
    if (value === undefined) return undefined
    try {
      return JSON.parse(JSON.stringify(value))
    } catch {
      return value
    }
  }

  static _window() {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) return this.mainWindow
    const all = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed())
    return all[0] || null
  }

  /** 规整公共节点参数（字符串或字符串数组 → 去空后的字符串数组） */
  static _nodes(value) {
    if (Array.isArray(value)) return value.map((v) => String(v || '').trim()).filter(Boolean)
    if (typeof value === 'string') {
      return value
        .split(/[\r\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    }
    return []
  }

  /** 向渲染进程推送进度 + 同步任务栏进度条 */
  static _report(payload) {
    const win = this._window()
    if (!win) return
    const data = { ...payload }
    if (typeof data.percent === 'number' && typeof data.progress !== 'number') {
      data.progress = data.percent
    }
    try {
      win.webContents.send('launch:progress', data)
    } catch {
      /* 窗口可能已销毁 */
    }
    if (typeof data.percent === 'number' && !data.done) {
      try {
        win.setProgressBar(Math.max(0, Math.min(1, data.percent / 100)))
      } catch {
        /* 忽略 */
      }
    }
  }

  /**
   * 向渲染进程推送「安装」进度（独立于 launch:progress 通道，避免下载界面
   * 显示成启动游戏时的阶段文案）+ 同步任务栏进度条。
   */
  static _reportInstall(payload) {
    const win = this._window()
    if (!win) return
    const data = { ...payload }
    try {
      win.webContents.send('installs:progress', data)
    } catch {
      /* 窗口可能已销毁 */
    }
    if (typeof data.percent === 'number' && !data.done) {
      try {
        win.setProgressBar(Math.max(0, Math.min(1, data.percent / 100)))
      } catch {
        /* 忽略 */
      }
    }
  }

  /** 统计某个游戏目录下的已安装版本数（供游戏目录列表展示） */
  static _countVersionsOf(rootPath) {
    try {
      const dir = path.join(rootPath, 'versions')
      return fsSync
        .readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .length
    } catch {
      return 0
    }
  }

  /** 游戏目录列表（附带 active 标记与版本数量），供渲染层直接使用 */
  static async _rootList() {
    return GamePaths.GameDirs.map((d) => ({
      ...d,
      active: d.id === GamePaths.ActiveRoot.id,
      versions: MainIPC._countVersionsOf(d.path)
    }))
  }

  /** 任务栏进度归零 */
  static _clearTaskbarProgress() {
    const win = this._window()
    if (!win) return
    try {
      win.setProgressBar(-1)
    } catch {
      /* 忽略 */
    }
  }

  /** 向渲染进程广播游戏运行状态（用于“结束运行”按钮的显隐） */
  static _gameState(running, extra = {}) {
    const win = this._window()
    if (!win) return
    try {
      win.webContents.send('launch:state', { running: !!running, ...extra })
    } catch {
      /* 窗口可能已销毁 */
    }
  }

  static setupHandlers(ipcMain) {
    /* ================= Settings ================= */
    ipcMain.handle('settings:load', async () => {
      // 返回纯对象：LauncherSettings 是类实例，统一转成普通对象再交给 IPC
      return this._plain(this.settings)
    })

    ipcMain.handle('settings:save', async (_, settingsData) => {
      // 保存时同步游戏目录 / 版本隔离到 GamePaths，使自定义目录立即生效
      if (settingsData && typeof settingsData === 'object') {
        if ('minecraftRoot' in settingsData) {
          GamePaths.setMinecraftRoot(settingsData.minecraftRoot)
        }
        if ('gameDirs' in settingsData) {
          GamePaths.setGameDirs(settingsData.gameDirs)
        }
        if ('versionIsolation' in settingsData) {
          GamePaths.setVersionIsolation(settingsData.versionIsolation)
        }
        if ('downloadThreads' in settingsData) {
          GamePaths.setDownloadThreads(settingsData.downloadThreads)
        }
        GamePaths.ensureBaseDirectories()
      }
      // 账户凭据只由主进程维护：渲染层的设置快照里带着旧的 microsoftAccount /
      // littleSkinAccount，直接写回会把刚续期的 refreshToken 覆盖成旧的，
      // 或把刚删除的账户"复活"。这里先存档，写回后还原。
      const keptMicrosoft = this.settings.microsoftAccount
      const keptLittleSkin = this.settings.littleSkinAccount
      Object.assign(this.settings, settingsData || {})
      if (settingsData && typeof settingsData === 'object') {
        if ('microsoftAccount' in settingsData) this.settings.microsoftAccount = keptMicrosoft
        if ('littleSkinAccount' in settingsData) this.settings.littleSkinAccount = keptLittleSkin
      }
      // save() 内部已捕获异常并返回布尔值，避免整个 IPC 处理器 reject
      const ok = await this.settings.save()
      // 同步镜像开关：失败不影响保存结果（此前这里的动态 import 若抛错会导致
      // 整个 handler reject，渲染进程收到异常后显示“保存失败”）
      try {
        const { MirrorService } = await import('./MirrorService.js')
        MirrorService.useMirror = this.settings.useMirror !== false
        // 开关变化后重新探测（不阻塞保存返回）
        MirrorService.probe(true).catch(() => {})
      } catch (e) {
        console.error('同步镜像开关失败:', e)
      }
      return ok !== false
    })

    /* ================= 应用信息 ================= */
    ipcMain.handle('get-app-path', (_, name) => {
      try {
        return app.getPath(name || 'userData')
      } catch {
        return ''
      }
    })

    ipcMain.handle('app:version', () => app.getVersion())

    /* ================= Game paths ================= */
    ipcMain.handle('game-paths:get-minecraft-root', () => GamePaths.MinecraftRoot)
    ipcMain.handle('game-paths:get-launcher-root', () => GamePaths.LauncherRoot)

    /* ================= 游戏目录（主用 / 备用 / 自定义） ================= */
    ipcMain.handle('game-paths:list-roots', () => this._rootList())
    ipcMain.handle('game-paths:add-root', async (_, payload = {}) => {
      const raw = String(payload.path || '').trim()
      if (!raw) return { success: false, error: '目录不能为空' }
      const abs = path.isAbsolute(raw) ? raw : path.resolve(raw)
      const list = [...(this.settings.gameDirs || [])]
      if (list.some((d) => String(d.path || '').toLowerCase() === abs.toLowerCase())) {
        return { success: false, error: '该目录已在列表中' }
      }
      try {
        const fss = await import('fs')
        fss.default.mkdirSync(abs, { recursive: true })
      } catch (e) {
        return { success: false, error: e?.message || '无法创建目录' }
      }
      list.push({
        id: 'dir-' + Date.now().toString(36),
        name: String(payload.name || '').trim() || abs.split(/[\\/]/).filter(Boolean).pop() || '自定义目录',
        path: abs,
        role: 'custom'
      })
      this.settings.gameDirs = list
      GamePaths.setGameDirs(list)
      await this.settings.save()
      return { success: true, roots: await this._rootList() }
    })
    ipcMain.handle('game-paths:remove-root', async (_, id) => {
      const key = String(id || '')
      const target = (this.settings.gameDirs || []).find((d) => d.id === key)
      if (!target) return { success: false, error: '目录不存在' }
      if (target.role !== 'custom') return { success: false, error: '主用 / 备用目录不可删除' }
      this.settings.gameDirs = (this.settings.gameDirs || []).filter((d) => d.id !== key)
      GamePaths.setGameDirs(this.settings.gameDirs)
      if (GamePaths.ActiveRoot.id === key) GamePaths.setActiveRoot('')
      await this.settings.save()
      return { success: true, roots: await this._rootList() }
    })
    ipcMain.handle('game-paths:open-root', async (_, id) => {
      const dir = GamePaths.GameDirs.find((d) => d.id === String(id || '')) || GamePaths.ActiveRoot
      try {
        await shell.openPath(dir.path)
        return true
      } catch {
        return false
      }
    })
    ipcMain.handle('game-paths:set-active-root', async (_, id) => {
      GamePaths.setActiveRoot(String(id || ''))
      return { success: true, active: GamePaths.ActiveRoot.id }
    })

    ipcMain.handle('game-paths:get-version-root', (_, versionId) =>
      GamePaths.rootForVersion(versionId).path
    )
    ipcMain.handle('game-paths:get-version-dir', (_, versionId) => GamePaths.VersionDir(versionId))
    ipcMain.handle('game-paths:get-mods-dir', (_, versionId) => GamePaths.ModsDirFor(versionId))
    ipcMain.handle('game-paths:get-resourcepacks-dir', (_, versionId) =>
      GamePaths.ResourcePacksDirFor(versionId)
    )

    /* ================= Versions ================= */
    ipcMain.handle('loaders:versions', async (_, id, gv) => {
      const fetchJson = async (url) => {
        try {
          const res = await fetch(url, { headers: { 'User-Agent': 'ZenithPC/1.0' }, signal: AbortSignal.timeout(15000) })
          if (!res.ok) throw new Error('HTTP ' + res.status)
          return await res.json()
        } catch { return null }
      }
      const fetchText = async (url) => {
        try {
          const res = await fetch(url, { headers: { 'User-Agent': 'ZenithPC/1.0' }, signal: AbortSignal.timeout(15000) })
          if (!res.ok) throw new Error('HTTP ' + res.status)
          return await res.text()
        } catch { return '' }
      }
      const fetchMaven = async (url) => {
        let mirrored = url
        if (url.includes('maven.minecraftforge.net')) mirrored = url.replace('https://maven.minecraftforge.net', 'https://bmclapi2.bangbang93.com/maven')
        if (url.includes('maven.neoforged.net/releases')) mirrored = url.replace('https://maven.neoforged.net/releases', 'https://bmclapi2.bangbang93.com/maven')
        
        let text = await fetchText(mirrored)
        if (!text && mirrored !== url) text = await fetchText(url)
        if (!text) return []
        return [...text.matchAll(/<version>([^<]+)<\/version>/g)].map((m) => m[1])
      }

      try {
        if (id === 'fabric') {
          const j = await fetchJson(`https://meta.fabricmc.net/v2/versions/loader/${gv}`)
          return (Array.isArray(j) ? j : [])
            .map((x) => x?.loader?.version)
            .filter(Boolean)
            .slice(0, 40)
            .map((v) => ({ label: v, value: v }))
        }
        if (id === 'quilt') {
          const j = await fetchJson(`https://meta.quiltmc.org/v3/versions/loader/${gv}`)
          return (Array.isArray(j) ? j : [])
            .map((x) => x?.loader?.version)
            .filter(Boolean)
            .slice(0, 40)
            .map((v) => ({ label: v, value: v }))
        }
        if (id === 'forge') {
          const all = await fetchMaven('https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml')
          const versions = all.filter((v) => v.startsWith(`${gv}-`)).reverse()
          if (!versions.length) return []
          let recommended = ''
          try {
            const j = await fetchJson('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json')
            if (j) recommended = j.promos?.[`${gv}-recommended`] || ''
          } catch { /* 忽略 */ }
          return versions.slice(0, 40).map((v) => {
            const short = v.slice(gv.length + 1)
            return { label: short === recommended ? `${short} (推荐)` : short, value: short }
          })
        }
        if (id === 'neoforge') {
          const all = await fetchMaven('https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml')
          const parts = String(gv || '').split('.')
          let prefix = String(gv || '')
          if (parts[0] === '1' && parts.length === 3) prefix = `${parts[1]}.${parts[2]}`
          else if (parts[0] === '1' && parts.length === 2) prefix = `${parts[1]}.0`
          const filtered = all
            .filter((v) => v.startsWith(`${prefix}.`) && !v.includes('-beta'))
            .reverse()
          return filtered.slice(0, 40).map((v) => ({ label: v, value: v }))
        }
        if (id === 'optifine') {
          const j = await fetchJson(`https://bmclapi2.bangbang93.com/optifine/${encodeURIComponent(gv)}`)
          const list = (Array.isArray(j) ? j : [])
            .filter((x) => x && x.patch && x.type)
            .map((x) => ({
              type: String(x.type),
              patch: String(x.patch),
              forge: String(x.forge || '').trim(),
              preview: /pre/i.test(String(x.patch))
            }))
          const rank = (patch) => {
            const m = String(patch).match(/^([A-Za-z]*)(\d*)/)
            if (!m) return 0
            const alpha = m[1].toUpperCase()
            const num = parseInt(m[2], 10) || 0
            let aVal = 0
            for (let i = 0; i < alpha.length; i++) aVal = aVal * 26 + alpha.charCodeAt(i) - 64
            return aVal * 10000 + num
          }
          list.sort((a, b) => {
            if (a.preview !== b.preview) return a.preview ? 1 : -1
            return rank(b.patch) - rank(a.patch)
          })
          return list.map((x) => {
            const tags = []
            if (x.forge) tags.push(`需搭配 ${x.forge}`)
            if (x.preview) tags.push('预览版')
            const label = tags.length ? `${x.patch}（${tags.join('，')}）` : x.patch
            return { label, value: JSON.stringify({ type: x.type, patch: x.patch, forge: x.forge }) }
          })
        }
        return []
      } catch (err) {
        console.error('[loaders:versions]', err)
        return []
      }
    })

    ipcMain.handle('versions:get-manifest', async () => {
      return await this.versionService.getManifestAsync()
    })

    ipcMain.handle('versions:get-detail', async (_, versionId) => {
      return await this.versionService.getVersionDetailAsync(versionId)
    })

    ipcMain.handle('versions:get-installed', async () => {
      return await this.versionService.getInstalledVersions()
    })

    /**
     * 完整安装（补全文件 / 解压 / 资源），带阶段进度。
     * options.loader 指定模组加载器（fabric/quilt/forge/neoforge），为空或 vanilla 时安装原版。
     */
    ipcMain.handle('versions:install', async (_, versionId, options = {}) => {
      const loader = String(options?.loader || 'vanilla').toLowerCase()
      const label =
        loader && loader !== 'vanilla' ? `安装 ${loader} · ${versionId}` : `安装 Minecraft ${versionId}`
      // 注册到下载坞：让右下角下载坞能实时显示「安装」任务（此前安装不进下载坞）
      const task = this.downloadManager.add(label)
      const report = (msg) => {
        const pct = typeof msg?.percent === 'number' ? msg.percent : null
        if (pct != null) this.downloadManager.updateProgress(task.id, pct)
        this._reportInstall({ ...msg, id: task.id, title: label })
      }
      try {
        let res
        if (loader && loader !== 'vanilla') {
          const { LoaderInstaller } = await import('./LoaderInstaller.js')
          const installer = new LoaderInstaller()
          res = await installer.installAsync(
            { loader, loaderVersion: options?.loaderVersion, gameVersion: versionId },
            report
          )
        } else {
          const { VersionInstaller } = await import('./VersionInstaller.js')
          const installer = new VersionInstaller()
          res = await installer.installAsync(versionId, report, { withAssets: true })
        }
        this.downloadManager.complete(task.id, true, '安装完成')
        this._reportInstall({
          id: task.id,
          title: label,
          stage: 'done',
          percent: 100,
          message: '安装完成',
          done: true
        })
        this._clearTaskbarProgress()
        return {
          success: true,
          versionDir: res.versionDir,
          versionId: res.versionId || versionId
        }
      } catch (err) {
        const message = err?.message || '安装失败'
        this.downloadManager.complete(task.id, false, message)
        this._reportInstall({
          id: task.id,
          title: label,
          stage: 'done',
          percent: 100,
          message,
          done: true,
          error: message
        })
        this._clearTaskbarProgress()
        return { success: false, error: message }
      }
    })

    /** 删除一个已安装版本（版本目录 + 对应的隔离实例目录） */
    ipcMain.handle('versions:delete', async (_, versionId) => {
      const id = String(versionId || '').trim()
      if (!id) return { success: false, error: '版本 ID 为空' }
      const fs = await import('fs/promises')
      const path = await import('path')
      try {
        await fs.rm(GamePaths.VersionDir(id), { recursive: true, force: true })
        // 版本隔离模式下同时清理实例目录，避免残留（必须确认在 instances 下，防止误删整个 .minecraft）
        // 注意：这里用「该版本所在目录」的 instances，而不是当前激活目录的
        const root = GamePaths.rootForVersion(id)
        const instanceDir = GamePaths.GameDirFor(id)
        const instancesRoot = path.join(root.path || GamePaths.MinecraftRoot, 'instances')
        const rel = path.relative(instancesRoot, instanceDir)
        if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
          await fs.rm(instanceDir, { recursive: true, force: true })
        }
        return { success: true, versionId: id }
      } catch (err) {
        return { success: false, error: err?.message || '删除失败' }
      }
    })

    /* ================= Downloads ================= */
    ipcMain.handle('downloads:download', async (_, url, dest, sha1, size) => {
      const dlService = new (await import('./DownloadService.js')).default()
      const task = this.downloadManager.add(`下载 ${path.basename(dest)}`, async (control) => {
        await dlService.downloadAsync(
          url,
          dest,
          sha1,
          size,
          (progress) => {
            const pct =
              progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0
            this.downloadManager.updateProgress(task.id, pct, {
              received: progress.done,
              total: progress.total
            })
          },
          control
        )
      })
      await this.downloadManager.wait(task.id).catch(() => {})
      const finished = this.downloadManager.tasks.get(task.id)
      if (finished && finished.status === 'failed') {
        throw new Error(finished.error || '下载失败')
      }
      return task.id
    })

    ipcMain.handle('downloads:tasks', () => this.downloadManager.tasksArray)

    ipcMain.handle('downloads:clear-finished', () => {
      this.downloadManager.removeFinished()
      return this.downloadManager.tasksArray
    })

    /* ================= 下载任务控制（暂停/继续/取消/重试/限速） ================= */
    ipcMain.handle('downloads:pause', (_, taskId) => this.downloadManager.pause(String(taskId || '')))
    ipcMain.handle('downloads:resume', (_, taskId) => this.downloadManager.resume(String(taskId || '')))
    ipcMain.handle('downloads:cancel', (_, taskId) => this.downloadManager.cancel(String(taskId || '')))
    ipcMain.handle('downloads:retry', (_, taskId) => this.downloadManager.retry(String(taskId || '')))
    ipcMain.handle('downloads:set-rate-limit', (_, taskId, bytesPerSec) =>
      this.downloadManager.setRateLimit(String(taskId || ''), bytesPerSec)
    )
    ipcMain.handle('downloads:set-global-rate-limit', (_, bytesPerSec) =>
      this.downloadManager.setGlobalRateLimit(bytesPerSec)
    )
    ipcMain.handle('downloads:get-global-rate-limit', () => this.downloadManager.globalRateLimit)

    /**
     * 下载并安装「模组 / 资源包 / 光影 / 数据包」到对应版本的正确目录。
     * kind: mod | resourcepack | shader | datapack
     * payload.withDeps = true 且 kind === 'mod' 时，自动递归补齐 Modrinth 前置依赖。
     */
    ipcMain.handle('projects:install', async (_, payload = {}) => {
      const {
        url,
        filename,
        sha1 = null,
        size = 0,
        kind = 'mod',
        versionId = '',
        withDeps = false,
        projectId = '',
        modVersionId = '',
        gameVersion = '',
        loader = '',
        includeOptional = false
      } = payload || {}
      if (!withDeps && (!url || !filename)) {
        return { success: false, error: '缺少下载地址或文件名' }
      }

      const target = String(versionId || this.settings.selectedVersionId || '')

      // 依赖自动补齐：走 Modrinth 递归解析
      if (withDeps && kind === 'mod') {
        const label = `安装模组 ${filename || projectId || modVersionId}`
        const task = this.downloadManager.add(label, async (control) => {
          const { ModDependencyService } = await import('./ModDependencyService.js')
          const svc = new ModDependencyService()
          const result = await svc.installWithDependencies({
            versionId: modVersionId || '',
            projectId: projectId || '',
            gameVersion,
            loader,
            targetVersionId: target,
            includeOptional,
            onProgress: (p) => {
              if (control?.aborted) throw new Error('Download cancelled')
              this.downloadManager.updateProgress(task.id, p.percent ?? 0)
              this._reportInstall({
                id: task.id,
                title: label,
                stage: 'files',
                stageIndex: 1,
                percent: p.percent ?? 0,
                message: p.message || ''
              })
            }
          })
          this._clearTaskbarProgress()
          return { message: `已安装 ${result.installed.length} 个文件` }
        })
        await this.downloadManager.wait(task.id).catch(() => {})
        const finished = this.downloadManager.tasks.get(task.id)
        if (finished && finished.status === 'failed') {
          return { success: false, error: finished.error || '安装失败' }
        }
        if (finished && finished.status === 'cancelled') {
          return { success: false, error: '已取消' }
        }
        const dir = GamePaths.DirForKind(kind, target)
        return { success: true, dest: dir, dir, filename: filename || '' }
      }

      const dir = GamePaths.DirForKind(kind, target)
      const fs = await import('fs/promises')
      const dest = path.join(dir, path.basename(String(filename)))
      const dlService = new (await import('./DownloadService.js')).default()

      try {
        await fs.mkdir(dir, { recursive: true })
      } catch (err) {
        return { success: false, error: err?.message || '创建目录失败' }
      }

      const task = this.downloadManager.add(`下载 ${path.basename(dest)}`, async (control) => {
        await dlService.downloadAsync(
          url,
          dest,
          sha1,
          size,
          (progress) => {
            const pct =
              progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0
            this.downloadManager.updateProgress(task.id, pct, {
              received: progress.done,
              total: progress.total
            })
          },
          control
        )
      })
      await this.downloadManager.wait(task.id).catch(() => {})
      const finished = this.downloadManager.tasks.get(task.id)
      if (finished && finished.status === 'failed') {
        return { success: false, error: finished.error || '下载失败' }
      }
      if (finished && finished.status === 'cancelled') {
        return { success: false, error: '已取消' }
      }
      return { success: true, dest, dir, filename: path.basename(dest) }
    })

    /* ================= 实例管理（版本隔离目录） ================= */
    ipcMain.handle('instances:list', async () => {
      const { InstanceService } = await import('./InstanceService.js')
      return this._plain(await InstanceService.list())
    })

    ipcMain.handle('instances:info', async (_, id) => {
      const { InstanceService } = await import('./InstanceService.js')
      return this._plain(await InstanceService.info(String(id || '')))
    })

    ipcMain.handle('instances:create', async (_, id, meta = {}) => {
      const { InstanceService } = await import('./InstanceService.js')
      try {
        return { success: true, instance: this._plain(await InstanceService.create(id, meta)) }
      } catch (err) {
        return { success: false, error: err?.message || '创建失败' }
      }
    })

    ipcMain.handle('instances:set-meta', async (_, id, patch = {}) => {
      const { InstanceService } = await import('./InstanceService.js')
      try {
        return { success: true, meta: this._plain(await InstanceService.setMeta(String(id || ''), patch)) }
      } catch (err) {
        return { success: false, error: err?.message || '保存失败' }
      }
    })

    ipcMain.handle('instances:remove', async (_, id) => {
      const { InstanceService } = await import('./InstanceService.js')
      try {
        return this._plain(await InstanceService.remove(String(id || '')))
      } catch (err) {
        return { success: false, error: err?.message || '删除失败' }
      }
    })

    ipcMain.handle('instances:clone', async (_, from, to) => {
      const { InstanceService } = await import('./InstanceService.js')
      try {
        return {
          success: true,
          instance: this._plain(await InstanceService.clone(String(from || ''), String(to || '')))
        }
      } catch (err) {
        return { success: false, error: err?.message || '复制失败' }
      }
    })

    ipcMain.handle('instances:worlds', async (_, id) => {
      const { InstanceService } = await import('./InstanceService.js')
      return this._plain(await InstanceService.worlds(String(id || '')))
    })

    ipcMain.handle('instances:open-folder', async (_, id) => {
      const { InstanceService } = await import('./InstanceService.js')
      await shell.openPath(InstanceService.dirOf(String(id || '')))
      return true
    })

    /* ================= 备份 / 还原（世界 / 实例 / 版本） ================= */
    ipcMain.handle('backups:list', async () => {
      const { BackupService } = await import('./BackupService.js')
      return this._plain(await BackupService.list())
    })

    ipcMain.handle('backups:create', async (_, payload = {}) => {
      const { BackupService } = await import('./BackupService.js')
      try {
        return this._plain(await BackupService.create(payload))
      } catch (err) {
        return { success: false, error: err?.message || '备份失败' }
      }
    })

    ipcMain.handle('backups:restore', async (_, id, opts = {}) => {
      const { BackupService } = await import('./BackupService.js')
      try {
        return this._plain(await BackupService.restore(String(id || ''), opts))
      } catch (err) {
        return { success: false, error: err?.message || '还原失败' }
      }
    })

    ipcMain.handle('backups:remove', async (_, id) => {
      const { BackupService } = await import('./BackupService.js')
      return this._plain(await BackupService.remove(String(id || '')))
    })

    ipcMain.handle('backups:open-folder', async () => {
      const { BackupService } = await import('./BackupService.js')
      await BackupService.ensureDir()
      await shell.openPath(BackupService.Root)
      return true
    })

    /* ================= 崩溃日志捕获 / 一键分析 ================= */
    ipcMain.handle('crash:list', async (_, instanceId) => {
      const { CrashService } = await import('./CrashService.js')
      return this._plain(await CrashService.list(String(instanceId || '')))
    })

    ipcMain.handle('crash:read', async (_, filePath) => {
      const { CrashService } = await import('./CrashService.js')
      return this._plain(await CrashService.read(String(filePath || '')))
    })

    ipcMain.handle('crash:diagnose', async (_, text) => {
      const { CrashService } = await import('./CrashService.js')
      return this._plain(CrashService.diagnose(String(text || '')))
    })

    ipcMain.handle('crash:analyze', async (_, payload = {}) => {
      const { CrashService } = await import('./CrashService.js')
      try {
        return this._plain(
          await CrashService.analyze({
            filePath: payload.filePath || '',
            text: payload.text || '',
            useAi: !!payload.useAi,
            settings: this._plain(this.settings)
          })
        )
      } catch (err) {
        return { success: false, error: err?.message || '分析失败' }
      }
    })

    ipcMain.handle('crash:open-folder', async (_, instanceId) => {
      const dir = path.join(GamePaths.GameDirFor(String(instanceId || '')), 'crash-reports')
      await shell.openPath(dir)
      return true
    })

    /* ================= 服务器列表 / 快捷加入 ================= */
    ipcMain.handle('servers:list', async (_, instanceId) => {
      const { ServerListService } = await import('./ServerListService.js')
      return this._plain(await ServerListService.list(String(instanceId || '')))
    })

    ipcMain.handle('servers:add', async (_, instanceId, server = {}) => {
      const { ServerListService } = await import('./ServerListService.js')
      try {
        return this._plain(await ServerListService.add(String(instanceId || ''), server))
      } catch (err) {
        return { success: false, error: err?.message || '添加失败' }
      }
    })

    ipcMain.handle('servers:update', async (_, instanceId, index, patch = {}) => {
      const { ServerListService } = await import('./ServerListService.js')
      try {
        return this._plain(await ServerListService.update(String(instanceId || ''), index, patch))
      } catch (err) {
        return { success: false, error: err?.message || '保存失败' }
      }
    })

    ipcMain.handle('servers:remove', async (_, instanceId, index) => {
      const { ServerListService } = await import('./ServerListService.js')
      try {
        return this._plain(await ServerListService.remove(String(instanceId || ''), index))
      } catch (err) {
        return { success: false, error: err?.message || '删除失败' }
      }
    })

    ipcMain.handle('servers:clear', async (_, instanceId) => {
      const { ServerListService } = await import('./ServerListService.js')
      return this._plain(await ServerListService.clear(String(instanceId || '')))
    })

    ipcMain.handle('servers:open-folder', async (_, instanceId) => {
      const { ServerListService } = await import('./ServerListService.js')
      await shell.showItemInFolder(ServerListService.fileFor(String(instanceId || '')))
      return true
    })

    /* ================= 整合包一键导入 ================= */
    ipcMain.handle('modpack:inspect', async (_, zipPath) => {
      const { ModpackService } = await import('./ModpackService.js')
      try {
        const info = await ModpackService.inspect(String(zipPath || ''))
        // entries 含二进制内容，剔除后再回传
        const { entries, ...rest } = info
        return { success: true, info: this._plain(rest) }
      } catch (err) {
        return { success: false, error: err?.message || '解析整合包失败' }
      }
    })

    ipcMain.handle('modpack:import', async (_, payload = {}) => {
      const { zipPath = '', includeOptional = false } = payload || {}
      // 没有显式指定目标时默认落到「当前选中的实例」。
      // 直接落到 .minecraft 根目录的话，开启版本隔离后游戏根本读不到这些模组。
      const instanceId = String(payload.instanceId || this.settings.selectedVersionId || '').trim()
      if (!zipPath) return { success: false, error: '请选择整合包文件' }
      const label = `导入整合包 ${path.basename(String(zipPath))}`
      let result = null
      const task = this.downloadManager.add(label, async (control) => {
        const { ModpackService } = await import('./ModpackService.js')
        result = await ModpackService.importZip(String(zipPath), {
          instanceId,
          includeOptional,
          onProgress: (p) => {
            if (control?.aborted) throw new Error('Download cancelled')
            this.downloadManager.updateProgress(task.id, p.percent ?? 0)
            this._reportInstall({
              id: task.id,
              title: label,
              stage: 'files',
              stageIndex: 1,
              percent: p.percent ?? 0,
              message: p.message || ''
            })
          }
        })
        this._clearTaskbarProgress()
        return { message: `已导入 ${result.installed.length} 个文件` }
      })
      await this.downloadManager.wait(task.id).catch(() => {})
      const finished = this.downloadManager.tasks.get(task.id)
      if (finished && finished.status === 'failed') {
        return { success: false, error: finished.error || '导入失败' }
      }
      if (finished && finished.status === 'cancelled') return { success: false, error: '已取消' }
      return { success: true, result: this._plain(result) }
    })

    /* ================= 启动器自动更新 ================= */
    ipcMain.handle('updater:check', async () => {
      const { UpdaterService } = await import('./UpdaterService.js')
      return this._plain(
        await UpdaterService.check({
          feedUrl: this.settings.updateFeedUrl || '',
          currentVersion: app.getVersion()
        })
      )
    })

    ipcMain.handle('updater:download', async (_, payload = {}) => {
      const { UpdaterService } = await import('./UpdaterService.js')
      const label = `下载启动器更新 ${payload.version || ''}`.trim()
      let file = null
      const task = this.downloadManager.add(label, async (control) => {
        const res = await UpdaterService.download({
          url: payload.url || '',
          sha1: payload.sha1 || null,
          size: payload.size || 0,
          version: payload.version || '',
          onProgress: (p) => {
            if (control?.aborted) throw new Error('Download cancelled')
            this.downloadManager.updateProgress(task.id, p.percent ?? 0, {
              received: p.done,
              total: p.total
            })
          }
        })
        if (!res.success) throw new Error(res.error || '下载失败')
        file = res.file
        return { message: '更新包下载完成' }
      })
      await this.downloadManager.wait(task.id).catch(() => {})
      const finished = this.downloadManager.tasks.get(task.id)
      if (finished && finished.status === 'failed') {
        return { success: false, error: finished.error || '下载失败' }
      }
      if (finished && finished.status === 'cancelled') return { success: false, error: '已取消' }
      return { success: true, file }
    })

    ipcMain.handle('updater:install', async (_, file) => {
      const { UpdaterService } = await import('./UpdaterService.js')
      return this._plain(await UpdaterService.install({ file: String(file || '') }))
    })

    ipcMain.handle('updater:cleanup', async () => {
      const { UpdaterService } = await import('./UpdaterService.js')
      return this._plain(await UpdaterService.cleanup())
    })

    ipcMain.handle('updater:open-folder', async () => {
      const { UpdaterService } = await import('./UpdaterService.js')
      await shell.openPath(UpdaterService.UpdateDir)
      return true
    })

    /* ================= 模组冲突检测 ================= */
    ipcMain.handle('mods:detect-conflicts', async (_, versionId) => {
      const { ModDependencyService } = await import('./ModDependencyService.js')
      return this._plain(await ModDependencyService.detectConflicts(String(versionId || '')))
    })

    /**
     * 读取实例的真实元信息（游戏版本 / 加载器），供 AI agent 精确匹配。
     * 优先解析版本 JSON；读不到时回退到实例元数据与已安装版本列表。
     */
    ipcMain.handle('versions:instance-meta', async (_, versionId) => {
      return this._plain(await this._versionMetaOf(String(versionId || '').trim()))
    })

    /* ================= 模组体检（健康检查 + 一键修复） ================= */
    /* ---------- 插件系统 ---------- */
    ipcMain.handle('plugins:list', async () => {
      const { PluginService } = await import('./PluginService.js')
      return this._plain(await PluginService.list())
    })

    // 市场下载产生的临时 .zns：安装完成后清理
    const marketTemp = new Set()

    ipcMain.handle('plugins:install', async (_, znsPath, grantedPermissions, sourceLabel) => {
      const { PluginService } = await import('./PluginService.js')
      const target = String(znsPath || '')
      const res = await PluginService.install(target, grantedPermissions, String(sourceLabel || ''))
      if (marketTemp.has(target)) {
        marketTemp.delete(target)
        try { (await import('fs/promises')).rm(target, { force: true }) } catch { /* 忽略 */ }
      }
      return this._plain(res)
    })

    ipcMain.handle('plugins:enable', async (_, id) => {
      const { PluginService } = await import('./PluginService.js')
      return this._plain(await PluginService.enable(String(id || '')))
    })

    ipcMain.handle('plugins:disable', async (_, id) => {
      const { PluginService } = await import('./PluginService.js')
      return this._plain(await PluginService.disable(String(id || '')))
    })

    ipcMain.handle('plugins:uninstall', async (_, id, removeData) => {
      const { PluginService } = await import('./PluginService.js')
      return this._plain(await PluginService.uninstall(String(id || ''), !!removeData))
    })

    ipcMain.handle('plugins:get-enabled', async () => {
      const { PluginService } = await import('./PluginService.js')
      return this._plain(await PluginService.getEnabledPlugins())
    })

    ipcMain.handle('plugins:open-folder', async () => {
      const { PluginService } = await import('./PluginService.js')
      return await PluginService.openFolder()
    })

    // 扫描 .zns（安装前预览权限与风险）
    const scanZnsFile = async (znsPath) => {
      const { readZip } = await import('./Zip.js')
      const { validateManifest, scanPluginCode } = await import('./PluginScanner.js')
      const fs = await import('fs/promises')
      try {
        const entries = await readZip(String(znsPath || ''))
        const byName = new Map(entries.map((e) => [e.name.replace(/\\/g, '/'), e]))
        const mEntry = byName.get('manifest.json')
        if (!mEntry) return { success: false, error: '缺少 manifest.json' }
        const manifest = JSON.parse(mEntry.data.toString('utf8'))
        const validation = validateManifest(manifest)
        if (!validation.ok) return { success: false, error: validation.errors.join('；') }
        const entryName = String(manifest.entry).replace(/\\/g, '/')
        const entryFile = byName.get(entryName)
        if (!entryFile) return { success: false, error: '入口文件不存在' }
        const scanResult = scanPluginCode(entryFile.data.toString('utf8'), manifest.permissions)
        const st = await fs.stat(String(znsPath)).catch(() => null)
        return { success: true, manifest, scanResult, size: st?.size || 0 }
      } catch (e) {
        return { success: false, error: e?.message || String(e) }
      }
    }
    ipcMain.handle('plugins:scan-zns', async (_, znsPath) => this._plain(await scanZnsFile(znsPath)))

    // 读取插件包：支持 http(s) 远程地址与内置 bundled:// 相对路径
    const fetchPluginPackage = async (downloadUrl, redirects = 0) => {
      if (downloadUrl.startsWith('bundled://')) {
        const { app } = await import('electron')
        const path = (await import('path')).default
        const fs = await import('fs/promises')
        const rel = downloadUrl.slice('bundled://'.length)
        const base = app.isPackaged ? path.join(app.getAppPath(), 'dist') : app.getAppPath()
        const candidates = [path.join(base, rel), path.join(app.getAppPath(), 'public', rel)]
        for (const c of candidates) {
          try { return await fs.readFile(c) } catch { /* 尝试下一个 */ }
        }
        throw new Error('内置插件包不存在：' + rel)
      }
      if (!/^https?:/i.test(downloadUrl)) throw new Error('不支持的下载地址')
      if (redirects > 5) throw new Error('重定向次数过多')
      const target = new URL(downloadUrl)
      const mod = target.protocol === 'http:' ? await import('http') : await import('https')
      return await new Promise((resolve, reject) => {
        const req = mod.get(target, { timeout: 30000 }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            res.resume()
            resolve(fetchPluginPackage(new URL(res.headers.location, target).toString(), redirects + 1))
            return
          }
          if (res.statusCode !== 200) {
            res.resume()
            reject(new Error('HTTP ' + res.statusCode))
            return
          }
          const chunks = []
          let size = 0
          res.on('data', (c) => {
            size += c.length
            if (size > 20 * 1024 * 1024) {
              req.destroy()
              reject(new Error('插件包超过 20MB 限制'))
              return
            }
            chunks.push(c)
          })
          res.on('end', () => resolve(Buffer.concat(chunks)))
          res.on('error', reject)
        })
        req.on('error', reject)
        req.on('timeout', () => { req.destroy(); reject(new Error('下载超时')) })
      })
    }

    // 市场索引：优先远程地址，留空则读内置 plugins-index.json
    ipcMain.handle('plugins:market-index', async () => {
      const { app } = await import('electron')
      const fs = await import('fs/promises')
      const path = (await import('path')).default
      const indexUrl = String(this.settings.pluginMarketIndexUrl || '').trim()
      let raw = ''
      let source = 'bundled'
      let warning = ''
      const readBundled = async () => {
        const base = app.isPackaged ? path.join(app.getAppPath(), 'dist') : app.getAppPath()
        const candidates = [
          path.join(base, 'plugins-index.json'),
          path.join(app.getAppPath(), 'public', 'plugins-index.json')
        ]
        for (const c of candidates) {
          try {
            const text = await fs.readFile(c, 'utf8')
            if (text) return text
          } catch { /* 尝试下一个 */ }
        }
        return ''
      }
      try {
        if (indexUrl) {
          if (!/^https?:/i.test(indexUrl)) {
            return { success: false, error: '市场索引地址必须以 http(s) 开头', plugins: [] }
          }
          try {
            raw = (await fetchPluginPackage(indexUrl)).toString('utf8')
            source = 'remote'
          } catch (e) {
            // 远程索引不可用时回退内置市场，保证市场始终可用
            raw = await readBundled()
            source = 'bundled-fallback'
            warning = '远程索引加载失败，已回退内置市场：' + (e?.message || String(e))
            if (!raw) throw e
          }
        } else {
          raw = await readBundled()
          if (!raw) return { success: false, error: '未配置市场索引地址，且内置索引缺失', plugins: [] }
        }
        const data = JSON.parse(raw)
        const list = Array.isArray(data) ? data : (data.plugins || [])
        const plugins = list.map((p) => {
          let downloadUrl = ''
          if (p.download) {
            if (/^https?:/i.test(p.download)) downloadUrl = p.download
            else if (source === 'remote' && indexUrl) {
              // 远程索引支持相对路径：按索引地址解析，便于整包托管到 GitHub Pages
              try { downloadUrl = new URL(String(p.download), indexUrl).toString() } catch { downloadUrl = '' }
            } else {
              downloadUrl = 'bundled://' + String(p.download).replace(/^\/+/, '')
            }
          }
          return { ...p, downloadUrl }
        })
        return this._plain({ success: true, source, warning, updatedAt: data.updatedAt || '', plugins })
      } catch (e) {
        return { success: false, error: '市场索引加载失败：' + (e?.message || String(e)), plugins: [] }
      }
    })

    // 下载市场插件到临时目录并扫描，等用户确认后再走安装流程
    ipcMain.handle('plugins:market-fetch', async (_, downloadUrl, expectedSha256) => {
      const fs = await import('fs/promises')
      const os = await import('os')
      const path = (await import('path')).default
      const crypto = await import('crypto')
      try {
        const buf = await fetchPluginPackage(String(downloadUrl || ''))
        if (expectedSha256) {
          const actual = crypto.createHash('sha256').update(buf).digest('hex')
          if (actual !== String(expectedSha256).toLowerCase()) {
            return { success: false, error: '插件包校验失败（SHA256 不匹配）' }
          }
        }
        const tmp = path.join(os.tmpdir(), 'zenithpc-plugin-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex') + '.zns')
        await fs.writeFile(tmp, buf)
        marketTemp.add(tmp)
        const scan = await scanZnsFile(tmp)
        if (!scan.success) {
          marketTemp.delete(tmp)
          try { await fs.rm(tmp, { force: true }) } catch { /* 忽略 */ }
          return this._plain(scan)
        }
        return this._plain({ ...scan, tempPath: tmp, size: buf.length })
      } catch (e) {
        return { success: false, error: '下载插件失败：' + (e?.message || String(e)) }
      }
    })

    // 插件文件系统访问（白名单目录）
    const PLUGIN_ALLOWED_DIRS = ['screenshots', 'saves', 'logs', 'config', 'resourcepacks', 'shaderpacks', 'mods']
    const resolvePluginFsPath = (dir, relPath) => {
      const d = String(dir || '').trim()
      const p = String(relPath || '').trim()
      let baseDir
      if (d.startsWith('plugins-data/')) {
        const id = d.slice('plugins-data/'.length)
        if (!/^[a-z0-9._-]{3,64}$/.test(id)) throw new Error('非法插件 id')
        baseDir = path.join(GamePaths.LauncherRoot, 'plugins-data', id)
      } else if (PLUGIN_ALLOWED_DIRS.includes(d)) {
        const selected = this.settings.selectedVersionId || ''
        baseDir = path.join(GamePaths.GameDirFor(selected), d)
      } else {
        throw new Error('不允许的目录：' + d)
      }
      const target = path.resolve(baseDir, p)
      const rel = path.relative(baseDir, target)
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error('路径越界')
      }
      return target
    }

    ipcMain.handle('plugins:fs-read', async (_, dir, relPath) => {
      try {
        const target = resolvePluginFsPath(dir, relPath)
        const fs = await import('fs/promises')
        const buf = await fs.readFile(target)
        // 若为文本（< 1MB 且看起来像 utf8），直接返回字符串
        if (buf.length < 1024 * 1024) {
          return buf.toString('utf8')
        }
        return buf.toString('base64')
      } catch (e) {
        return ''
      }
    })

    ipcMain.handle('plugins:fs-write', async (_, dir, relPath, content) => {
      try {
        const target = resolvePluginFsPath(dir, relPath)
        const fs = await import('fs/promises')
        const path = await import('path')
        await fs.mkdir(path.dirname(target), { recursive: true })
        await fs.writeFile(target, String(content || ''), 'utf8')
        return true
      } catch {
        return false
      }
    })

    ipcMain.handle('plugins:fs-list', async (_, dir, relPath) => {
      try {
        const target = resolvePluginFsPath(dir, relPath)
        const fs = await import('fs/promises')
        const path = await import('path')
        const entries = await fs.readdir(target, { withFileTypes: true })
        const out = []
        for (const e of entries) {
          const full = path.join(target, e.name)
          const st = await fs.stat(full).catch(() => null)
          out.push({
            name: e.name,
            isDir: e.isDirectory(),
            size: st?.size || 0,
            mtime: st?.mtimeMs || 0
          })
        }
        return out
      } catch {
        return []
      }
    })

    ipcMain.handle('plugins:fs-remove', async (_, dir, relPath) => {
      try {
        const target = resolvePluginFsPath(dir, relPath)
        const fs = await import('fs/promises')
        await fs.rm(target, { recursive: true, force: true })
        return true
      } catch {
        return false
      }
    })

    ipcMain.handle('plugins:pick-zns', async () => {
      const { dialog } = await import('electron')
      const win = this._window()
      const r = await dialog.showOpenDialog(win || undefined, {
        title: '选择插件文件',
        properties: ['openFile'],
        filters: [{ name: 'ZenithPC 插件', extensions: ['zns', 'zip'] }]
      })
      if (r.canceled || !r.filePaths[0]) return null
      return r.filePaths[0]
    })

    /* ---------- AI 整合包生成器 ---------- */
    ipcMain.handle('modpack:ai-generate', async (_, description, gameVersion, loader) => {
      const { ModpackGenerator } = await import('./ModpackGenerator.js')
      return this._plain(await ModpackGenerator.generate(
        String(description || ''),
        String(gameVersion || ''),
        String(loader || 'fabric')
      ))
    })

    ipcMain.handle('modpack:ai-install', async (_, payload = {}) => {
      const mods = Array.isArray(payload.mods) ? payload.mods : []
      const gameVersion = String(payload.gameVersion || '')
      const loader = String(payload.loader || 'fabric')
      const target = String(payload.instanceId || this.settings.selectedVersionId || '')
      if (!mods.length) return { success: false, error: '没有要安装的模组' }

      const task = this.downloadManager.add(`安装 AI 整合包（${mods.length} 个模组）`)
      const installed = []
      const failed = []
      try {
        const { ModDependencyService } = await import('./ModDependencyService.js')
        const svc = new ModDependencyService()
        // 去重：一次 AI 整合包里可能有重复的依赖项目
        const seenPids = new Set()
        for (let i = 0; i < mods.length; i++) {
          const m = mods[i]
          if (!m.projectId || seenPids.has(m.projectId)) continue
          seenPids.add(m.projectId)
          const pct = Math.round((i / mods.length) * 100)
          this.downloadManager.updateProgress(task.id, pct)
          this._reportInstall({
            id: task.id,
            title: 'AI 整合包',
            stage: 'files',
            stageIndex: 1,
            percent: pct,
            message: `[${i + 1}/${mods.length}] 正在安装 ${m.title}…`
          })
          try {
            const res = await svc.installWithDependencies({
              projectId: m.projectId,
              gameVersion,
              loader,
              targetVersionId: target,
              includeOptional: false,
              onProgress: () => {}
            })
            installed.push(...(res?.installed || []))
          } catch (e) {
            failed.push({ mod: m.title, error: e?.message || String(e) })
          }
        }
        this.downloadManager.complete(task.id, true, '整合包安装完成')
        this._reportInstall({
          id: task.id,
          title: 'AI 整合包',
          stage: 'done',
          stageIndex: 1,
          percent: 100,
          message: `安装完成：成功 ${installed.length} 个，失败 ${failed.length} 个`,
          done: true
        })
        return { success: true, installed: installed.length, failed }
      } catch (e) {
        this.downloadManager.complete(task.id, false, e?.message || '安装失败')
        return { success: false, error: e?.message || '安装失败' }
      }
    })

    /* ---------- 存档时光机 ---------- */
    ipcMain.handle('timemachine:list-worlds', async (_, instanceId) => {
      const { SaveTimeMachine } = await import('./SaveTimeMachine.js')
      return this._plain(await SaveTimeMachine.listWorlds(String(instanceId || '')))
    })

    ipcMain.handle('timemachine:list-snapshots', async (_, instanceId, worldName) => {
      const { SaveTimeMachine } = await import('./SaveTimeMachine.js')
      return this._plain(await SaveTimeMachine.listSnapshots(String(instanceId || ''), String(worldName || '')))
    })

    ipcMain.handle('timemachine:snapshot', async (_, instanceId, worldName) => {
      const { SaveTimeMachine } = await import('./SaveTimeMachine.js')
      return this._plain(await SaveTimeMachine.snapshot(String(instanceId || ''), String(worldName || ''), 'manual'))
    })

    ipcMain.handle('timemachine:restore', async (_, snapshotId) => {
      const { SaveTimeMachine } = await import('./SaveTimeMachine.js')
      return this._plain(await SaveTimeMachine.restore(String(snapshotId || '')))
    })

    ipcMain.handle('timemachine:remove', async (_, snapshotId) => {
      const { SaveTimeMachine } = await import('./SaveTimeMachine.js')
      return this._plain(await SaveTimeMachine.remove(String(snapshotId || '')))
    })

    ipcMain.handle('timemachine:open-folder', async () => {
      const { SaveTimeMachine } = await import('./SaveTimeMachine.js')
      try {
        const { shell } = await import('electron')
        await SaveTimeMachine.ensureDir(SaveTimeMachine.Root)
        shell.openPath(SaveTimeMachine.Root)
        return true
      } catch {
        return false
      }
    })

    /* ---------- 模组更新健康度 ---------- */
    ipcMain.handle('mods:check-updates', async (_, versionId, gameVersion, loader) => {
      const { ModUpdateService } = await import('./ModUpdateService.js')
      return this._plain(await ModUpdateService.scan(String(versionId || ''), String(gameVersion || ''), String(loader || '')))
    })

    ipcMain.handle('mods:apply-updates', async (_, versionId, updates) => {
      const { ModUpdateService } = await import('./ModUpdateService.js')
      const task = this.downloadManager.add('更新模组')
      const report = (msg) => {
        this._reportInstall({
          id: task.id,
          title: '更新模组',
          stage: 'files',
          stageIndex: 1,
          percent: null,
          message: msg?.message || ''
        })
      }
      try {
        const res = await ModUpdateService.apply(String(versionId || ''), Array.isArray(updates) ? updates : [], report)
        this.downloadManager.complete(task.id, true, '更新完成')
        // 注意：ModUpdateService.apply 返回 { success: [], failed: [] }，
        // 直接 `{ success: true, ...res }` 会被 res.success 数组覆盖掉，
        // 接口契约就变成 success 时而是布尔、时而是数组。这里拆成独立字段。
        const updated = Array.isArray(res?.success) ? res.success : []
        const failed = Array.isArray(res?.failed) ? res.failed : []
        return { success: failed.length === 0, updated, failed }
      } catch (e) {
        this.downloadManager.complete(task.id, false, e?.message || '更新失败')
        return { success: false, updated: [], failed: [], error: e?.message || '更新失败' }
      }
    })

    ipcMain.handle('mods:health-scan', async (_, versionId) => {
      const { ModHealthService } = await import('./ModHealthService.js')
      return this._plain(await ModHealthService.scan(String(versionId || '')))
    })

    ipcMain.handle('mods:health-repair', async (_, versionId, actions = {}) => {
      const { ModHealthService } = await import('./ModHealthService.js')
      return this._plain(await ModHealthService.repair(String(versionId || ''), actions))
    })

    /** 补装缺失前置：用 Modrinth 按 modId 反查并安装 */
    ipcMain.handle('mods:install-missing', async (_, versionId, modIds = []) => {
      const { ModDependencyService } = await import('./ModDependencyService.js')
      const svc = new ModDependencyService()
      const target = String(versionId || '')
      const installed = []
      const failed = []

      // 不传 gameVersion / loader 时，Modrinth 会按"最新版本"挑文件，
      // 装进 1.20.1 实例里的就是 1.21 甚至 1.22 的模组，直接不兼容。
      // 这里从版本 JSON 里解析出来带上。
      let gameVersion = ''
      let loader = ''
      try {
        const meta = await this._versionMetaOf(target)
        gameVersion = meta.gameVersion || ''
        loader = meta.loader && meta.loader !== 'vanilla' ? meta.loader : ''
      } catch { /* 解析失败就按服务端默认走 */ }

      for (const modId of (Array.isArray(modIds) ? modIds : [])) {
        try {
          const projectId = await ModDependencyService.findProjectBySlug(modId)
          if (!projectId) { failed.push({ modId, error: '未找到对应项目' }); continue }
          const res = await svc.installWithDependencies({
            projectId,
            gameVersion,
            loader,
            targetVersionId: target,
            includeOptional: false
          })
          installed.push({ modId, files: res.installed.length })
        } catch (e) {
          failed.push({ modId, error: e?.message || String(e) })
        }
      }
      return this._plain({ installed, failed })
    })

    /* ================= Themes（yml 主题） ================= */
    ipcMain.handle('themes:list', async () => {
      const { ThemeService } = await import('./ThemeService.js')
      return ThemeService.list()
    })

    /** 在文件管理器中打开主题目录，便于用户自制主题 */
    ipcMain.handle('themes:open-folder', async () => {
      const { ThemeService } = await import('./ThemeService.js')
      ThemeService.ensureBuiltinThemes()
      const err = await shell.openPath(ThemeService.ThemesDir)
      return !err
    })

    /* ================= 必应壁纸 ================= */
    /**
     * 拉取必应每日一图（默认随机取近 8 天中的一张），
     * 下载到启动器数据目录后返回本地路径，保证离线可用。
     */
    ipcMain.handle('wallpaper:bing', async (_, opts = {}) => {
      const fs = await import('fs/promises')
      const pathMod = await import('path')
      const { net } = await import('electron')

      const mkt = opts.mkt || 'zh-CN'
      const days = Math.max(1, Math.min(8, Number(opts.count) || 8))
      const random = opts.random !== false

      const api = `https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=${days}&mkt=${mkt}`
      const res = await net.fetch(api, { headers: { 'User-Agent': 'ZenithPC-Launcher' } })
      if (!res.ok) throw new Error(`必应接口返回 ${res.status}`)
      const data = await res.json()
      const list = Array.isArray(data?.images) ? data.images : []
      if (!list.length) throw new Error('必应接口未返回图片')

      const pick = random ? list[Math.floor(Math.random() * list.length)] : list[0]
      // Bing 的 url 字段已带 1920x1080 尺寸参数，优先使用；否则拼 urlbase
      const rel = pick.url || `${pick.urlbase}_1920x1080.jpg`
      if (!rel) throw new Error('必应图片地址为空')
      const imgUrl = rel.startsWith('http') ? rel : `https://www.bing.com${rel}`

      const imgRes = await net.fetch(imgUrl, { headers: { 'User-Agent': 'ZenithPC-Launcher' } })
      if (!imgRes.ok) throw new Error(`图片下载失败 ${imgRes.status}`)
      const buf = Buffer.from(await imgRes.arrayBuffer())

      const dir = pathMod.join(GamePaths.LauncherRoot, 'backgrounds')
      await fs.mkdir(dir, { recursive: true })
      const name = `bing-${pick.startdate || 'local'}-${Date.now()}.jpg`
      const file = pathMod.join(dir, name)
      await fs.writeFile(file, buf)

      return {
        path: file,
        title: pick.title || '',
        copyright: pick.copyright || '',
        date: pick.startdate || '',
        url: imgUrl
      }
    })

    /* ================= Mirror ================= */
    ipcMain.handle('mirror:set', async (_, useMirror) => {
      const { MirrorService } = await import('./MirrorService.js')
      MirrorService.useMirror = useMirror
      this.settings.useMirror = useMirror
      await this.settings.save()
      // 开关变化后重新探测（不阻塞返回）
      MirrorService.probe(true).catch(() => {})
      return useMirror
    })

    ipcMain.handle('mirror:get', async () => {
      const { MirrorService } = await import('./MirrorService.js')
      return MirrorService.useMirror
    })

    /* ================= 网络代理（"梯子"） ================= */
    ipcMain.handle('proxy:get', async () => {
      const { NetworkProxy } = await import('./NetworkProxy.js')
      const system = process.platform === 'win32' ? await NetworkProxy.detectSystemProxy() : ''
      return {
        enabled: this.settings.proxyEnabled === true,
        url: this.settings.proxyUrl || '',
        autoDetect: this.settings.proxyAutoDetect !== false,
        systemProxy: system,
        active: NetworkProxy._applied && NetworkProxy._applied !== '__direct__' ? NetworkProxy._applied : ''
      }
    })

    ipcMain.handle('proxy:set', async (_, payload = {}) => {
      const { NetworkProxy } = await import('./NetworkProxy.js')
      this.settings.proxyEnabled = payload.enabled === true
      this.settings.proxyUrl = String(payload.url || '')
      this.settings.proxyAutoDetect = payload.autoDetect !== false
      await this.settings.save()
      return this._plain(await NetworkProxy.apply({
        enabled: this.settings.proxyEnabled,
        url: this.settings.proxyUrl,
        autoDetect: this.settings.proxyAutoDetect
      }))
    })

    /** 测试代理连通性：传 url 则临时用该地址测，否则用当前生效配置 */
    ipcMain.handle('proxy:test', async (_, url = '') => {
      const { NetworkProxy } = await import('./NetworkProxy.js')
      const testUrl = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
      const provided = String(url || '').trim()
      if (!provided) {
        // 未提供地址：直接测当前已生效的配置
        return this._plain(await NetworkProxy.check(testUrl))
      }
      // 提供地址：临时切换 dispatcher 测试，测完恢复原配置
      try {
        const undici = await import('undici')
        undici.setGlobalDispatcher(new undici.ProxyAgent(provided))
        const result = await NetworkProxy.check(testUrl)
        // 恢复
        await NetworkProxy.apply({ enabled: this.settings.proxyEnabled, url: this.settings.proxyUrl, autoDetect: this.settings.proxyAutoDetect })
        return this._plain(result)
      } catch (e) {
        try {
          await NetworkProxy.apply({ enabled: this.settings.proxyEnabled, url: this.settings.proxyUrl, autoDetect: this.settings.proxyAutoDetect })
        } catch { /* 忽略 */ }
        return { ok: false, ms: 0, error: e?.message || String(e) }
      }
    })

    /* ================= Java ================= */
    ipcMain.handle('java:detect', async () => {
      const { JavaService } = await import('./JavaService.js')
      return await JavaService.detectAll()
    })

    /** 每个 Java 主版本挑一个最合适的（设置页 / 实例页的「自动选择」依据） */
    ipcMain.handle('java:suitable', async () => {
      const { JavaService } = await import('./JavaService.js')
      return await JavaService.detectSuitableMap()
    })

    /**
     * 校验用户手动选的 Java 可执行文件：
     * 只接受文件名是 java.exe / javaw.exe 的路径，返回解析到的主版本。
     */
    ipcMain.handle('java:validate', async (_, filePath) => {
      const { JavaService, parseMajorVersion } = await import('./JavaService.js')
      const p = String(filePath || '').trim()
      if (!p || !JavaService.isJavaExeName(path.basename(p))) {
        return { success: false, error: '只能选择 java.exe 或 javaw.exe' }
      }
      try {
        const version = await JavaService.getJavaVersion(p)
        return { success: true, javaPath: p, version, major: parseMajorVersion(version) }
      } catch (e) {
        return { success: false, error: e?.message || '无法运行该 Java' }
      }
    })

    ipcMain.handle('java:find-suitable', async (_, requiredVersion) => {
      const { JavaService } = await import('./JavaService.js')
      return await JavaService.findSuitableJava(requiredVersion)
    })

    /** 手动安装指定版本的 Java：强制下载用户所选版本（不复用系统高版本） */
    ipcMain.handle('java:ensure', async (_, majorVersion, force = true) => {
      const { JavaService } = await import('./JavaService.js')
      try {
        const javaPath = await JavaService.ensureJava(
          Number(majorVersion) || 17,
          (msg) => this._report(msg),
          force !== false
        )
        this._report({ stageIndex: 1, stage: 'files', percent: 100, message: 'Java 已就绪' })
        return { success: true, javaPath }
      } catch (err) {
        return { success: false, error: err?.message || 'Java 安装失败' }
      }
    })

    /* ================= Auth: Microsoft ================= */
    ipcMain.handle('auth:microsoft-login', async (event, clientId) => {
      const { MicrosoftAuthService } = await import('./MicrosoftAuthService.js')
      const authService = new MicrosoftAuthService()
      // 保存 AbortController，供前端「取消登录」使用
      const ac = new AbortController()
      MainIPC._msLoginAbort = ac
      const sender = event?.sender

      // 设备码回调：推给渲染层展示（用户需在浏览器输入）
      const onDeviceCode = (info) => {
        try {
          if (sender && !sender.isDestroyed()) {
            sender.send('auth:microsoft-device-code', info)
          }
        } catch { /* 忽略 */ }
      }

      let account
      try {
        account = await authService.loginWithDeviceCode(
          onDeviceCode,
          (msg) => this._report({ stageIndex: 0, stage: 'login', percent: 30, message: String(msg) }),
          ac,
          String(clientId || '').trim() || this.settings.microsoftClientId
        )
      } finally {
        if (MainIPC._msLoginAbort === ac) MainIPC._msLoginAbort = null
      }
      this.settings.microsoftAccount = account
      this.settings.accountSource = 'microsoft'
      this.settings.accountName = account.name || ''
      this.settings.accountUuid = account.uuid || ''
      this.settings.accountToken = account.accessToken || ''
      this.settings.accountUserType = 'mojang'
      this.settings.playerName = account.name || ''
      this.settings.accountSkinUrl = account.skinUrl || ''
      this.settings.accountAvatarUrl = account.avatarUrl || ''
      await this.settings.save()
      return { account }
    })

    /** 取消正在进行的微软登录 */
    ipcMain.handle('auth:microsoft-cancel', async () => {
      const ac = MainIPC._msLoginAbort
      if (ac) {
        try { ac.abort() } catch { /* 忽略 */ }
        MainIPC._msLoginAbort = null
        return true
      }
      return false
    })

    /**
     * 用 refresh_token 换取新的 Minecraft 令牌。
     * 不传 provider 时按当前账户来源判断。
     * @returns {Promise<{account: object|null}>}
     */
    ipcMain.handle('auth:refresh-token', async (_, provider) => {
      const which = String(provider || this.settings.accountSource || '').trim()
      if (which !== 'microsoft') throw new Error('只有微软账户支持令牌续期')

      const current = this.settings.microsoftAccount
      if (!current?.refreshToken) throw new Error('该账户缺少 refresh token，需要重新登录')

      const { MicrosoftAuthService } = await import('./MicrosoftAuthService.js')
      const account = await new MicrosoftAuthService().refreshAccount(
        current,
        String(this.settings.microsoftClientId || '').trim()
      )

      this.settings.microsoftAccount = account
      // 只在「当前账户就是这个微软账户」时同步在线身份，避免把别的账户覆盖掉
      const isCurrent =
        this.settings.accountSource === 'microsoft' &&
        (!this.settings.accountUuid || this.settings.accountUuid === current.uuid)
      if (isCurrent) {
        this.settings.accountName = account.name || this.settings.accountName
        this.settings.accountUuid = account.uuid || this.settings.accountUuid
        this.settings.accountToken = account.accessToken || ''
        this.settings.accountUserType = 'mojang'
        this.settings.playerName = account.name || this.settings.playerName
        if (account.skinUrl) this.settings.accountSkinUrl = account.skinUrl
        if (account.avatarUrl) this.settings.accountAvatarUrl = account.avatarUrl
      }
      // 账户列表里的同一条记录同步新令牌
      const list = Array.isArray(this.settings.accounts) ? this.settings.accounts.slice() : []
      let changed = false
      for (let i = 0; i < list.length; i++) {
        const a = list[i]
        if (a?.source !== 'microsoft') continue
        if ((a.uuid || a.name) !== (current.uuid || current.name)) continue
        list[i] = { ...a, name: account.name || a.name, uuid: account.uuid || a.uuid, token: account.accessToken || a.token, skinUrl: account.skinUrl || a.skinUrl }
        changed = true
      }
      if (changed) this.settings.accounts = list

      await this.settings.save()
      return { account }
    })

    /**
     * 删除账户：同时清掉「当前身份」字段。
     * 只删账户对象会留下 accountSource/accountName/accountUuid/accountToken，
     * 结果界面上删掉的账户还显示着，启动时也还在用旧令牌。
     */
    ipcMain.handle('auth:remove-account', async (_, provider) => {
      const which = String(provider || '').trim()
      let removedName = ''
      if (which === 'microsoft') {
        removedName = this.settings.microsoftAccount?.name || ''
        this.settings.microsoftAccount = null
      } else if (which === 'littleskin' || which === 'custom') {
        removedName = this.settings.littleSkinAccount?.name || ''
        this.settings.littleSkinAccount = null
      }

      // 删的就是当前在用账户 -> 回落到离线身份
      if (which && this.settings.accountSource === which) {
        if (!removedName || this.settings.accountName === removedName || !this.settings.accountName) {
          this.settings.clearAccount()
          this.settings.playerName = this.settings.offlineName || this.settings.playerName || 'Player'
        }
      }
      await this.settings.save()
      return true
    })

    /* ================= Auth: LittleSkin (Yggdrasil) ================= */
    ipcMain.handle('auth:littleskin-login', async (_, credentials = {}) => {
      const root = normalizeYggdrasilRoot(credentials.serverUrl)
      const endpoint = `${root}/authserver/authenticate`

      const payload = {
        agent: { name: 'Minecraft', version: 1 },
        username: credentials.username,
        password: credentials.password,
        clientToken: credentials.clientToken || undefined,
        requestUser: true
      }

      let res
      try {
        res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'ZenithPC/1.0'
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(20000)
        })
      } catch (err) {
        throw new Error(`无法连接认证服务器：${err?.message || err}`)
      }

      const text = await res.text()
      let result = null
      try {
        result = JSON.parse(text)
      } catch {
        /* 非 JSON 响应 */
      }

      if (!res.ok || !result) {
        const reason =
          result?.errorMessage ||
          result?.error ||
          (res.status === 401 ? '用户名或密码错误' : `认证失败（HTTP ${res.status}）`)
        throw new Error(reason)
      }

      let profile = result.selectedProfile
      // 没有默认角色时，尝试拉取角色列表
      if (!profile && result.accessToken) {
        try {
          const listRes = await fetch(`${root}/api/profiles/minecraft`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              Authorization: `Bearer ${result.accessToken}`
            },
            body: JSON.stringify([]),
            signal: AbortSignal.timeout(15000)
          })
          if (listRes.ok) {
            const profiles = await listRes.json()
            if (Array.isArray(profiles) && profiles.length) profile = profiles[0]
          }
        } catch {
          /* 忽略 */
        }
      }

      const account = {
        name: profile?.name || credentials.username,
        id: profile?.id,
        accessToken: result.accessToken,
        clientToken: result.clientToken,
        userId: result.user?.id,
        source: 'littleskin',
        serverUrl: root
      }

      this.settings.littleSkinAccount = account
      this.settings.accountName = account.name
      this.settings.accountUuid = account.id || ''
      this.settings.accountToken = account.accessToken || ''
      this.settings.accountClientToken = account.clientToken || ''
      this.settings.accountUserType = 'mojang'
      this.settings.accountSource = 'littleskin'
      this.settings.accountApiRoot = root
      this.settings.yggdrasilApiRoot = root
      this.settings.playerName = account.name
      await this.settings.save()

      return { account }
    })

    /* ================= 皮肤库 ================= */
    ipcMain.handle('skins:list', async (_, opts) => {
      const { SkinService } = await import('./SkinService.js')
      return await SkinService.listSkins(opts || {})
    })

    ipcMain.handle('skins:texture', async (_, tid) => {
      const { SkinService } = await import('./SkinService.js')
      return await SkinService.getTextureMeta(tid)
    })

    ipcMain.handle('skins:download', async (_, tid, opts) => {
      const { SkinService } = await import('./SkinService.js')
      return await SkinService.downloadSkin(tid, opts || {})
    })

    ipcMain.handle('skins:random', async (_, model) => {
      const { SkinService } = await import('./SkinService.js')
      return await SkinService.randomOfflineSkin(model || 'classic')
    })

    ipcMain.handle('skins:import', async (_, filePath, model) => {
      const { SkinService } = await import('./SkinService.js')
      return await SkinService.importSkin(filePath, model || 'classic')
    })

    ipcMain.handle('skins:local', async () => {
      const { SkinService } = await import('./SkinService.js')
      return await SkinService.listLocalSkins()
    })

    ipcMain.handle('skins:remove', async (_, filePath) => {
      const { SkinService } = await import('./SkinService.js')
      return await SkinService.removeLocalSkin(filePath)
    })

    /* ================= 头像 ================= */
    /** 刷新账户头像 / 皮肤：登录后自动拉取账户真实皮肤并落地到本地 */
    ipcMain.handle('avatar:refresh', async (_, payload = {}) => {
      const { AvatarService } = await import('./AvatarService.js')
      const source = payload.source || this.settings.accountSource || 'offline'

      // 微软账户优先用微软令牌走完整链路；没有就退回 MC 令牌直接查档案
      const msAccount = this.settings.microsoftAccount
      const microsoftToken =
        source === 'microsoft'
          ? (payload.msAccessToken ||
             (msAccount && (!payload.uuid || msAccount.uuid === payload.uuid) ? msAccount.msAccessToken : '') ||
             '')
          : ''
      const accessToken =
        payload.accessToken ||
        (source === 'microsoft' && msAccount && (!payload.uuid || msAccount.uuid === payload.uuid)
          ? msAccount.accessToken
          : '') ||
        this.settings.accountToken ||
        ''

      const info = await AvatarService.refresh({
        source,
        uuid: payload.uuid || this.settings.accountUuid || '',
        name: payload.name || this.settings.accountName || this.settings.playerName || '',
        accessToken,
        msAccessToken: microsoftToken,
        apiRoot: payload.apiRoot || this.settings.accountApiRoot || this.settings.yggdrasilApiRoot || '',
        offlineSkinPath: this.settings.offlineSkinPath || ''
      })

      // 只把结果写回"当前账户"。
      // 之前不管刷的是谁，全都写进 accountUuid/accountName，
      // 于是对非当前账户点「刷新头像」会把当前身份改成那个账户。
      const targetUuid = String(payload.uuid || '').trim()
      const isCurrent =
        !targetUuid ||
        !this.settings.accountUuid ||
        this.settings.accountUuid === targetUuid
      if (isCurrent) {
        if (info.skinPath) this.settings.accountSkinUrl = info.skinPath
        else if (info.skinUrl) this.settings.accountSkinUrl = info.skinUrl
        if (info.uuid) this.settings.accountUuid = info.uuid
        if (info.name) {
          this.settings.accountName = info.name
          this.settings.playerName = info.name
        }
        if (info.skinPath) this.settings.accountAvatarLocal = info.skinPath
        await this.settings.save()
      }

      return info
    })

    /** 保存头像文件：把渲染进程生成的头像 PNG(dataURL) 另存为文件 */
    ipcMain.handle('avatar:save', async (_, dataUrl, defaultName = 'avatar') => {
      const { dialog } = await import('electron')
      const value = String(dataUrl || '')
      const matched = value.match(/^data:image\/\w+;base64,(.+)$/)
      if (!matched) throw new Error('无效的头像数据')
      const buffer = Buffer.from(matched[1], 'base64')

      const safeName = String(defaultName || 'avatar').replace(/[\\/:*?"<>|]+/g, '_') || 'avatar'
      const result = await dialog.showSaveDialog(this._window() || undefined, {
        title: '保存头像文件',
        defaultPath: `${safeName}-avatar.png`,
        filters: [{ name: 'PNG 图片', extensions: ['png'] }]
      })
      if (result.canceled || !result.filePath) return { saved: false, path: '' }

      const fs = await import('fs/promises')
      await fs.writeFile(result.filePath, buffer)
      return { saved: true, path: result.filePath }
    })

    /* ================= AI 报错解读 ================= */
    ipcMain.handle('ai:analyze', async (_, payload = {}) => {
      const { AiService } = await import('./AiService.js')
      return await AiService.analyzeError({
        ...payload,
        settings: {
          aiApiUrl: this.settings.aiApiUrl,
          aiApiKey: this.settings.aiApiKey,
          aiModel: this.settings.aiModel
        },
        useAi: payload.useAi !== false && this.settings.aiErrorAnalysis !== false
      })
    })

    /* ================= Launch Game ================= */
    ipcMain.handle('launch:game', async (_, versionId, options = {}) => {
      const { LaunchService } = await import('./LaunchService.js')
      const DownloadService = (await import('./DownloadService.js')).default
      // 多游戏目录：先把「该版本实际所在的目录」设为当前目录，
      // 这样 launch / mods / saves 等所有路径都会落在正确的那一份 .minecraft 里。
      const root = GamePaths.rootForVersion(versionId)
      GamePaths.setActiveRoot(options.rootId || root.id || '')
      const launchService = new LaunchService(new DownloadService(null, GamePaths.DownloadThreads), this.versionService)
      // 记录当前启动会话，供“结束运行”按钮强制结束游戏进程
      this.activeLaunchService = launchService

      const report = (msg) => this._report(msg)

      try {
        // ---------- Java 前置检查 / 自动安装 ----------
        let javaPath = options.javaPath || this.settings.javaPath || null
        const { JavaService, requiredJavaFor } = await import('./JavaService.js')
        const { VersionInstaller } = await import('./VersionInstaller.js')

        let requiredJava = 17
        try {
          const installer = new VersionInstaller()
          const vjson = await installer.resolveVersionJson(versionId)
          // 老版本 JSON 无 javaVersion 字段，需按版本号推断（1.0~1.16.5 → Java 8）
          requiredJava = requiredJavaFor(vjson, versionId)
        } catch {
          /* 使用默认值 */
        }

        // 已配置的 javaPath 也要校验主版本：老版本必须 Java 8，
        // 用高版本会崩（launchwrapper 不兼容）。
        let existing = null
        if (javaPath) {
          try {
            const ver = await JavaService.getJavaVersion(javaPath)
            const { parseMajorVersion } = await import('./JavaService.js')
            if (parseMajorVersion(ver) === requiredJava) existing = { javaPath }
          } catch {
            /* 不可用则重新查找 */
          }
        }
        if (!existing) existing = await JavaService.findSuitableJava(String(requiredJava))
        if (!existing && this.settings.autoInstallJava !== false) {
          report({
            stage: 'files',
            stageIndex: 1,
            percent: 3,
            message: `未检测到 Java ${requiredJava}，正在自动安装…`
          })
          javaPath = await JavaService.ensureJava(requiredJava, report)
          this.settings.javaPath = javaPath
          await this.settings.save()
        } else if (existing) {
          javaPath = existing.javaPath
        }

        // ---------- 自定义皮肤注入（离线 / LittleSkin 皮肤在游戏内显示） ----------
        // 通过本地 Yggdrasil 服务器 + authlib-injector，让启动器里选中的皮肤在游戏内生效
        let authlib = null
        try {
          const { existsSync } = await import('fs')
          const { YggdrasilSkinServer } = await import('./YggdrasilSkinServer.js')
          const { AuthlibInjectorService } = await import('./AuthlibInjectorService.js')

          const source = this.settings.accountSource || 'offline'
          const isThirdParty = source === 'littleskin'
          const statusCb = (m) => report({ stage: 'login', stageIndex: 0, percent: 9, message: m })

          // 查找本地皮肤文件（离线皮肤 / 皮肤库已下载的皮肤）
          let skinPath = ''
          for (const candidate of [this.settings.offlineSkinPath, this.settings.accountSkinUrl]) {
            if (candidate && existsSync(candidate)) {
              skinPath = candidate
              break
            }
          }

          const effectiveName = options.playerName || this.settings.playerName || 'Player'

          if (skinPath) {
            report({ stage: 'login', stageIndex: 0, percent: 9, message: '准备自定义皮肤…' })

            // 关闭上一次仍在运行的皮肤服务器
            if (this.skinServer) {
              try {
                await this.skinServer.stop()
              } catch {
                /* 忽略 */
              }
              this.skinServer = null
            }

            const server = new YggdrasilSkinServer({
              name: effectiveName,
              uuid: options.uuid || this.settings.accountUuid || '',
              skinPath,
              model: this.settings.offlineSkinModel || 'classic',
              upstream:
                source !== 'offline'
                  ? this.settings.accountApiRoot || this.settings.yggdrasilApiRoot || ''
                  : ''
            })
            const apiRoot = await server.start()
            this.skinServer = server

            const javaAgentArg = await AuthlibInjectorService.buildJavaAgentArgAsync(
              new DownloadService(),
              apiRoot,
              statusCb
            )
            authlib = { javaAgentArg, prefetched: server.buildPrefetched() }
          } else if (isThirdParty) {
            // 第三方（LittleSkin）账户：即使没有本地皮肤文件，也必须注入 authlib-injector，
            // 让游戏把 Yggdrasil 请求指向 LittleSkin。否则游戏会用 Mojang 官方接口校验
            // 第三方令牌，导致 LittleSkin 登录在游戏内完全不生效（退化为离线）。
            report({
              stage: 'login',
              stageIndex: 0,
              percent: 9,
              message: '注入第三方登录（authlib-injector）…'
            })
            const apiRoot =
              this.settings.accountApiRoot ||
              this.settings.yggdrasilApiRoot ||
              'https://littleskin.cn/api/yggdrasil'
            const javaAgentArg = await AuthlibInjectorService.buildJavaAgentArgAsync(
              new DownloadService(),
              apiRoot,
              statusCb
            )
            authlib = { javaAgentArg }
          }
        } catch (err) {
          // 皮肤注入失败不影响游戏启动
          report({
            stage: 'login',
            stageIndex: 0,
            percent: 9,
            message: `自定义皮肤注入失败：${err?.message || err}`
          })
        }

        const result = await launchService.launchAsync(
          versionId,
          {
            ...options,
            javaPath,
            playerName: options.playerName || this.settings.playerName,
            // 账户凭据：必须把登录得到的 UUID / 令牌 / 用户类型交给游戏，
            // 否则第三方（LittleSkin）登录在游戏内会退化成离线，皮肤与联机都不生效。
            uuid: options.uuid || this.settings.accountUuid || '',
            accessToken: options.accessToken || this.settings.accountToken || '',
            userType:
              options.userType ||
              this.settings.accountUserType ||
              (this.settings.accountSource && this.settings.accountSource !== 'offline'
                ? 'mojang'
                : 'legacy'),
            maxMemoryMb: options.maxMemoryMb || this.settings.maxMemoryMb,
            versionIsolation: this.settings.versionIsolation !== false,
            memoryOptimize: this.settings.memoryOptimizeOnLaunch === true,
            gameLanguage: options.gameLanguage || gameLanguageFor(this.settings.language),
            // 快速加入服务器（联机助手 / 服务器列表写入的设置）
            quickJoin: options.quickJoin || this.settings.quickJoinServer || null,
            // 主菜单左下角显示 Minecraft[版本号]/ZenithPC
            versionType: 'ZenithPC',
            authlib,
            // 游戏进程退出时通知界面，收起“结束运行”按钮
            onExit: (info) => {
              this._gameState(false, { code: info?.code ?? null })
            }
          },
          report,
          null
        )

        // 启动成功：进度条走满后归零
        this._report({
          stage: 'done',
          stageIndex: 6,
          percent: 100,
          message: '游戏已启动',
          done: true
        })
        this._clearTaskbarProgress()

        // 通知界面：游戏进程正在运行（显示“结束运行”按钮）
        if (launchService.isRunning()) {
          this._gameState(true, { pid: result?.pid ?? null, versionId })
        }

        return { success: true, pid: result?.pid, logs: result?.logs || '' }
      } catch (err) {
        this._clearTaskbarProgress()
        this._report({
          stage: 'error',
          stageIndex: -1,
          percent: 0,
          message: err?.message || '启动失败',
          error: true,
          done: true
        })
        return {
          success: false,
          error: err?.message || '启动失败',
          logs: err?.logs || '',
          exitCode: err?.code ?? null,
          versionId
        }
      }
    })

    /* ================= 结束运行（强制结束 Minecraft 进程） ================= */
    ipcMain.handle('launch:stop', async () => {
      const service = this.activeLaunchService
      if (!service || typeof service.stopAsync !== 'function') {
        return { success: true, alreadyStopped: true }
      }
      try {
        const res = await service.stopAsync()
        this._gameState(false, { stopped: true })
        this._clearTaskbarProgress()
        return res || { success: true }
      } catch (err) {
        return { success: false, error: err?.message || String(err) }
      }
    })

    ipcMain.handle('launch:is-running', async () => {
      const service = this.activeLaunchService
      const running = !!service && typeof service.isRunning === 'function' && service.isRunning()
      return { running }
    })

    /* ================= Dialogs ================= */
    ipcMain.handle('dialog:open-directory', async () => {
      const { dialog } = await import('electron')
      const result = await dialog.showOpenDialog(this._window() || undefined, {
        properties: ['openDirectory']
      })
      return result.canceled ? null : result.filePaths[0]
    })

    ipcMain.handle('dialog:open-files', async (_, filters) => {
      const { dialog } = await import('electron')
      const result = await dialog.showOpenDialog(this._window() || undefined, {
        properties: ['openFile', 'multiSelections'],
        filters: filters || [{ name: '所有文件', extensions: ['*'] }]
      })
      return result.canceled ? [] : result.filePaths
    })

    ipcMain.handle('dialog:open-image', async () => {
      const { dialog } = await import('electron')
      const result = await dialog.showOpenDialog(this._window() || undefined, {
        properties: ['openFile'],
        filters: [
          { name: '皮肤 / 图片', extensions: ['png', 'jpg', 'jpeg'] },
          { name: '所有文件', extensions: ['*'] }
        ]
      })
      return result.canceled ? null : result.filePaths[0]
    })

    ipcMain.handle('dialog:message', async (_, message, title = '提示') => {
      const { dialog } = await import('electron')
      await dialog.showMessageBox(this._window() || undefined, { message, title })
    })

    /* ================= Window effects ================= */
    /** alpha: 0.4 ~ 1.0 的原生窗口不透明度 */
    ipcMain.handle('window:glass', (_, alpha) => {
      const win = this._window()
      if (!win) return alpha
      const value = Number(alpha)
      const target = Number.isFinite(value) ? Math.min(1, Math.max(0.2, value)) : 1
      try {
        win.setOpacity(target)
      } catch {
        /* 某些平台不支持 */
      }
      return target
    })

    ipcMain.handle('window:accent', (_, color) => color)

    /**
     * 系统磨砂材质（Windows 11 亚克力）。
     * 返回 true 表示系统材质可用，渲染层据此启用 frost-mode（真玻璃折射的底座）。
     */
    ipcMain.handle('window:material', (_, name) => {
      const win = this._window()
      if (!win) return false
      try {
        if (name === 'acrylic') {
          // 亚克力需要窗口底色完全透明才能透出来
          win.setBackgroundColor('#00000000')
          win.setBackgroundMaterial('acrylic')
          return true
        }
        win.setBackgroundMaterial('none')
        return false
      } catch {
        return false
      }
    })

    /** 任务栏进度：-1 表示清除 */
    ipcMain.handle('window:taskbar-progress', (_, value) => {
      const win = this._window()
      if (!win) return false
      try {
        const v = Number(value)
        win.setProgressBar(!Number.isFinite(v) || v < 0 ? -1 : Math.min(1, Math.max(0, v)))
        return true
      } catch {
        return false
      }
    })

    /** 最大化 / 还原 */
    ipcMain.handle('window:toggle-maximize', () => {
      const win = this._window()
      if (!win) return false
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
      return win.isMaximized()
    })

    ipcMain.handle('window:is-maximized', () => {
      const win = this._window()
      return !!win && !win.isDestroyed() && win.isMaximized()
    })

    /* ================= 系统交互 ================= */
    ipcMain.handle('app:open-path', async (_, target) => {
      if (!target) return false
      return await shell.openPath(String(target)).then((err) => !err)
    })

    ipcMain.handle('app:show-in-folder', (_, target) => {
      if (!target) return false
      shell.showItemInFolder(String(target))
      return true
    })

    ipcMain.handle('app:open-external', async (_, url) => {
      if (!url) return false
      await shell.openExternal(String(url))
      return true
    })

    /* ================= 实验室 ================= */
    // 3D 投影工坊：读取投影文件用于预览
    ipcMain.handle('lab:schematic-open', async (_, filePath) => {
      const { readProjectionFile } = await import('./SchematicReader.js')
      return this._plain(await readProjectionFile(filePath))
    })

    // 配方生成器
    ipcMain.handle('lab:recipe-generate', async (_, payload) => {
      const { RecipeService } = await import('./RecipeService.js')
      return this._plain(await RecipeService.generate(payload || {}))
    })

    ipcMain.handle('lab:recipe-preview', async (_, payload) => {
      const { RecipeService } = await import('./RecipeService.js')
      return this._plain(await RecipeService.preview(payload || {}))
    })

    // 模组翻译
    ipcMain.handle('lab:translate-inspect', async (_, jarPath) => {
      const { TranslateService } = await import('./TranslateService.js')
      return this._plain(await TranslateService.inspect(jarPath))
    })

    ipcMain.handle('lab:translate-scan-dir', async (_, dir) => {
      const { TranslateService } = await import('./TranslateService.js')
      return this._plain(await TranslateService.scanDir(dir))
    })

    ipcMain.handle('lab:translate-export', async (_, payload) => {
      const { TranslateService } = await import('./TranslateService.js')
      return this._plain(await TranslateService.exportPack(payload || {}))
    })

    // 联机助手
    ipcMain.handle('lab:lan-info', async () => {
      const { LanService } = await import('./LanService.js')
      return this._plain(await LanService.info())
    })

    ipcMain.handle('lab:lan-detect', async (_, instanceId) => {
      const { LanService } = await import('./LanService.js')
      return this._plain(await LanService.detect(instanceId))
    })

    ipcMain.handle('lab:lan-address', async (_, payload) => {
      const { LanService } = await import('./LanService.js')
      return this._plain(await LanService.buildAddress(payload || {}))
    })

    /** 打开实验室产物目录：schematics | datapacks | resourcepacks */
    ipcMain.handle('lab:open-folder', async (_, kind) => {
      const k = String(kind || 'schematics')
      const map = {
        schematics: './SchematicService.js',
        datapacks: './RecipeService.js',
        resourcepacks: './TranslateService.js'
      }
      const mod = await import(map[k] || map.schematics)
      const dir = await mod.default.openFolder()
      await shell.openPath(dir)
      return dir
    })

    /* ================= 陶瓦一键联机 ================= */
    ipcMain.handle('terracotta:get-state', async () => {
      const { TerracottaService } = await import('./TerracottaService.js')
      return this._plain(await TerracottaService.getState())
    })

    ipcMain.handle('terracotta:platform', async () => {
      const { TerracottaService } = await import('./TerracottaService.js')
      return TerracottaService.platformKey()
    })

    ipcMain.handle('terracotta:check-update', async () => {
      const { TerracottaService } = await import('./TerracottaService.js')
      return this._plain(await TerracottaService.checkForUpdate())
    })

    ipcMain.handle('terracotta:download', async () => {
      const { TerracottaService } = await import('./TerracottaService.js')
      return this._plain(await TerracottaService.download())
    })

    ipcMain.handle('terracotta:start', async (_, payload) => {
      const { TerracottaService } = await import('./TerracottaService.js')
      return this._plain(await TerracottaService.start(String(payload?.playerName || '')))
    })

    ipcMain.handle('terracotta:host', async (_, payload) => {
      const { TerracottaService } = await import('./TerracottaService.js')
      return this._plain(
        await TerracottaService.host(
          String(payload?.playerName || ''),
          String(payload?.roomCode || ''),
          this._nodes(payload?.publicNodes)
        )
      )
    })

    ipcMain.handle('terracotta:join', async (_, payload) => {
      const { TerracottaService } = await import('./TerracottaService.js')
      return this._plain(
        await TerracottaService.join(
          String(payload?.playerName || ''),
          String(payload?.roomCode || ''),
          this._nodes(payload?.publicNodes)
        )
      )
    })

    ipcMain.handle('terracotta:reset', async () => {
      const { TerracottaService } = await import('./TerracottaService.js')
      return this._plain(await TerracottaService.reset())
    })

    ipcMain.handle('terracotta:stop', async () => {
      const { TerracottaService } = await import('./TerracottaService.js')
      return this._plain(await TerracottaService.stop())
    })

    ipcMain.handle('terracotta:open-folder', async () => {
      const { TerracottaService } = await import('./TerracottaService.js')
      const res = await TerracottaService.openFolder()
      if (res && res.path) {
        try {
          await shell.openPath(res.path)
        } catch {
          /* 忽略打开失败 */
        }
      }
      return this._plain(res)
    })
    /* ================= CurseForge 深度集成 ================= */
    const cfKey = () => String(this.settings?.curseforgeApiKey || '')
    const cfSafe = (fn) => async (...args) => {
      try {
        const { CurseForgeService } = await import('./CurseForgeService.js')
        return this._plain(await fn(CurseForgeService, ...args))
      } catch (err) {
        return { success: false, error: (err && err.message) || String(err) }
      }
    }

    ipcMain.handle('curseforge:capability', cfSafe((CF) => CF.getCapability({ apiKey: cfKey() })))
    ipcMain.handle('curseforge:set-key', async (_, key) => {
      this.settings.curseforgeApiKey = String(key || '').trim()
      try { await this.settings.save() } catch { /* 忽略 */ }
      return true
    })
    ipcMain.handle('curseforge:search', cfSafe((CF, _, args) => CF.searchMods({ ...(args || {}), apiKey: cfKey() })))
    ipcMain.handle('curseforge:get-project', cfSafe((CF, _, id) => CF.getMod(id, { apiKey: cfKey() })))
    ipcMain.handle('curseforge:get-files', cfSafe((CF, _, projectId, opts) => CF.getModFiles(projectId, opts || {}, { apiKey: cfKey() })))
    ipcMain.handle('curseforge:get-categories', cfSafe((CF, _, classId) => CF.getCategories(classId, { apiKey: cfKey() })))
    ipcMain.handle('curseforge:get-game-versions', cfSafe((CF) => CF.getGameVersions({ apiKey: cfKey() })))
    ipcMain.handle('curseforge:get-download-url', cfSafe((CF, _, projectId, fileId) => CF.getModFileDownloadUrl(projectId, fileId, { apiKey: cfKey() })))

    /* ================= AI 图像生成 ================= */
    ipcMain.handle('ai:image', async (_, opts = {}) => {
      try {
        const { AiImageService } = await import('./AiImageService.js')
        return this._plain(await AiImageService.generate(opts))
      } catch (err) {
        return { success: false, error: err?.message || String(err) }
      }
    })

    /* ================= AI 句级润色（Alt+P） ================= */
    /** 把输入框里的文字交给小Z屿润色；不涉及任何输入法接管 */
    ipcMain.handle('ai:polish', async (_, payload = {}) => {
      try {
        const text = String(payload?.text || '').trim()
        if (!text) return { success: false, error: '没有可润色的内容' }
        const { AiChatService } = await import('./AiChatService.js')
        return this._plain(
          await AiChatService.suggest(text, {
            apiUrl: this.settings.aiApiUrl,
            apiKey: this.settings.aiApiKey,
            model: this.settings.aiModel
          })
        )
      } catch (err) {
        return { success: false, error: err?.message || String(err) }
      }
    })

    /* ================= AI 对话（小Z屿） ================= */
    ipcMain.handle('ai:chat', async (event, messages, requestId, context = '') => {
      try {
        const { AiChatService } = await import('./AiChatService.js')
        const sender = event?.sender

        const onChunk = (delta) => {
          try {
            if (sender && !sender.isDestroyed()) sender.send('ai:chat-chunk', { requestId, delta })
          } catch {
            /* 忽略 */
          }
        }

        // UI 派发器：把 agent 动作发到渲染层执行，并等待结果回传
        const dispatch = (toolName, args) =>
          new Promise((resolve) => {
            if (!sender || sender.isDestroyed()) {
              resolve('UI 不可用')
              return
            }
            const actionId = requestId + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 7)
            const timer = setTimeout(() => {
              MainIPC._pendingActions.delete(actionId)
              resolve('操作超时')
            }, 120000)
            MainIPC._pendingActions.set(actionId, { resolve, timer })
            try {
              sender.send('ai:agent-action', { actionId, tool: toolName, args })
            } catch (e) {
              clearTimeout(timer)
              MainIPC._pendingActions.delete(actionId)
              resolve('派发失败：' + (e?.message || e))
            }
          })

        return this._plain(
          await AiChatService.chatStream(
            messages,
            {
              apiUrl: this.settings.aiApiUrl,
              apiKey: this.settings.aiApiKey,
              model: this.settings.aiModel
            },
            onChunk,
            context,
            dispatch
          )
        )
      } catch (err) {
        return { success: false, error: err?.message || String(err) }
      }
    })

    /** 渲染层执行完 agent 动作后回传结果 */
    ipcMain.on('ai:agent-result', (_, payload = {}) => {
      const actionId = String(payload?.actionId || '')
      const pending = MainIPC._pendingActions.get(actionId)
      if (!pending) return
      clearTimeout(pending.timer)
      MainIPC._pendingActions.delete(actionId)
      pending.resolve(payload?.result ?? '')
    })

    /* ================= 语音合成（AI 助手朗读） ================= */
    ipcMain.handle('tts:speak', async (_, payload = {}) => {
      const text = String(payload?.text || '').trim()
      if (!text) return { success: false, error: '文本为空' }

      // 优先走微软 Edge 在线音色（晓晓等，零体积、无需 Key）；
      // 失败（断网/接口变更）时回退到百度在线，保证仍有声音。
      try {
        const { default: EdgeTtsService } = await import('./EdgeTtsService.js')
        const dataUrl = await EdgeTtsService.synthesize(text, {
          voice: payload?.voice,
          spd: payload?.spd,
          pitch: payload?.pitch,
          style: payload?.style,
          role: payload?.role,
          styledegree: payload?.styledegree
        })
        return { success: true, mode: 'audio', provider: 'edge', dataUrl }
      } catch (edgeErr) {
        try {
          const { default: OnlineTtsService } = await import('./OnlineTtsService.js')
          const dataUrl = await OnlineTtsService.synthesize(text, { spd: payload?.spd })
          return { success: true, mode: 'audio', provider: 'baidu', dataUrl }
        } catch (e) {
          return {
            success: false,
            error: e?.message || String(edgeErr || e),
            needNetwork: true
          }
        }
      }
    })

    /* 预热：在线服务无需加载模型，直接返回 */
    ipcMain.handle('tts:warmup', async () => true)

    /* 停止朗读：音频由渲染层 <audio> 播放，暂停在渲染层完成 */
    ipcMain.handle('tts:stop', async () => true)

    /* 全部可用音色（微软 Edge 在线音色，内置清单，离线也能列出） */
    ipcMain.handle('tts:voices', async () => {
      if (MainIPC._edgeVoices) return MainIPC._edgeVoices
      try {
        const { app } = await import('electron')
        const { readFileSync } = await import('node:fs')
        const path = await import('node:path')
        const file = path.join(app.getAppPath(), 'electron', 'data', 'edgeVoices.json')
        MainIPC._edgeVoices = JSON.parse(readFileSync(file, 'utf8'))
        return MainIPC._edgeVoices
      } catch {
        return []
      }
    })

    /* ================= 私人聊天（EasyTier 组网） ================= */
    ipcMain.handle('chat:get-state', async () => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      const { default: EasyTierService } = await import('./EasyTierService.js')
      await PrivateChatService.init()
      await EasyTierService.getState()
      return PrivateChatService.getState()
    })

    ipcMain.handle('chat:install-tier', async () => {
      const { default: EasyTierService } = await import('./EasyTierService.js')
      return EasyTierService.download()
    })

    ipcMain.handle('chat:join', async (_, payload) => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      return PrivateChatService.join(payload || {})
    })

    ipcMain.handle('chat:leave', async () => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      return PrivateChatService.leave()
    })

    ipcMain.handle('chat:history', async (_, peerId) => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      return PrivateChatService.history(String(peerId || ''))
    })

    ipcMain.handle('chat:send-text', async (_, peerId, text) => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      return PrivateChatService.sendText(String(peerId || ''), text)
    })

    ipcMain.handle('chat:pick-file', async (_, kind) => {
      const isImage = kind === 'image'
      const res = await dialog.showOpenDialog(this.mainWindow, {
        title: isImage ? '选择图片' : '选择文件',
        properties: ['openFile'],
        filters: isImage
          ? [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }]
          : [{ name: '所有文件', extensions: ['*'] }]
      })
      if (res.canceled || !res.filePaths?.length) return { success: false, canceled: true }
      return { success: true, filePath: res.filePaths[0] }
    })

    ipcMain.handle('chat:send-file', async (_, peerId, payload) => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      return PrivateChatService.sendFile(String(peerId || ''), payload || {})
    })

    ipcMain.handle('chat:send-voice', async (_, peerId, payload) => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      return PrivateChatService.sendFile(String(peerId || ''), {
        dataBase64: payload?.dataBase64,
        name: payload?.name || '语音消息.webm',
        mime: payload?.mime || 'audio/webm',
        kind: 'voice'
      })
    })

    ipcMain.handle('chat:send-tts', async (_, peerId, payload) => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      return PrivateChatService.sendTts(String(peerId || ''), payload || {})
    })

    ipcMain.handle('chat:save-file', async (_, peerId, id, fileName) => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      const res = await dialog.showSaveDialog(this.mainWindow, {
        title: '保存文件',
        defaultPath: String(fileName || 'file')
      })
      if (res.canceled || !res.filePath) return { success: false, canceled: true }
      return PrivateChatService.saveFileTo(String(peerId || ''), String(id || ''), res.filePath)
    })

    ipcMain.handle('chat:mark-read', async (_, peerId) => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      return PrivateChatService.markRead(String(peerId || ''))
    })

    ipcMain.handle('chat:typing', async (_, peerId, on) => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      PrivateChatService.sendTyping(String(peerId || ''), !!on)
      return true
    })

    ipcMain.handle('chat:unread', async () => {
      const { PrivateChatService } = await import('./PrivateChatService.js')
      return PrivateChatService.unreadSummary()
    })

    /* ================= Log ================= */
    ipcMain.on('log', (_, level, message) => {
      const timestamp = new Date().toISOString()
      console[level === 'error' ? 'error' : 'log'](`[${timestamp}] ${message}`)
    })

    // 处理器全部注册完成后再静默续期微软令牌：
    // 此时渲染层即使先发请求也已经能命中 handler，不会被续期拖住。
    setTimeout(() => {
      MainIPC._refreshMicrosoftQuietly().catch(() => {})
    }, 1500)
  }
}

/**
 * 从版本 JSON 判断模组加载器类型与版本。
 * 依据 mainClass / libraries / id 命名综合判断。
 */
function detectLoaderFromJson(vjson, versionId) {
  const id = String(versionId || '')
  const mainClass = String(vjson?.mainClass || '')
  const libs = Array.isArray(vjson?.libraries) ? vjson.libraries : []
  const libNames = libs.map((l) => String(l?.name || '')).join(' ')

  const pickVer = (re) => {
    const m = libNames.match(re)
    return m ? m[1] : ''
  }

  // NeoForge
  if (/net\.neoforged/i.test(mainClass) || /net\.neoforged/i.test(libNames) || /^neoforge-/i.test(id)) {
    return { name: 'neoforge', version: pickVer(/net\.neoforged:forge:([\d.\w-]+)/i) }
  }
  // Fabric
  if (/net\.fabricmc/i.test(mainClass) || /net\.fabricmc/i.test(libNames) || /^fabric-loader-/i.test(id)) {
    return { name: 'fabric', version: pickVer(/net\.fabricmc:fabric-loader:([\d.\w-]+)/i) }
  }
  // Quilt
  if (/org\.quiltmc/i.test(mainClass) || /org\.quiltmc/i.test(libNames) || /^quilt-loader-/i.test(id)) {
    return { name: 'quilt', version: pickVer(/org\.quiltmc:quilt-loader:([\d.\w-]+)/i) }
  }
  // Forge（含 OptiFine 搭配 Forge）
  if (/net\.minecraftforge/i.test(mainClass) || /net\.minecraftforge/i.test(libNames) || /-forge-/i.test(id)) {
    return { name: 'forge', version: pickVer(/net\.minecraftforge:forge:([\d.\w-]+)/i) }
  }
  // OptiFine 独立安装
  if (/optifine/i.test(mainClass) || /optifine/i.test(libNames) || /optifine/i.test(id)) {
    return { name: 'optifine', version: '' }
  }
  return { name: 'vanilla', version: '' }
}

/**
 * 启动器界面语言 -> Minecraft 游戏语言代码
 * zh-CN -> zh_cn ; en-US -> en_us ; 其余默认 zh_cn
 */
export function gameLanguageFor(uiLanguage) {
  const s = String(uiLanguage || '').trim().toLowerCase()
  if (s.startsWith('en')) return 'en_us'
  if (s.startsWith('zh')) return 'zh_cn'
  return 'zh_cn'
}

/**
 * 归一化 Yggdrasil 认证根地址
 * 支持传入：https://littleskin.cn
 *          https://littleskin.cn/api/yggdrasil
 *          https://littleskin.cn/api/yggdrasil/authserver
 */
export function normalizeYggdrasilRoot(input) {
  let s = String(input || 'https://littleskin.cn').trim()
  if (!s) s = 'https://littleskin.cn'
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s
  s = s.replace(/\/+$/, '')
  if (/\/authserver$/i.test(s)) return s.replace(/\/authserver$/i, '')
  if (/\/api\/yggdrasil$/i.test(s)) return s
  if (/\/api$/i.test(s)) return `${s}/yggdrasil`
  return `${s}/api/yggdrasil`
}

export default MainIPC
