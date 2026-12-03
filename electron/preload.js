const { contextBridge, ipcRenderer, webUtils } = require('electron')

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args)

/** 陶瓦联机状态订阅：callback -> ipcRenderer 订阅函数，用于精确退订 */
const terracottaSubs = new Map()

contextBridge.exposeInMainWorld('electronAPI', {
  /* ---------------- 窗口控制 ---------------- */
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  toggleMaximize: () => invoke('window:toggle-maximize'),
  isMaximized: () => invoke('window:is-maximized'),
  onWindowMaximized: (callback) => {
    const subscription = (_, flag) => callback(flag)
    ipcRenderer.on('window:maximized', subscription)
    return () => ipcRenderer.removeListener('window:maximized', subscription)
  },
  getAppPath: (name) => invoke('get-app-path', name),
  getAppVersion: () => invoke('app:version'),

  /* 拖拽文件：从 File 对象取回真实磁盘路径（Electron 32+ 已移除 File.path） */
  getFilePath: (file) => {
    try {
      return webUtils.getPathForFile(file) || ''
    } catch {
      return ''
    }
  },

  /* ---------------- 设置 ---------------- */
  loadSettings: () => invoke('settings:load'),
  saveSettings: (settings) => invoke('settings:save', settings),

  /* ---------------- 路径 ---------------- */
  getMinecraftRoot: () => invoke('game-paths:get-minecraft-root'),
  getLauncherRoot: () => invoke('game-paths:get-launcher-root'),
  getVersionDir: (versionId) => invoke('game-paths:get-version-dir', versionId),
  getModsDir: (versionId) => invoke('game-paths:get-mods-dir', versionId),
  getResourcePacksDir: (versionId) => invoke('game-paths:get-resourcepacks-dir', versionId),
  // 游戏目录（主用 / 备用 / 自定义）
  listGameRoots: () => invoke('game-paths:list-roots'),
  addGameRoot: (payload) => invoke('game-paths:add-root', payload),
  removeGameRoot: (id) => invoke('game-paths:remove-root', id),
  openGameRoot: (id) => invoke('game-paths:open-root', id),
  setActiveGameRoot: (id) => invoke('game-paths:set-active-root', id),
  getVersionRoot: (versionId) => invoke('game-paths:get-version-root', versionId),

  /* ---------------- 版本 ---------------- */
  getManifest: () => invoke('versions:get-manifest'),
  getLoaderVersions: (id, gv) => invoke('loaders:versions', id, gv),
  getVersionDetail: (versionId) => invoke('versions:get-detail', versionId),
  getInstalledVersions: () => invoke('versions:get-installed'),
  getInstanceMeta: (versionId) => invoke('versions:instance-meta', versionId),
  installVersion: (versionId, options) => invoke('versions:install', versionId, options),
  deleteVersion: (versionId) => invoke('versions:delete', versionId),

  /* ---------------- 下载 ---------------- */
  download: (url, dest, sha1, size) => invoke('downloads:download', url, dest, sha1, size),
  getDownloadTasks: () => invoke('downloads:tasks'),
  clearFinishedTasks: () => invoke('downloads:clear-finished'),
  installProjectFile: (payload) => invoke('projects:install', payload),
  pauseDownload: (taskId) => invoke('downloads:pause', taskId),
  resumeDownload: (taskId) => invoke('downloads:resume', taskId),
  cancelDownload: (taskId) => invoke('downloads:cancel', taskId),
  retryDownload: (taskId) => invoke('downloads:retry', taskId),
  setDownloadRateLimit: (taskId, bytesPerSec) => invoke('downloads:set-rate-limit', taskId, bytesPerSec),
  setGlobalRateLimit: (bytesPerSec) => invoke('downloads:set-global-rate-limit', bytesPerSec),
  getGlobalRateLimit: () => invoke('downloads:get-global-rate-limit'),
  onDownloadProgress: (callback) => {
    const subscription = (_, tasks) => callback(tasks)
    ipcRenderer.on('downloads:progress', subscription)
    return () => ipcRenderer.removeListener('downloads:progress', subscription)
  },
  // 安装（游戏本体 / 模组加载器）专用进度通道，与启动进度分离
  onInstallProgress: (callback) => {
    const subscription = (_, msg) => callback(msg)
    ipcRenderer.on('installs:progress', subscription)
    return () => ipcRenderer.removeListener('installs:progress', subscription)
  },

  /* ---------------- 主题 ---------------- */
  listThemes: () => invoke('themes:list'),
  openThemesFolder: () => invoke('themes:open-folder'),

  /* ---------------- 必应壁纸 ---------------- */
  fetchBingWallpaper: (opts) => invoke('wallpaper:bing', opts),

  /* ---------------- 镜像 ---------------- */
  setMirror: (useMirror) => invoke('mirror:set', useMirror),
  getMirror: () => invoke('mirror:get'),

  /* ---------------- 网络代理（"梯子"） ---------------- */
  getProxy: () => invoke('proxy:get'),
  setProxy: (payload) => invoke('proxy:set', payload),
  testProxy: (url) => invoke('proxy:test', url),

  /* ---------------- Java ---------------- */
  detectJava: () => invoke('java:detect'),
  detectSuitableJava: () => invoke('java:suitable'),
  validateJava: (filePath) => invoke('java:validate', filePath),
  findSuitableJava: (requiredVersion) => invoke('java:find-suitable', requiredVersion),
  ensureJava: (majorVersion) => invoke('java:ensure', majorVersion),

  /* ---------------- 实例管理 ---------------- */
  listInstances: () => invoke('instances:list'),
  instanceInfo: (id) => invoke('instances:info', id),
  createInstance: (id, meta) => invoke('instances:create', id, meta),
  setInstanceMeta: (id, patch) => invoke('instances:set-meta', id, patch),
  removeInstance: (id) => invoke('instances:remove', id),
  cloneInstance: (from, to) => invoke('instances:clone', from, to),
  instanceWorlds: (id) => invoke('instances:worlds', id),
  openInstanceFolder: (id) => invoke('instances:open-folder', id),

  /* ---------------- 备份 / 还原 ---------------- */
  listBackups: () => invoke('backups:list'),
  createBackup: (payload) => invoke('backups:create', payload),
  restoreBackup: (id, opts) => invoke('backups:restore', id, opts),
  removeBackup: (id) => invoke('backups:remove', id),
  openBackupsFolder: () => invoke('backups:open-folder'),

  /* ---------------- 崩溃日志 ---------------- */
  listCrashes: (instanceId) => invoke('crash:list', instanceId),
  readCrash: (filePath) => invoke('crash:read', filePath),
  diagnoseCrash: (text) => invoke('crash:diagnose', text),
  analyzeCrash: (payload) => invoke('crash:analyze', payload),
  openCrashFolder: (instanceId) => invoke('crash:open-folder', instanceId),

  /* ---------------- 服务器列表 ---------------- */
  listServers: (instanceId) => invoke('servers:list', instanceId),
  addServer: (instanceId, server) => invoke('servers:add', instanceId, server),
  updateServer: (instanceId, index, patch) => invoke('servers:update', instanceId, index, patch),
  removeServer: (instanceId, index) => invoke('servers:remove', instanceId, index),
  clearServers: (instanceId) => invoke('servers:clear', instanceId),
  openServersFolder: (instanceId) => invoke('servers:open-folder', instanceId),

  /* ---------------- 整合包导入 ---------------- */
  inspectModpack: (zipPath) => invoke('modpack:inspect', zipPath),
  importModpack: (payload) => invoke('modpack:import', payload),

  /* ---------------- 启动器更新 ---------------- */
  checkUpdate: () => invoke('updater:check'),
  downloadUpdate: (payload) => invoke('updater:download', payload),
  installUpdate: (file) => invoke('updater:install', file),
  cleanupUpdate: () => invoke('updater:cleanup'),
  openUpdateFolder: () => invoke('updater:open-folder'),

  /* ---------------- 模组冲突检测 ---------------- */
  detectModConflicts: (versionId) => invoke('mods:detect-conflicts', versionId),
  // 插件系统
  listPlugins: () => invoke('plugins:list'),
  installPlugin: (znsPath, grantedPermissions, sourceLabel) => invoke('plugins:install', znsPath, grantedPermissions, sourceLabel),
  enablePlugin: (id) => invoke('plugins:enable', id),
  disablePlugin: (id) => invoke('plugins:disable', id),
  uninstallPlugin: (id, removeData) => invoke('plugins:uninstall', id, removeData),
  getEnabledPlugins: () => invoke('plugins:get-enabled'),
  openPluginsFolder: () => invoke('plugins:open-folder'),
  scanZnsFile: (znsPath) => invoke('plugins:scan-zns', znsPath),
  marketIndex: () => invoke('plugins:market-index'),
  marketFetch: (downloadUrl, sha256) => invoke('plugins:market-fetch', downloadUrl, sha256),
  pickZnsFile: () => invoke('plugins:pick-zns'),
  pluginFsRead: (dir, relPath) => invoke('plugins:fs-read', dir, relPath),
  pluginFsWrite: (dir, relPath, content) => invoke('plugins:fs-write', dir, relPath, content),
  pluginFsList: (dir, relPath) => invoke('plugins:fs-list', dir, relPath),
  pluginFsRemove: (dir, relPath) => invoke('plugins:fs-remove', dir, relPath),
  // AI 整合包生成器
  generateAiModpack: (description, gameVersion, loader) => invoke('modpack:ai-generate', description, gameVersion, loader),
  installAiModpack: (payload) => invoke('modpack:ai-install', payload),
  // 存档时光机
  listSaveWorlds: (instanceId) => invoke('timemachine:list-worlds', instanceId),
  listSaveSnapshots: (instanceId, worldName) => invoke('timemachine:list-snapshots', instanceId, worldName),
  createSaveSnapshot: (instanceId, worldName) => invoke('timemachine:snapshot', instanceId, worldName),
  restoreSaveSnapshot: (snapshotId) => invoke('timemachine:restore', snapshotId),
  removeSaveSnapshot: (snapshotId) => invoke('timemachine:remove', snapshotId),
  openTimeMachineFolder: () => invoke('timemachine:open-folder'),
  // 模组更新健康度
  checkModUpdates: (versionId, gameVersion, loader) => invoke('mods:check-updates', versionId, gameVersion, loader),
  applyModUpdates: (versionId, updates) => invoke('mods:apply-updates', versionId, updates),
  // 模组体检（健康检查 + 一键修复 + 补前置）
  scanModHealth: (versionId) => invoke('mods:health-scan', versionId),
  repairModHealth: (versionId, actions) => invoke('mods:health-repair', versionId, actions),
  installMissingMods: (versionId, modIds) => invoke('mods:install-missing', versionId, modIds),

  /* ---------------- 实验室 ---------------- */
  // 3D 投影工坊：打开投影文件进行预览
  schematicOpen: (filePath) => invoke('lab:schematic-open', filePath),
  // 配方生成器
  recipeGenerate: (payload) => invoke('lab:recipe-generate', payload),
  recipePreview: (payload) => invoke('lab:recipe-preview', payload),
  // 模组翻译
  translateInspect: (jarPath) => invoke('lab:translate-inspect', jarPath),
  translateScanDir: (dir) => invoke('lab:translate-scan-dir', dir),
  translateExport: (payload) => invoke('lab:translate-export', payload),
  // 联机助手
  lanInfo: () => invoke('lab:lan-info'),
  lanDetect: (instanceId) => invoke('lab:lan-detect', instanceId),
  lanAddress: (payload) => invoke('lab:lan-address', payload),
  // 打开实验室产物目录
  openLabFolder: (kind) => invoke('lab:open-folder', kind),

  /* ---------------- 陶瓦一键联机 ---------------- */
  terracottaGetState: () => invoke('terracotta:get-state'),
  terracottaPlatform: () => invoke('terracotta:platform'),
  terracottaCheckUpdate: () => invoke('terracotta:check-update'),
  terracottaDownload: () => invoke('terracotta:download'),
  terracottaStart: (payload) => invoke('terracotta:start', payload),
  terracottaHost: (payload) => invoke('terracotta:host', payload),
  terracottaJoin: (payload) => invoke('terracotta:join', payload),
  terracottaReset: () => invoke('terracotta:reset'),
  terracottaStop: () => invoke('terracotta:stop'),
  terracottaOpenFolder: () => invoke('terracotta:open-folder'),
  onTerracottaState: (callback) => {
    const subscription = (_, state) => callback(state)
    terracottaSubs.set(callback, subscription)
    ipcRenderer.on('terracotta:state', subscription)
    return () => {
      const sub = terracottaSubs.get(callback)
      if (sub) {
        ipcRenderer.removeListener('terracotta:state', sub)
        terracottaSubs.delete(callback)
      }
    }
  },
  offTerracottaState: (callback) => {
    const sub = terracottaSubs.get(callback)
    if (sub) {
      ipcRenderer.removeListener('terracotta:state', sub)
      terracottaSubs.delete(callback)
    }
  },

  /* ---------------- CurseForge 深度集成 ---------------- */
  curseforgeCapability: () => invoke('curseforge:capability'),
  curseforgeSetKey: (key) => invoke('curseforge:set-key', key),
  curseforgeSearch: (args) => invoke('curseforge:search', args),
  curseforgeGetProject: (id) => invoke('curseforge:get-project', id),
  curseforgeGetFiles: (projectId, opts) => invoke('curseforge:get-files', projectId, opts),
  curseforgeGetCategories: (classId) => invoke('curseforge:get-categories', classId),
  curseforgeGetGameVersions: () => invoke('curseforge:get-game-versions'),
  curseforgeGetDownloadUrl: (projectId, fileId) =>
    invoke('curseforge:get-download-url', projectId, fileId),

  /* ---------------- 账户 ---------------- */
  microsoftLogin: (clientId) => invoke('auth:microsoft-login', clientId),
  microsoftLoginCancel: () => invoke('auth:microsoft-cancel'),
  // 微软登录：设备码（供 UI 展示给用户输入）
  onMicrosoftDeviceCode: (callback) => {
    const subscription = (_, info) => callback(info)
    ipcRenderer.on('auth:microsoft-device-code', subscription)
    return () => ipcRenderer.removeListener('auth:microsoft-device-code', subscription)
  },
  refreshToken: (provider) => invoke('auth:refresh-token', provider),
  removeAccount: (provider) => invoke('auth:remove-account', provider),
  littleSkinLogin: (credentials) => invoke('auth:littleskin-login', credentials),

  /* ---------------- 皮肤 ---------------- */
  listSkins: (opts) => invoke('skins:list', opts),
  getSkinTexture: (tid) => invoke('skins:texture', tid),
  downloadSkin: (tid, opts) => invoke('skins:download', tid, opts),
  randomSkin: (model) => invoke('skins:random', model),
  importSkin: (filePath, model) => invoke('skins:import', filePath, model),
  listLocalSkins: () => invoke('skins:local'),
  removeLocalSkin: (filePath) => invoke('skins:remove', filePath),

  /* ---------------- 头像 ---------------- */
  refreshAvatar: (payload) => invoke('avatar:refresh', payload),
  saveAvatar: (dataUrl, defaultName) => invoke('avatar:save', dataUrl, defaultName),

  /* ---------------- AI 报错解读 ---------------- */
  analyzeError: (payload) => invoke('ai:analyze', payload),

  /* ---------------- 语音合成 ---------------- */
  ttsSpeak: (payload) => invoke('tts:speak', payload),
  ttsVoices: () => invoke('tts:voices'),
  // 预热自然语音（开启朗读时调用，首次朗读几乎即时）
  warmupTts: () => invoke('tts:warmup'),
  // 打断当前正在进行的朗读（edge 模式下由隐藏 Edge 播放）
  ttsStop: () => invoke('tts:stop'),

  /* ---------------- 私人聊天（EasyTier） ---------------- */
  chatGetState: () => invoke('chat:get-state'),
  chatInstallTier: () => invoke('chat:install-tier'),
  chatJoin: (payload) => invoke('chat:join', payload),
  chatLeave: () => invoke('chat:leave'),
  chatHistory: (peerId) => invoke('chat:history', peerId),
  chatSendText: (peerId, text) => invoke('chat:send-text', peerId, text),
  chatPickFile: (kind) => invoke('chat:pick-file', kind),
  chatSendFile: (peerId, payload) => invoke('chat:send-file', peerId, payload),
  chatSendVoice: (peerId, payload) => invoke('chat:send-voice', peerId, payload),
  chatSendTts: (peerId, payload) => invoke('chat:send-tts', peerId, payload),
  chatSaveFile: (peerId, id, fileName) => invoke('chat:save-file', peerId, id, fileName),
  chatMarkRead: (peerId) => invoke('chat:mark-read', peerId),
  chatTyping: (peerId, on) => invoke('chat:typing', peerId, on),
  chatUnread: () => invoke('chat:unread'),
  onChatEvent: (callback) => {
    const subscription = (_, payload) => callback(payload)
    ipcRenderer.on('chat:event', subscription)
    return () => ipcRenderer.removeListener('chat:event', subscription)
  },

  /* ---------------- AI 句级润色 ---------------- */
  // Alt+P：把输入框中的文字交给小Z屿改写
  aiPolish: (payload) => invoke('ai:polish', payload),

  /* ---------------- AI 对话 ---------------- */
  aiChat: (messages, requestId, context) => invoke('ai:chat', messages, requestId, context),
  aiGenerateImage: (opts) => invoke('ai:image', opts),
  onAiChatChunk: (callback) => {
    const subscription = (_, payload) => callback(payload)
    ipcRenderer.on('ai:chat-chunk', subscription)
    return () => ipcRenderer.removeListener('ai:chat-chunk', subscription)
  },
  // AI agent：接收主进程派发的 UI 动作，执行后回传结果
  onAgentAction: (callback) => {
    const subscription = (_, payload) => callback(payload)
    ipcRenderer.on('ai:agent-action', subscription)
    return () => ipcRenderer.removeListener('ai:agent-action', subscription)
  },
  sendAgentResult: (actionId, result) => ipcRenderer.send('ai:agent-result', { actionId, result }),

  /* ---------------- 启动 ---------------- */
  launchGame: (versionId, options) => invoke('launch:game', versionId, options),
  onLaunchProgress: (callback) => {
    const subscription = (_, msg) => callback(msg)
    ipcRenderer.on('launch:progress', subscription)
    return () => ipcRenderer.removeListener('launch:progress', subscription)
  },
  // 强制结束正在运行的 Minecraft 进程
  stopGame: () => invoke('launch:stop'),
  isGameRunning: () => invoke('launch:is-running'),
  onGameState: (callback) => {
    const subscription = (_, msg) => callback(msg)
    ipcRenderer.on('launch:state', subscription)
    return () => ipcRenderer.removeListener('launch:state', subscription)
  },

  /* ---------------- 对话框 ---------------- */
  openDirectoryPicker: () => invoke('dialog:open-directory'),
  openFilePicker: (filters) => invoke('dialog:open-files', filters),
  openImagePicker: () => invoke('dialog:open-image'),
  showMessage: (message, title) => invoke('dialog:message', message, title),

  /* ---------------- 窗口外观 / 任务栏 ---------------- */
  setWindowGlass: (alpha) => invoke('window:glass', alpha),
  setWindowMaterial: (name) => invoke('window:material', name),
  setWindowAccent: (color) => invoke('window:accent', color),
  setTaskbarProgress: (value) => invoke('window:taskbar-progress', value),

  /* ---------------- 系统 ---------------- */
  openPath: (target) => invoke('app:open-path', target),
  showInFolder: (target) => invoke('app:show-in-folder', target),
  openExternal: (url) => invoke('app:open-external', url),

  log: (level, message) => ipcRenderer.send('log', level, message)
})
