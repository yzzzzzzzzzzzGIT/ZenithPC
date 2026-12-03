import path from 'path'
import fs from 'fs'
import { GamePaths } from './GamePaths.js'
import { parseYaml } from './Yaml.js'
import { BUILTIN_THEMES } from './BuiltinThemes.js'

/** 主题缺省颜色（与 launcher.css 的默认值保持一致） */
export const DEFAULT_COLORS = {
  accent: '#4C8BF5',
  background: '#1B1C22',
  surface: '#25262E',
  surfaceAlt: '#2E2F39',
  border: '#3A3B47',
  text: '#EDEDF2',
  textMuted: '#9AA0AE'
}

/**
 * 主题服务
 *
 * 主题目录：`{exe目录}/ZenithPC/themes`
 * 首次运行会把内置主题写成 yml 文件，用户可直接编辑或新增自己的 yml 主题，
 * 启动器每次打开（或点击“刷新主题”）时都会重新扫描该目录。
 */
export class ThemeService {
  /** 主题目录 */
  static get ThemesDir() {
    return path.join(GamePaths.LauncherRoot, 'themes')
  }

  /** 确保主题目录存在，并补齐缺失的内置主题 */
  static ensureBuiltinThemes() {
    const dir = this.ThemesDir
    try {
      fs.mkdirSync(dir, { recursive: true })
      for (const theme of BUILTIN_THEMES) {
        const file = path.join(dir, `${theme.id}.yml`)
        if (!fs.existsSync(file)) {
          fs.writeFileSync(file, theme.content, 'utf-8')
        }
      }
    } catch {
      /* 目录创建失败时忽略，list() 会回退到内置主题 */
    }
  }

  /** 扫描主题目录，返回全部可用主题 */
  static list() {
    this.ensureBuiltinThemes()
    const dir = this.ThemesDir
    const themes = []
    let entries = []
    try {
      entries = fs.readdirSync(dir)
    } catch {
      entries = []
    }

    for (const name of entries) {
      if (!/\.ya?ml$/i.test(name)) continue
      try {
        const text = fs.readFileSync(path.join(dir, name), 'utf-8')
        const parsed = parseYaml(text)
        themes.push(this.normalize(parsed, name.replace(/\.ya?ml$/i, '')))
      } catch {
        /* 跳过损坏 / 无法解析的主题文件 */
      }
    }

    // 目录不可用时（例如权限问题）至少保证内置主题可用
    if (!themes.length) {
      for (const theme of BUILTIN_THEMES) {
        themes.push(this.normalize(parseYaml(theme.content), theme.id))
      }
    }

    // 内置主题固定排在前面，其余按名称排序
    const order = BUILTIN_THEMES.map((t) => t.id)
    themes.sort((a, b) => {
      const ia = order.indexOf(a.id)
      const ib = order.indexOf(b.id)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return String(a.name).localeCompare(String(b.name))
    })
    return themes
  }

  /** 按 id 取主题 */
  static get(id) {
    return this.list().find((t) => t.id === id) || null
  }

  /** 把解析结果补全成完整主题对象 */
  static normalize(raw, fallbackId = 'custom') {
    const src = raw && typeof raw === 'object' ? raw : {}
    const colors = src.colors && typeof src.colors === 'object' ? src.colors : {}
    const win = src.window && typeof src.window === 'object' ? src.window : {}
    const pick = (value, fallback) =>
      typeof value === 'string' && value.trim() ? value.trim() : fallback

    return {
      id: pick(src.id, fallbackId),
      name: pick(src.name, fallbackId),
      nameEn: pick(src.nameEn, ''),
      author: pick(src.author, ''),
      version: Number.isFinite(Number(src.version)) ? Number(src.version) : 1,
      colors: {
        accent: pick(colors.accent, DEFAULT_COLORS.accent),
        background: pick(colors.background, DEFAULT_COLORS.background),
        surface: pick(colors.surface, DEFAULT_COLORS.surface),
        surfaceAlt: pick(colors.surfaceAlt, DEFAULT_COLORS.surfaceAlt),
        border: pick(colors.border, DEFAULT_COLORS.border),
        text: pick(colors.text, DEFAULT_COLORS.text),
        textMuted: pick(colors.textMuted, DEFAULT_COLORS.textMuted)
      },
      window: {
        glass: win.glass === true || win.glass === 'true',
        opacity: Number.isFinite(Number(win.opacity))
          ? Math.min(100, Math.max(30, Number(win.opacity)))
          : 88,
        // 主题质感：liquid = 液态玻璃（高模糊、玻璃高光、光泽渐变）
        effect: pick(win.effect, 'solid')
      }
    }
  }
}

export default ThemeService
