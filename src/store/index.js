import { reactive } from 'vue'
import { setLocale } from '../i18n.js'

const api = () => window.electronAPI

/** 默认主题 id */
export const DEFAULT_THEME_ID = 'light'

/**
 * 兜底主题：当主题文件尚未加载（或读取失败）时使用，
 * 数值与 electron/services/ThemeService.js 的 DEFAULT_COLORS 保持一致。
 */
export const FALLBACK_THEME = {
  id: DEFAULT_THEME_ID,
  name: '明亮白',
  nameEn: 'Light',
  author: 'ZenithPC',
  colors: {
    accent: '#3A78E0',
    background: '#F4F5F8',
    surface: '#FFFFFF',
    surfaceAlt: '#EDEFF4',
    border: '#D6DAE3',
    text: '#1E2028',
    textMuted: '#5A6070'
  },
  window: { glass: false, opacity: 88 }
}

/** 可选语言 */
export const LANGUAGES = [
  { id: 'zh-CN', name: '简体中文' },
  { id: 'en-US', name: 'English' }
]

export const store = reactive({
  ready: false,
  settings: {
    configVersion: 1,
    playerName: 'Player',
    maxMemoryMb: 2048,
    javaPath: null,
    microsoftClientId: 'b26fdc83-5f17-42f4-aab6-83c5018ceb7e',
    minecraftRoot: '',
    useMirror: true,
    versionIsolation: true,
    /* 界面语言：默认中文 */
    language: 'zh-CN',
    /* 当前选中的版本（持久化） */
    selectedVersionId: '',
    /* 附加 JVM 参数 */
    extraJvmArgs: [],
    /* 启动前自动内存优化（需管理员权限） */
    memoryOptimizeOnLaunch: false,
    accountSource: 'offline',
    offlineName: 'Player',
    offlineAvatarPath: '',
    /* 离线皮肤 */
    offlineSkinPath: '',
    offlineSkinModel: 'classic',
    skinLibrary: [],
    accountName: '',
    accountAvatarUrl: '',
    accountAvatarLocal: '',
    accountSkinUrl: '',
    yggdrasilApiRoot: 'https://littleskin.cn/api/yggdrasil',
    themeId: DEFAULT_THEME_ID,
    glassEffect: false,
    glassOpacity: 88,
    animSpeed: 1,
    /* 右下角下载坞渲染路径：portal（独立层，默认）/ inline（窗口内） */
    dockRenderPath: 'portal',
    /* OLED 纯黑模式：降低功耗、提升对比度 */
    oledMode: false,
    /* 自定义强调色（覆盖主题强调色，空串表示跟随主题） */
    accentOverride: '',
    backgroundImage: '',
    backgroundMusic: '',
    backgroundVideo: '',
    /* Java 缺失时自动下载安装 */
    autoInstallJava: true,
    /* AI 助手引导是否已播放 */
    aiGuided: false,
    /* 启动失败时 AI 解读 */
    aiErrorAnalysis: true,
    aiApiUrl: 'https://ai.yzzzzzzzz.cn/v1/chat/completions',
    aiApiKey: '',
    aiModel: 'agnes-2.5-flash'
  },
  account: {
    playerName: '',
    source: 'offline',
    avatarUrl: '',
    avatarLocalPath: '',
    skinUrl: ''
  },
  downloadTasks: [],
  /** 从主题目录（yml）加载的主题列表 */
  themes: [],
  versions: [],
  selectedVersionId: null,
  /* 启动状态（供多面板共享） */
  launch: {
    running: false,
    progress: 0,
    stageIndex: 0,
    stage: '',
    message: ''
  }
})

export function accountLabel(source) {
  if (source === 'microsoft') return 'Microsoft 正版账户'
  if (source === 'littleskin') return 'LittleSkin 账户'
  return '离线账户'
}

export function syncAccountFromSettings() {
  const s = store.settings
  const online = s.accountSource && s.accountSource !== 'offline'
  store.account = {
    playerName: (online ? s.accountName : s.offlineName) || s.playerName || 'Player',
    source: s.accountSource || 'offline',
    avatarUrl: s.accountAvatarUrl || '',
    avatarLocalPath: s.accountAvatarLocal || s.offlineAvatarPath || '',
    skinUrl: s.accountSkinUrl || ''
  }
}

export async function loadSettings() {
  if (!api()) {
    store.ready = true
    return
  }
  try {
    const loaded = await api().loadSettings()
    if (loaded) Object.assign(store.settings, loaded)
  } catch (e) {
    console.error('加载设置失败', e)
  }
  if (store.settings.selectedVersionId) store.selectedVersionId = store.settings.selectedVersionId
  syncAccountFromSettings()
  setLocale(store.settings.language)
  store.ready = true}

export async function persistSettings(patch) {
  const prevThemeId = store.settings.themeId
  Object.assign(store.settings, patch)
  // 同步当前选中版本，随设置一起持久化
  if (store.selectedVersionId) store.settings.selectedVersionId = store.selectedVersionId
  if (patch && patch.language) setLocale(patch.language)
  syncAccountFromSettings()
  // 只在「真的换主题」时才套用主题默认的窗口样式。
  // 之前每次保存设置都调 applyTheme，会把它里面
  // settings.glassEffect / glassOpacity = 主题默认值 的赋值一起执行，
  // 用户刚打开的（或刚关掉的）半透明开关下一次保存就被打回主题默认值。
  if (store.settings.themeId !== prevThemeId) {
    applyTheme(store.settings.themeId)
  } else {
    applyWindowChrome()
  }
  if (!api()) return true
  try {
    // 注意：store.settings 是 Vue 的 reactive 代理，其嵌套的数组 / 对象
    // （extraJvmArgs、skinLibrary、microsoftAccount 等）同样是 Proxy。
    // Electron 的 IPC 序列化基于结构化克隆算法，无法克隆 Proxy 会抛
    // DataCloneError（"An object could not be cloned"），导致保存失败。
    // 因此发送前必须先深拷贝成纯对象。
    return await api().saveSettings(toPlain(store.settings))
  } catch (e) {
    console.error('保存设置失败', e)
    return false
  }
}

/**
 * 深拷贝为纯对象 / 纯数组，剥离 Vue reactive 代理。
 * Electron IPC 的结构化克隆不支持 Proxy，必须先还原成普通对象。
 */
export function toPlain(value) {
  if (value === undefined) return undefined
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return value
  }
}

/* ================= 主题（yml） ================= */

/** 从主题目录加载全部主题（yml），失败时回退到内置兜底主题 */
export async function loadThemes() {
  if (!api()?.listThemes) {
    store.themes = [FALLBACK_THEME]
    return store.themes
  }
  try {
    const list = await api().listThemes()
    store.themes = Array.isArray(list) && list.length ? list : [FALLBACK_THEME]
  } catch (e) {
    console.error('加载主题失败', e)
    store.themes = [FALLBACK_THEME]
  }
  return store.themes
}

/** 按 id 查找主题；找不到时回退到默认主题 / 第一个主题 */
export function findTheme(themeId) {
  const list = store.themes || []
  return (
    list.find((t) => t.id === themeId) ||
    list.find((t) => t.id === DEFAULT_THEME_ID) ||
    list[0] ||
    FALLBACK_THEME
  )
}

/** 当前背景图的平均亮度（0~1），用于自适应遮罩与控件不透明度 */
let bgLuminance = 0.5

/** 由 App.vue 在背景图变化时测量后写入；越亮 → 遮罩越深、控件越实 */
export function setBackgroundLuminance(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return
  const next = Math.min(1, Math.max(0, n))
  if (Math.abs(next - bgLuminance) < 0.01) return
  bgLuminance = next
  applyWindowChrome()
}

/**
 * 应用主题：把主题里的颜色写入 CSS 变量，并按主题的 window 段设置窗口样式。
 * 覆盖控件强调色、背景色、面板色、边框、文字色以及窗口半透明，
 * 因此换主题会同时改变控件颜色、背景颜色与窗口样式。
 * @param {string|object} themeOrId 主题 id 或主题对象
 */
export function applyTheme(themeOrId) {
  const theme = typeof themeOrId === 'object' && themeOrId ? themeOrId : findTheme(themeOrId)
  if (!theme) return
  const root = document.documentElement
  const c = theme.colors || FALLBACK_THEME.colors

  // 强调色（控件）
  const accent = hexToRgb(c.accent)
  root.style.setProperty('--accent', c.accent)
  root.style.setProperty('--accent-hover', shadeHex(c.accent, 16))
  root.style.setProperty('--accent-rgb', `${accent.r}, ${accent.g}, ${accent.b}`)
  root.style.setProperty('--accent-soft', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.16)`)
  root.style.setProperty('--accent-line', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.45)`)
  root.style.setProperty('--accent-glow', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.35)`)
  // 强调色上的文字：浅色强调色用深色字，深色强调色用白字
  const lum = (0.299 * accent.r + 0.587 * accent.g + 0.114 * accent.b) / 255
  root.style.setProperty('--on-accent', lum > 0.62 ? '#1A1C22' : '#ffffff')

  // 背景 / 面板 / 边框 / 悬停派生色
  setRgbVar(root, '--bg-rgb', c.background)
  setRgbVar(root, '--surface-rgb', c.surface)
  setRgbVar(root, '--surface-alt-rgb', c.surfaceAlt)
  setRgbVar(root, '--border-rgb', c.border)
  setRgbVar(root, '--border-hover-rgb', shadeHex(c.border, 16))
  setRgbVar(root, '--hover-rgb', shadeHex(c.surface, 8))
  setRgbVar(root, '--btn-hover-rgb', shadeHex(c.surfaceAlt, 6))
  setRgbVar(root, '--btn-pressed-rgb', shadeHex(c.surface, -8))
  root.style.setProperty('--text', c.text)
  root.style.setProperty('--text-muted', c.textMuted)

  // 卡片阴影随底色明暗自适应：
  // 浅色主题上黑色光晕会变成一圈"脏边"，所以亮主题几乎不给阴影，
  // 只留一点点让卡片浮起来；深色主题才用明显的阴影。
  const bg = hexToRgb(c.background)
  const bgLum = (0.299 * bg.r + 0.587 * bg.g + 0.114 * bg.b) / 255
  const shadowAlpha = Math.max(0.04, Math.min(0.32, (1 - bgLum) * 0.34))
  root.style.setProperty('--card-shadow', `0 1px 3px rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`)
  root.classList.toggle('light-ui', bgLum > 0.62)

  // 窗口样式随主题
  store.settings.glassEffect = !!(theme.window && theme.window.glass)
  store.settings.glassOpacity = (theme.window && theme.window.opacity) || 88
  // 主题质感（liquid = 液态玻璃），由 CSS 的 html.liquid-mode 接管
  root.dataset.themeEffect = (theme.window && theme.window.effect) || 'solid'
  applyWindowChrome()

  // 个性化覆盖：OLED 纯黑 + 自定义强调色（需在主题之后应用）
  applyOledMode()
  applyAccentOverride()
}

/**
 * OLED 纯黑模式：把背景/面板压到接近纯黑，减少 OLED 屏幕功耗并提高对比度。
 * 关闭时回到主题自身的背景色。
 */
export function applyOledMode() {
  const root = document.documentElement
  if (store.settings.oledMode) {
    root.style.setProperty('--bg-rgb', '0, 0, 0')
    root.style.setProperty('--surface-rgb', '7, 7, 9')
    root.style.setProperty('--surface-alt-rgb', '13, 13, 17')
    root.style.setProperty('--border-rgb', '30, 30, 36')
    root.classList.add('oled')
  } else {
    root.classList.remove('oled')
    const theme = findTheme(store.settings.themeId)
    const c = (theme && theme.colors) || FALLBACK_THEME.colors
    setRgbVar(root, '--bg-rgb', c.background)
    setRgbVar(root, '--surface-rgb', c.surface)
    setRgbVar(root, '--surface-alt-rgb', c.surfaceAlt)
    setRgbVar(root, '--border-rgb', c.border)
  }
}

/** 自定义强调色覆盖（为空则回退到主题强调色） */
export function applyAccentOverride() {
  const root = document.documentElement
  const hex = store.settings.accentOverride
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    if (!hex) {
      const theme = findTheme(store.settings.themeId)
      const c = (theme && theme.colors) || FALLBACK_THEME.colors
      const accent = hexToRgb(c.accent)
      root.style.setProperty('--accent', c.accent)
      root.style.setProperty('--accent-hover', shadeHex(c.accent, 16))
      root.style.setProperty('--accent-rgb', `${accent.r}, ${accent.g}, ${accent.b}`)
      root.style.setProperty('--accent-soft', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.16)`)
      root.style.setProperty('--accent-line', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.45)`)
      root.style.setProperty('--accent-glow', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.35)`)
      const lum0 = (0.299 * accent.r + 0.587 * accent.g + 0.114 * accent.b) / 255
      root.style.setProperty('--on-accent', lum0 > 0.62 ? '#1A1C22' : '#ffffff')
    }
    return
  }
  const accent = hexToRgb(hex)
  root.style.setProperty('--accent', hex)
  root.style.setProperty('--accent-hover', shadeHex(hex, 16))
  root.style.setProperty('--accent-rgb', `${accent.r}, ${accent.g}, ${accent.b}`)
  root.style.setProperty('--accent-soft', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.16)`)
  root.style.setProperty('--accent-line', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.45)`)
  root.style.setProperty('--accent-glow', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.35)`)
  const lum = (0.299 * accent.r + 0.587 * accent.g + 0.114 * accent.b) / 255
  root.style.setProperty('--on-accent', lum > 0.62 ? '#1A1C22' : '#ffffff')
}

/* ================= 窗口外观（半透明 / 背景媒体） ================= */

/**
 * 统一处理窗口外观：
 * 1) 设置了背景图片/视频 -> 全部控件自动变半透明（媒体可见，不再被实心色块遮挡）
 * 2) 主题启用了窗口半透明 -> 通过原生窗口透明度让桌面透出来
 * 3) 背景媒体模式下自动加一层暗色遮罩保证文字可读
 *
 * 窗口样式（是否半透明、不透明度）由当前主题的 window 段决定，
 * 在 applyTheme() 中写入 store.settings.glassEffect / glassOpacity。
 */
export function applyWindowChrome() {
  const s = store.settings
  const root = document.documentElement
  const hasMedia = !!(s.backgroundImage || s.backgroundVideo)
  const glassOn = !!s.glassEffect
  const ratio = clampGlassOpacity(s.glassOpacity)

  root.classList.toggle('media-mode', hasMedia)
  root.classList.toggle('glass-mode', glassOn)
  root.classList.toggle('liquid-mode', root.dataset.themeEffect === 'liquid')

  // 过渡动画速度倍率（个人化里可调，0.5× ~ 1.6×）
  root.style.setProperty('--anim-scale', String(clampAnimSpeed(s.animSpeed)))

  // 控件透明度：有背景媒体时降到 30%；开启磨砂玻璃时也让控件半透明，
  // 否则实心底色会把磨砂层完全盖住，看不到玻璃效果。
  // 背景图越亮，控件越实，避免浅色壁纸下文字看不清。
  let uiAlpha = hasMedia ? 0.3 + 0.5 * bgLuminance : 1
  if (glassOn && !hasMedia) uiAlpha = Math.min(uiAlpha, 0.35 + 0.5 * ratio)
  // 液态玻璃：面板内的次级区块（账号条、按钮、输入框等）半透明，避免卡片里一块块实心
  if (root.dataset.themeEffect === 'liquid' && !hasMedia) uiAlpha = Math.min(uiAlpha, 0.45)
  root.style.setProperty('--ui-alpha', String(uiAlpha))

  // 背景遮罩强度随壁纸亮度自适应（亮图加深、暗图几乎不加）
  root.style.setProperty('--bg-scrim-a', bgLuminance.toFixed(3))

  let winAlpha = glassOn ? ratio : 1
  root.style.setProperty('--win-alpha', String(winAlpha))

  // 优先走 Windows 11 系统亚克力（桌面被系统真实模糊）；
  // 不支持时回退到「整窗半透明 + 卡片 backdrop-filter 磨砂」。
  const apply = (supported) => {
    const frost = glassOn && !!supported
    const liquid = root.dataset.themeEffect === 'liquid'
    root.classList.toggle('frost-mode', frost)
    // 液态玻璃：内容保持清晰，窗口底色约 80% 透明，
    // 让系统亚克力把桌面模糊成毛玻璃透进来（侧栏右侧的留白也一并磨砂化）。
    const cssAlpha = frost ? (liquid ? 0.12 + 0.10 * ratio : 1) : winAlpha
    root.style.setProperty('--win-alpha', String(cssAlpha))
    try {
      window.electronAPI?.setWindowGlass?.(frost ? 1 : winAlpha)
    } catch {
      /* 忽略 */
    }
  }
  try {
    const res = window.electronAPI?.setWindowMaterial?.(glassOn ? 'acrylic' : 'none')
    if (res && typeof res.then === 'function') {
      res.then(apply).catch(() => apply(false))
    } else {
      apply(!!res)
    }
  } catch {
    apply(false)
  }
}

/** 把过渡动画速度夹取到 0.5 ~ 1.6 倍，默认 1 倍 */
export function clampAnimSpeed(raw) {
  const v = Number(raw)
  const speed = Number.isFinite(v) ? Math.min(1.6, Math.max(0.5, v)) : 1
  return speed
}

/** 把玻璃不透明度夹取到合法区间（30% ~ 100%），默认 88% */
export function clampGlassOpacity(raw) {
  const v = Number(raw)
  const pct = Number.isFinite(v) ? Math.min(100, Math.max(30, v)) : 88
  return pct / 100
}

/* ================= 工具 ================= */

/** #RRGGBB -> { r, g, b }，无法解析时回退到默认深色 */
function hexToRgb(hex) {
  let s = String(hex || '').trim().replace('#', '')
  if (s.length === 3) s = s.split('').map((ch) => ch + ch).join('')
  if (!/^[0-9a-fA-F]{6}$/.test(s)) s = '1B1C22'
  const n = parseInt(s, 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

/** 在颜色基础上整体加减亮度，返回 #RRGGBB */
function shadeHex(hex, amount) {
  const { r, g, b } = hexToRgb(hex)
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)))
  const to2 = (v) => clamp(v).toString(16).padStart(2, '0')
  return `#${to2(r + amount)}${to2(g + amount)}${to2(b + amount)}`
}

/** 把颜色写成 `r, g, b` 形式供 rgba() 使用 */
function setRgbVar(root, name, hex) {
  const { r, g, b } = hexToRgb(hex)
  root.style.setProperty(name, `${r}, ${g}, ${b}`)
}
