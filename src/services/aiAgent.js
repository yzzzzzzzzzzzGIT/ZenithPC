import { store } from '../store/index.js'

/**
 * AI Agent 动作执行器（渲染层）
 *
 * 主进程的 AI 通过 ai:agent-action 派发 UI 动作，这里执行后回传结果。
 * 动作类型：navigate / search_downloads / install_download
 *
 * 设计：
 *  - 与具体面板解耦——通过「动作回调注册表」让面板注册自己的能力。
 *  - App.vue 挂载时注册导航；DownloadPanel 挂载时注册下载能力。
 */

/** 各动作的执行函数注册表 */
const handlers = {
  navigate: null,
  search_downloads: null,
  install_download: null,
  search_versions: null,
  install_game: null,
  install_modpack: null,
  generate_modpack: null
}

/** 注册某个动作的执行函数 */
export function registerAgentHandler(action, fn) {
  handlers[action] = fn
}

/** 注销（仅当仍是自己时） */
export function unregisterAgentHandler(action, fn) {
  if (handlers[action] === fn) handlers[action] = null
}

/** 动作 → 需要预先切换到的页面 */
const TOOL_PAGE = {
  search_downloads: 'download',
  install_download: 'download',
  search_versions: 'download',
  install_game: 'download',
  install_modpack: 'download',
  generate_modpack: 'download'
}

/**
 * 执行单个动作，返回给主进程的结果（字符串或对象）。
 * 若处理器尚未注册（页面没挂载过），先自动切到对应页面再等待注册。
 */
async function runAction(tool, args) {
  let fn = handlers[tool]

  // 处理器未注册：若该工具需要特定页面，先导航过去
  if (!fn && TOOL_PAGE[tool] && handlers.navigate) {
    try {
      await handlers.navigate({ page: TOOL_PAGE[tool] })
    } catch {
      /* 忽略 */
    }
  }

  // 等待处理器就绪（最多约 4.5 秒）
  for (let i = 0; !fn && i < 30; i++) {
    await new Promise((r) => setTimeout(r, 150))
    fn = handlers[tool]
  }
  if (!fn) return '当前页面暂不支持该操作，请重试或手动打开对应页面'
  try {
    const result = await fn(args || {})
    return result ?? '完成'
  } catch (e) {
    return '执行失败：' + (e?.message || String(e))
  }
}

/** 挂载监听，返回卸载函数 */
export function installAgentBridge() {
  const api = window.electronAPI
  if (!api?.onAgentAction) return () => {}
  const off = api.onAgentAction(async (payload) => {
    const { actionId, tool, args } = payload || {}
    if (!actionId || !tool) return
    const result = await runAction(tool, args)
    try {
      api.sendAgentResult?.(actionId, typeof result === 'string' ? result : JSON.stringify(result))
    } catch {
      /* 忽略 */
    }
  })
  return () => {
    try { off?.() } catch { /* 忽略 */ }
  }
}

/** 取当前选中实例 id（供面板使用） */
export function currentInstanceId() {
  return store.selectedVersionId || ''
}
