/**
 * 内置主题
 *
 * 每个主题以 yml 文本形式内置；首次启动时会写入
 * `{exe目录}/ZenithPC/themes/<id>.yml`，用户可直接复制修改，
 * 做成自己的主题（自制主题）。
 *
 * 主题文件字段说明：
 *   id            主题唯一标识（建议与文件名一致）
 *   name          中文名称
 *   nameEn        英文名称
 *   author        作者
 *   version       主题格式版本
 *   colors        颜色
 *     accent        控件强调色（按钮 / 选中 / 进度条 / 焦点环）
 *     background    窗口背景色
 *     surface       卡片 / 面板背景色
 *     surfaceAlt    次级面板背景色
 *     border        边框颜色
 *     text          主文字颜色
 *     textMuted     次要文字颜色
 *   window        窗口样式
 *     glass         是否启用窗口半透明（可看到桌面）
 *     opacity       半透明不透明度（30 ~ 100）
 */

const DARK = {
  background: '#1B1C22',
  surface: '#25262E',
  surfaceAlt: '#2E2F39',
  border: '#3A3B47',
  text: '#EDEDF2',
  textMuted: '#9AA0AE'
}

function darkTheme(id, name, nameEn, accent, extra = {}) {
  return `# ZenithPC 主题：${name}
id: ${id}
name: ${name}
nameEn: ${nameEn}
author: ZenithPC
version: 1

colors:
  accent: "${accent}"
  background: "${extra.background || DARK.background}"
  surface: "${extra.surface || DARK.surface}"
  surfaceAlt: "${extra.surfaceAlt || DARK.surfaceAlt}"
  border: "${extra.border || DARK.border}"
  text: "${extra.text || DARK.text}"
  textMuted: "${extra.textMuted || DARK.textMuted}"

window:
  glass: ${extra.glass ? 'true' : 'false'}
  opacity: ${extra.opacity || 88}
`
}

export const BUILTIN_THEMES = [
  { id: 'blue', content: darkTheme('blue', '默认蓝', 'Zenith Blue', '#4C8BF5') },
  { id: 'purple', content: darkTheme('purple', '紫罗兰', 'Violet', '#9A6BF5', { background: '#1C1A26', surface: '#262233', surfaceAlt: '#2F2A40' }) },
  { id: 'green', content: darkTheme('green', '森林绿', 'Forest', '#3FB950', { background: '#16211A', surface: '#1E2C23', surfaceAlt: '#26362C' }) },
  { id: 'red', content: darkTheme('red', '烈焰红', 'Flame', '#F5544C', { background: '#251A1B', surface: '#312224', surfaceAlt: '#3C2A2C' }) },
  { id: 'orange', content: darkTheme('orange', '落日橙', 'Sunset', '#F59A4C', { background: '#241E17', surface: '#2F2820', surfaceAlt: '#3A3227' }) },
  { id: 'cyan', content: darkTheme('cyan', '天空青', 'Sky', '#4CD3F5', { background: '#14212A', surface: '#1C2C37', surfaceAlt: '#243744' }) },
  { id: 'pink', content: darkTheme('pink', '樱花粉', 'Sakura', '#F54C9A', { background: '#251A22', surface: '#31222C', surfaceAlt: '#3C2A36' }) },
  { id: 'gray', content: darkTheme('gray', '石墨灰', 'Graphite', '#8A8F99', { background: '#1C1D20', surface: '#26272B', surfaceAlt: '#2F3035' }) },
  { id: 'glass', content: darkTheme('glass', '玻璃蓝', 'Glass Blue', '#4C8BF5', { glass: true, opacity: 82 }) },
  {
    id: 'light',
    content: `# ZenithPC 主题：明亮白
id: light
name: 明亮白
nameEn: Light
author: ZenithPC
version: 1

colors:
  accent: "#3A78E0"
  background: "#F4F5F8"
  surface: "#FFFFFF"
  surfaceAlt: "#EDEFF4"
  border: "#D6DAE3"
  text: "#1E2028"
  textMuted: "#5A6070"

window:
  glass: false
  opacity: 88
`
  },
  // 液态玻璃固定在最后：它是特效主题，放在列表末尾避免误选
  {
    id: 'liquid',
    content: `# ZenithPC 主题：液态玻璃
id: liquid
name: 液态玻璃
nameEn: Liquid Glass
author: ZenithPC
version: 1

colors:
  accent: "#3D7BFF"
  background: "#0C1120"
  surface: "#161E33"
  surfaceAlt: "#1E2942"
  border: "#5A6B90"
  text: "#F4F8FF"
  textMuted: "#AAB8D4"

window:
  glass: true
  opacity: 100
  effect: liquid
`
  }
]

export default BUILTIN_THEMES
