const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const path = require('path')
const fs = require('fs')

/* ---------------- 全局异常兜底 ----------------
 * 主进程任何未捕获异常都会导致 Electron 弹出 "A JavaScript error occurred
 * in the main process" 并崩溃（有时还会因 stdout 断开触发 EPIPE）。
 * 这里统一捕获并记录，避免因单个 IPC 处理器出错而整体崩溃。 */
function safeLog(msg) {
  try {
    if (process.stderr && !process.stderr.destroyed) process.stderr.write(msg + '\n')
  } catch {
    /* stdout/stderr 已断开，忽略 */
  }
}
process.on('uncaughtException', (err) => {
  safeLog('[ZenithPC] uncaughtException: ' + (err && err.stack ? err.stack : err))
})
process.on('unhandledRejection', (reason) => {
  safeLog('[ZenithPC] unhandledRejection: ' + (reason && reason.stack ? reason.stack : reason))
})

let mainWindow = null
let splashWindow = null

// 启动画面至少展示的时长，避免闪烁
const SPLASH_MIN_MS = 400
let splashShownAt = 0
let mainRevealed = false

/* ---------------- 启动画面 ---------------- */
/** 读取当前设置的主题颜色（供闪屏使用，此时 MainIPC 可能尚未初始化，直接读文件） */
async function getSplashThemeColors() {
  let themeId = 'light'
  try {
    if (fs.existsSync(getSettingsFile())) {
      const s = JSON.parse(fs.readFileSync(getSettingsFile(), 'utf-8'))
      if (s.themeId) themeId = s.themeId
    }
  } catch { /* 忽略 */ }

  let colors = {
    background: '#F4F5F8',
    surfaceAlt: '#EDEFF4',
    border: '#D6DAE3',
    text: '#1E2028',
    textMuted: '#5A6070',
    accent: '#3A78E0'
  }

  const themeFile = path.join(getLauncherRoot(), 'themes', themeId + '.yml')
  try {
    let ymlText = ''
    if (fs.existsSync(themeFile)) {
      ymlText = fs.readFileSync(themeFile, 'utf-8')
    } else {
      const { BUILTIN_THEMES } = await import('./services/BuiltinThemes.js')
      const builtin = BUILTIN_THEMES.find((t) => t.id === themeId)
      if (builtin) ymlText = builtin.content
    }
    if (ymlText) {
      const { parseYaml } = await import('./services/Yaml.js')
      const parsed = parseYaml(ymlText)
      if (parsed && parsed.colors) {
        for (const k of Object.keys(colors)) {
          if (parsed.colors[k]) colors[k] = parsed.colors[k].trim()
        }
      }
    }
  } catch { /* 忽略 */ }

  const hex = colors.background.replace('#', '')
  const n = parseInt(hex, 16)
  const lum = ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114
  colors.shadow = lum > 128 ? 'rgba(0, 0, 0, 0.15)' : 'rgba(0, 0, 0, 0.6)'

  return colors
}

async function createSplashWindow() {
  const themeColors = await getSplashThemeColors()
  
  splashWindow = new BrowserWindow({
    width: 420,
    height: 280,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  })

  splashWindow.loadFile(path.join(__dirname, 'splash.html'), {
    query: { theme: JSON.stringify(themeColors) }
  })

  splashWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashShownAt = Date.now()
      splashWindow.show()
    }
  })

  splashWindow.on('closed', () => {
    splashWindow = null
  })
}

// 主窗口就绪后切换：先显示主窗口，再关闭启动画面，避免出现零窗口导致应用退出
function revealMainWindow() {
  if (mainRevealed) return
  mainRevealed = true

  const elapsed = splashShownAt ? Date.now() - splashShownAt : SPLASH_MIN_MS
  const wait = Math.max(0, SPLASH_MIN_MS - elapsed)

  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show()
      mainWindow.focus()
    }
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close()
    }
  }, wait)
}

/* ---------------- 圆角窗口形状 ----------------
 * Windows 的 DWM 只给无边框窗口一个固定约 8px 的圆角，
 * 应用里想要更大的 Apple 风格圆角（18~26px）时，
 * CSS 画的大圆角会被系统的小圆角切出一个明显的「台阶」。
 * 这里改用 setShape 逐行描述一个圆角矩形，让窗口形状与 CSS 圆角完全一致，
 * 同时保证窗口外的像素真的不绘制（圆角处是透明的，不是被裁掉的色块）。 */
const WINDOW_SHAPE_RADIUS = 26

function buildRoundedShape(width, height, radius) {
  const r = Math.max(0, Math.min(radius, Math.floor(Math.min(width, height) / 2)))
  if (!r) return []
  const rects = []
  for (let y = 0; y < height; y++) {
    let inset = 0
    if (y < r) {
      const dy = y + 0.5 - r
      inset = r - Math.sqrt(Math.max(0, r * r - dy * dy))
    } else if (y > height - r - 1) {
      const dy = y + 0.5 - (height - r)
      inset = r - Math.sqrt(Math.max(0, r * r - dy * dy))
    }
    const x0 = Math.round(inset)
    rects.push({ x: x0, y, width: Math.max(1, width - x0 * 2), height: 1 })
  }
  return rects
}

/** 让原生窗口形状跟随 CSS 圆角；最大化时恢复矩形，避免被裁掉边。 */
function syncWindowShape() {
  const w = mainWindow
  if (!w || w.isDestroyed()) return
  try {
    if (w.isMaximized() || w.isFullScreen()) {
      w.setShape([])
      return
    }
    const [width, height] = w.getSize()
    w.setShape(buildRoundedShape(width, height, WINDOW_SHAPE_RADIUS))
  } catch {
    /* 某些平台 / 旧版本不支持 setShape，退化为系统圆角 */
  }
}

/* 拖动缩放的每一帧都重算形状太浪费：等尺寸稳定再画一次 */
let shapeTimer = 0
function scheduleWindowShape() {
  clearTimeout(shapeTimer)
  shapeTimer = setTimeout(syncWindowShape, 80)
}

/* ---------------- 主窗口（对应原版无边框窗口 1280x840） ---------------- */
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1020,
    minHeight: 620,
    frame: false,
    // Windows 11 亚克力（桌面模糊）需要非透明窗口 + 完全透明底色，
    // transparent:true 时 DWM 会忽略背景材质，导致只能透桌面却不模糊。
    transparent: false,
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    // 系统圆角固定约 8px，与应用里更大的 Apple 风格圆角对不上（会切出「台阶」）。
    // 关掉系统圆角，改由 setShape（见 syncWindowShape）画出与 CSS 完全一致的圆角。
    roundedCorners: false,
    show: false,
    icon: path.join(__dirname, '../Assets/logo.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))

  mainWindow.once('ready-to-show', revealMainWindow)

  // 外部链接交给系统浏览器
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // 最大化状态变化通知渲染进程（用于切换标题栏按钮图标）
  const notifyMaximize = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send('window:maximized', mainWindow.isMaximized())
      } catch {
        /* 忽略 */
      }
    }
  }
  mainWindow.on('maximize', notifyMaximize)
  mainWindow.on('unmaximize', notifyMaximize)

  // 窗口形状（圆角）随尺寸变化重算：缩放 / 最大化 / 还原都要跟上
  mainWindow.on('resize', scheduleWindowShape)
  mainWindow.on('maximize', syncWindowShape)
  mainWindow.on('unmaximize', scheduleWindowShape)
  mainWindow.on('enter-full-screen', syncWindowShape)
  mainWindow.on('leave-full-screen', syncWindowShape)
  mainWindow.once('ready-to-show', () => {
    // 首帧先给一次，之后尺寸稳定再补一次，避免初始圆角被系统 8px 裁切
    syncWindowShape()
    setTimeout(syncWindowShape, 120)
  })

  mainWindow.on('closed', () => {
    clearTimeout(shapeTimer)
    mainWindow = null
  })

  // 把主窗口交给 IPC 层（半透明 / 任务栏进度需要）
  import('./services/MainIPC.js')
    .then((m) => m.MainIPC.setMainWindow(mainWindow))
    .catch(() => {})

  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools()
  }
}

/* ---------------- 窗口控制 ---------------- */
ipcMain.on('window:minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize()
})
ipcMain.on('window:close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close()
})

/* ---------------- 降级处理器（MainIPC 不可用时启用） ---------------- */
function getExeDirectory() {
  // 单文件便携版解压到临时目录，PORTABLE_EXECUTABLE_DIR 才是用户 exe 的真实位置
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR
  if (portableDir && portableDir.trim()) {
    return portableDir
  }
  return path.dirname(app.getPath('exe'))
}
function getLauncherRoot() {
  return path.join(getExeDirectory(), 'ZenithPC')
}
function getSettingsFile() {
  return path.join(getLauncherRoot(), 'zenithpc.json')
}

const defaultSettings = {
  configVersion: 1,
  playerName: 'Player',
  maxMemoryMb: 2048,
  javaPath: null,
  microsoftClientId: 'b26fdc83-5f17-42f4-aab6-83c5018ceb7e',
  minecraftRoot: path.join(getExeDirectory(), '.minecraft'),
  useMirror: true,
  versionIsolation: true,
  language: 'zh-CN',
  selectedVersionId: '',
  extraJvmArgs: [],
  memoryOptimizeOnLaunch: false,

  accountSource: 'offline',
  accountName: '',
  accountUuid: '',
  accountToken: '',
  accountClientToken: '',
  accountUserType: 'legacy',
  accountApiRoot: '',
  accountAvatarUrl: '',
  accountAvatarLocal: '',
  accountSkinUrl: '',
  offlineName: 'Player',
  offlineAvatarPath: '',
  yggdrasilApiRoot: 'https://littleskin.cn',
  microsoftAccount: null,
  littleSkinAccount: null,

  offlineSkinPath: '',
  offlineSkinModel: 'classic',
  skinLibrary: [],

  themeId: 'light',
  glassEffect: false,
  glassOpacity: 88,
  animSpeed: 1,
  backgroundImage: '',
  backgroundMusic: '',
  backgroundVideo: '',

  autoInstallJava: true,

  proxyEnabled: false,
  proxyUrl: '',
  proxyAutoDetect: true,

  aiErrorAnalysis: true,
  aiGuided: false,
  aiApiUrl: 'https://ai.yzzzzzzzz.cn/v1/chat/completions',
  aiApiKey: '',
  aiModel: 'agnes-2.5-flash'
}

function registerFallbackHandlers() {
  const win = () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null)

  ipcMain.handle('get-app-path', (_, name) => {
    try {
      return app.getPath(name || 'userData')
    } catch {
      return ''
    }
  })
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('game-paths:get-launcher-root', () => getLauncherRoot())
  ipcMain.handle('game-paths:get-minecraft-root', () => path.join(getExeDirectory(), '.minecraft'))

  ipcMain.handle('settings:load', () => {
    try {
      fs.mkdirSync(getLauncherRoot(), { recursive: true })
      if (!fs.existsSync(getSettingsFile())) {
        // 首次运行：落盘一份默认配置，便于用户查看/编辑
        fs.writeFileSync(getSettingsFile(), JSON.stringify(defaultSettings, null, 2))
        return { ...defaultSettings }
      }
      return { ...defaultSettings, ...JSON.parse(fs.readFileSync(getSettingsFile(), 'utf-8')) }
    } catch {
      return { ...defaultSettings }
    }
  })

  ipcMain.handle('settings:save', (_, settings) => {
    try {
      fs.mkdirSync(getLauncherRoot(), { recursive: true })
      // 与磁盘上已有配置合并，避免渲染进程未提交的字段（如账户 token）被覆盖丢失
      let existing = {}
      try {
        existing = JSON.parse(fs.readFileSync(getSettingsFile(), 'utf-8'))
      } catch {
        /* 文件不存在或损坏 */
      }
      const merged = { ...defaultSettings, ...existing, ...(settings || {}) }
      fs.writeFileSync(getSettingsFile(), JSON.stringify(merged, null, 2))
      return true
    } catch (e) {
      console.error('保存设置失败:', e)
      return false
    }
  })

  ipcMain.handle('dialog:open-directory', async () => {
    const r = await dialog.showOpenDialog(win() || undefined, { properties: ['openDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })

  ipcMain.handle('dialog:open-files', async (_, filters) => {
    const r = await dialog.showOpenDialog(win() || undefined, {
      properties: ['openFile', 'multiSelections'],
      filters: filters || [{ name: '所有文件', extensions: ['*'] }]
    })
    return r.canceled ? [] : r.filePaths
  })

  ipcMain.handle('dialog:open-image', async () => {
    const r = await dialog.showOpenDialog(win() || undefined, {
      properties: ['openFile'],
      filters: [{ name: '皮肤 / 图片', extensions: ['png', 'jpg', 'jpeg'] }]
    })
    return r.canceled ? null : r.filePaths[0]
  })

  ipcMain.handle('dialog:message', async (_, message, title = '提示') => {
    await dialog.showMessageBox(win() || undefined, { message, title })
  })

  ipcMain.handle('window:glass', (_, alpha) => {
    const w = win()
    const v = Number(alpha)
    const target = Number.isFinite(v) ? Math.min(1, Math.max(0.2, v)) : 1
    try {
      w?.setOpacity(target)
    } catch {
      /* 忽略 */
    }
    return target
  })

  // 系统磨砂材质（Windows 11 亚克力）；不支持时返回 false，由渲染层回退
  ipcMain.handle('window:material', (_, name) => {
    const w = win()
    if (!w) return false
    try {
      if (name === 'acrylic') {
        // 亚克力需要窗口底色完全透明才能透出来
        w.setBackgroundColor('#00000000')
        w.setBackgroundMaterial('acrylic')
      } else {
        w.setBackgroundMaterial('none')
        w.setBackgroundColor('#F4F5F8')
      }
      return name === 'acrylic'
    } catch {
      try {
        w.setBackgroundColor('#F4F5F8')
      } catch {
        /* 忽略 */
      }
      return false
    }
  })

  ipcMain.handle('window:accent', (_, color) => color)

  ipcMain.handle('window:taskbar-progress', (_, value) => {
    const w = win()
    if (!w) return false
    try {
      const v = Number(value)
      w.setProgressBar(!Number.isFinite(v) || v < 0 ? -1 : Math.min(1, Math.max(0, v)))
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle('window:toggle-maximize', () => {
    const w = win()
    if (!w) return false
    if (w.isMaximized()) w.unmaximize()
    else w.maximize()
    return w.isMaximized()
  })

  ipcMain.handle('window:is-maximized', () => !!win()?.isMaximized())

  ipcMain.handle('app:open-path', async (_, target) =>
    target ? await shell.openPath(String(target)).then((e) => !e) : false
  )
  ipcMain.handle('app:show-in-folder', (_, target) => {
    if (target) shell.showItemInFolder(String(target))
    return !!target
  })
  ipcMain.handle('app:open-external', async (_, url) => {
    if (url) await shell.openExternal(String(url))
    return !!url
  })

  // 皮肤 / AI / 安装相关：降级模式下返回可读错误而不是崩溃
  const notReady = (feature) => async () => ({
    success: false,
    error: `后端服务未就绪（${feature}），请重启启动器后重试`,
    items: []
  })
  ipcMain.handle('versions:install', notReady('安装版本'))
  ipcMain.handle('java:ensure', notReady('安装 Java'))
  ipcMain.handle('skins:list', notReady('皮肤库'))
  ipcMain.handle('skins:texture', notReady('皮肤详情'))
  ipcMain.handle('skins:download', notReady('皮肤下载'))
  ipcMain.handle('skins:random', notReady('随机皮肤'))
  ipcMain.handle('skins:import', notReady('导入皮肤'))
  ipcMain.handle('skins:local', async () => [])
  ipcMain.handle('skins:remove', async () => false)
  ipcMain.handle('ai:analyze', notReady('AI 解读'))
  ipcMain.handle('launch:game', notReady('启动游戏'))
  ipcMain.handle('launch:stop', async () => ({ success: true, alreadyStopped: true }))
  ipcMain.handle('launch:is-running', async () => ({ running: false }))
  ipcMain.handle('versions:get-manifest', notReady('版本清单'))
  ipcMain.handle('versions:get-detail', notReady('版本详情'))
  ipcMain.handle('versions:get-installed', async () => [])
  ipcMain.handle('downloads:download', notReady('下载'))
  ipcMain.handle('downloads:tasks', async () => [])
  ipcMain.handle('java:detect', async () => [])
  ipcMain.handle('java:find-suitable', async () => null)
  ipcMain.handle('proxy:get', async () => ({ enabled: false, url: '', autoDetect: true, systemProxy: '', active: '' }))
  ipcMain.handle('proxy:set', async () => ({ applied: false, url: '' }))
  ipcMain.handle('proxy:test', async () => ({ ok: false, ms: 0, error: '后端服务未就绪' }))
  ipcMain.handle('tts:speak', async () => ({ success: false, error: '后端服务未就绪' }))
  ipcMain.handle('tts:voices', async () => [])
  ipcMain.handle('ai:chat', async () => ({ success: false, error: '后端服务未就绪' }))
  ipcMain.handle('ai:image', async () => ({ success: false, error: '后端服务未就绪' }))

  ipcMain.on('log', (_, level, message) => {
    console[level === 'error' ? 'error' : 'log'](`[ZenithPC] ${message}`)
  })
}

/* ---------------- 应用启动 ---------------- */
// 设置 AppUserModelId，让 Windows 任务栏正确显示本应用图标
// （否则任务栏会显示 Electron 默认图标，而不是 Assets/logo.ico）
app.setAppUserModelId('com.zenithpc.launcher')

app.whenReady().then(async () => {
  // 便携版：启动即在 exe 同级创建两个目录
  // ZenithPC（启动器配置/运行库）与 .minecraft（游戏文件）
  try {
    const { default: GamePaths } = await import('./services/GamePaths.js')
    GamePaths.ensureBaseDirectories()
  } catch (e) {
    try {
      fs.mkdirSync(getLauncherRoot(), { recursive: true })
      fs.mkdirSync(path.join(getExeDirectory(), '.minecraft'), { recursive: true })
    } catch {
      /* 目录创建失败不阻塞启动 */
    }
  }

  await createSplashWindow()
  createMainWindow()

  // 兜底：若 ready-to-show 始终未触发，也不能把启动画面永远留在屏幕上
  setTimeout(revealMainWindow, 12000)

  // 接通完整后端（版本 / 下载 / 账户 / 皮肤 / 启动）
  try {
    const { MainIPC } = await import('./services/MainIPC.js')
    await MainIPC.init()
    MainIPC.setupHandlers(ipcMain)
    MainIPC.setMainWindow(mainWindow)
    console.log('[ZenithPC] 后端服务已就绪')
  } catch (e) {
    console.error('[ZenithPC] 后端服务初始化失败，启用内置降级处理器：', e)
    registerFallbackHandlers()
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

let isQuitting = false
app.on('before-quit', async (event) => {
  if (isQuitting) return
  event.preventDefault()
  isQuitting = true
  try {
    const { MainIPC } = await import('./services/MainIPC.js')
    if (MainIPC && MainIPC.settings) {
      await MainIPC.settings.save()
    }
  } catch {
    /* 忽略 */
  }
  app.quit()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
