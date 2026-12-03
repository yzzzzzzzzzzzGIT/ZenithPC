/**
 * 插件运行时（渲染层）
 *
 * 安全模型：
 *  - 插件跑在 <iframe sandbox="allow-scripts"> 中，无法访问宿主 window
 *  - 插件只能通过 postMessage 与宿主通信
 *  - 宿主对每条请求做权限检查，不通过的静默拒绝并记录
 *  - 插件无法直接调用 window.electronAPI（宿主专用）
 */

import { store, persistSettings, applyAccentOverride, toPlain } from '../store/index.js'

console.log('%c[pluginRuntime] 模块已加载', 'color:cyan;font-weight:bold')

const API_VERSION = 1
const EXEC_TIMEOUT_MS = 10000

/* ==================== 沙箱 HTML 模板 ==================== */

function buildSandboxHtml(pluginId, codeBase64) {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
  html, body { margin:0; padding:0; font-family: inherit; color: inherit; background: transparent; }
  * { box-sizing: border-box; }
</style>
</head><body>
<script>
(function() {
  const PLUGIN_ID = '${pluginId}';
  const pending = new Map();
  let seq = 0;

  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || msg.__zpc !== 1) return;
    if (msg.type === 'api-response') {
      const p = pending.get(msg.id);
      if (p) {
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error));
        else p.resolve(msg.result);
      }
    } else if (msg.type === 'event') {
      if (typeof window.__zpcEvents?.[msg.event] === 'function') {
        try { window.__zpcEvents[msg.event](msg.data); } catch(e) { console.error(e); }
      }
    }
  });

  function call(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error('API timeout: ' + method));
        }
      }, ${EXEC_TIMEOUT_MS});
      parent.postMessage({ __zpc: 1, pluginId: PLUGIN_ID, type: 'api-call', id, method, params }, '*');
    });
  }

  window.__zpcEvents = {};

  // 暴露给插件的 API 对象
  window.zpc = {
    version: ${API_VERSION},
    pluginId: PLUGIN_ID,
    ui: {
      toast: (text, opts) => call('ui.toast', { text, opts }),
      notify: (title, body) => call('ui.notify', { title, body }),
      confirm: (text) => call('ui.confirm', { text }),
      dialog: (opts) => call('ui.dialog', opts),
      setTheme: (colors) => call('ui.setTheme', colors),
      mount: (targetId, html) => call('ui.mount', { targetId, html })
    },
    launcher: {
      getSettings: () => call('launcher.getSettings'),
      setSettings: (patch) => call('launcher.setSettings', patch),
      listInstances: () => call('launcher.listInstances')
    },
    game: {
      launch: (versionId) => call('game.launch', { versionId }),
      getState: () => call('game.getState')
    },
    download: {
      search: (query, opts) => call('download.search', { query, opts }),
      install: (projectId, opts) => call('download.install', { projectId, opts })
    },
    network: {
      fetch: (url, opts) => call('network.fetch', { url, opts })
    },
    fs: {
      readFile: (dir, relPath) => call('fs.readFile', { dir, relPath }),
      writeFile: (dir, relPath, content) => call('fs.writeFile', { dir, relPath, content }),
      listDir: (dir, relPath) => call('fs.listDir', { dir, relPath }),
      remove: (dir, relPath) => call('fs.remove', { dir, relPath })
    },
    events: {
      on: (event, handler) => { window.__zpcEvents[event] = handler; call('events.subscribe', { event }) }
    }
  };

  // 解码并执行插件代码
  try {
    const code = decodeURIComponent(escape(atob('${codeBase64}')));
    const fn = new Function('window', 'console', code);
    fn(window, console);
  } catch (e) {
    console.error('[Plugin] 执行失败:', e);
    parent.postMessage({ __zpc: 1, type: 'plugin-error', error: String(e) }, '*');
  }
})();
</script>
</body></html>`
}

/* ==================== 宿主 API 实现 ==================== */

const HOST_API = {
  'ui.toast': async (params, ctx) => {
    if (!ctx.has('ui.toast')) throw new Error('权限不足：ui.toast')
    const text = String(params.text || '')
    console.log('%c[Plugin Toast] ' + ctx.pluginId + ': ' + text, 'color:orange;font-weight:bold')

    // 纯 DOM toast（无阻塞）

    // 兜底：确保容器在 html 下 + 强制合成层
    let container = document.getElementById('zpc-plugin-toasts')
    if (!container) {
      container = document.createElement('div')
      container.id = 'zpc-plugin-toasts'
      container.style.setProperty('position', 'fixed', 'important')
      container.style.setProperty('top', '24px', 'important')
      container.style.setProperty('left', '50%', 'important')
      container.style.setProperty('transform', 'translateX(-50%) translateZ(0)', 'important')
      container.style.setProperty('z-index', '2147483647', 'important')
      container.style.setProperty('display', 'flex', 'important')
      container.style.setProperty('flex-direction', 'column', 'important')
      container.style.setProperty('align-items', 'center', 'important')
      container.style.setProperty('gap', '10px', 'important')
      container.style.setProperty('pointer-events', 'none', 'important')
      container.style.setProperty('will-change', 'transform', 'important')
      // 挂到 html（最高层级），避免被 #app 的层叠上下文遮挡
      document.documentElement.appendChild(container)
      console.log('[Plugin Toast] 容器已创建，挂载到 <html>')
    }

    const el = document.createElement('div')
    el.textContent = text
    el.style.setProperty('padding', '16px 24px', 'important')
    el.style.setProperty('background', 'var(--surface, #1E2028)', 'important')
    el.style.setProperty('border', '2px solid var(--accent, #4C8BF5)', 'important')
    el.style.setProperty('border-radius', '12px', 'important')
    el.style.setProperty('color', 'var(--text, #FFFFFF)', 'important')
    el.style.setProperty('font-size', '14px', 'important')
    el.style.setProperty('line-height', '1.6', 'important')
    el.style.setProperty('font-weight', '500', 'important')
    el.style.setProperty('box-shadow', '0 12px 48px rgba(0,0,0,0.35), 0 0 0 1px var(--accent-line, rgba(255,255,255,0.1))', 'important')
    el.style.setProperty('max-width', '520px', 'important')
    el.style.setProperty('word-break', 'break-word', 'important')
    el.style.setProperty('opacity', '0', 'important')
    el.style.setProperty('transition', 'opacity 0.3s', 'important')
    el.style.setProperty('pointer-events', 'auto', 'important')
    el.style.setProperty('cursor', 'pointer', 'important')
    el.style.setProperty('font-family', 'inherit', 'important')
    el.title = '点击关闭'
    el.addEventListener('click', () => {
      el.style.opacity = '0'
      setTimeout(() => el.remove(), 300)
    })
    container.appendChild(el)
    requestAnimationFrame(() => { el.style.opacity = '1' })
    console.log('[Plugin Toast] 元素已创建，父节点:', el.parentNode?.id, '，最终样式:', getComputedStyle(el).position, getComputedStyle(el).zIndex)

    setTimeout(() => {
      if (!el.parentNode) return
      el.style.opacity = '0'
      setTimeout(() => el.remove(), 300)
    }, 10000)
    return true
  },
  'ui.notify': async (params, ctx) => {
    if (!ctx.has('ui.notify')) throw new Error('权限不足：ui.notify')
    if (window.electronAPI?.notify) await window.electronAPI.notify(params.title, params.body)
    return true
  },
  'ui.confirm': async (params, ctx) => {
    if (!ctx.has('ui.dialog')) throw new Error('权限不足：ui.dialog')
    return window.confirm(params.text)
  },
  'ui.dialog': async (params, ctx) => {
    if (!ctx.has('ui.dialog')) throw new Error('权限不足：ui.dialog')
    return window.prompt(params.message || '', params.defaultValue || '')
  },
  'ui.setTheme': async (params, ctx) => {
    if (!ctx.has('ui.theme')) throw new Error('权限不足：ui.theme')
    const root = document.documentElement
    if (params.accent) {
      const hex = String(params.accent).trim()
      if (/^#[0-9a-f]{6}$/i.test(hex)) {
        // 写入「自定义强调色」并复用启动器自身的覆盖逻辑：
        // 既保证 --accent 与派生变量一起更新，也让个性化面板显示同一个颜色。
        store.settings.accentOverride = hex
        applyAccentOverride()
        try {
          if (window.electronAPI?.saveSettings) {
            await window.electronAPI.saveSettings(toPlain(store.settings))
          }
        } catch {
          /* 持久化失败不阻断主题生效 */
        }
      } else {
        root.style.setProperty('--accent', hex)
      }
    }
    if (params.background) root.style.setProperty('--bg-rgb', params.background)
    return true
  },
  'ui.mount': async (params, ctx) => {
    if (!ctx.has('ui.panel')) throw new Error('权限不足：ui.panel')
    const target = document.getElementById(params.targetId)
    if (!target) throw new Error('目标元素不存在：' + params.targetId)
    target.innerHTML = String(params.html || '')
    return true
  },
  'launcher.getSettings': async (params, ctx) => {
    if (!ctx.has('launcher.settings.read')) throw new Error('权限不足')
    // 剔除敏感字段
    const safe = { ...store.settings }
    delete safe.accountToken
    delete safe.accountClientToken
    delete safe.microsoftAccount
    delete safe.littleSkinAccount
    delete safe.aiApiKey
    return safe
  },
  'launcher.setSettings': async (params, ctx) => {
    if (!ctx.has('launcher.settings.write')) throw new Error('权限不足')
    // 禁止改敏感字段
    const FORBIDDEN = ['accountToken', 'accountClientToken', 'microsoftAccount', 'littleSkinAccount', 'aiApiKey']
    const patch = { ...params }
    for (const k of FORBIDDEN) delete patch[k]
    await persistSettings(patch)
    return true
  },
  'launcher.listInstances': async (params, ctx) => {
    if (!ctx.has('launcher.instance.read')) throw new Error('权限不足')
    return await window.electronAPI?.listInstances?.() || []
  },
  'game.launch': async (params, ctx) => {
    if (!ctx.has('game.launch')) throw new Error('权限不足')
    if (!params.versionId) throw new Error('缺少 versionId')
    // 启动游戏必须由用户当场确认，插件不能静默拉起
    const confirmed = window.confirm(`插件「${ctx.pluginName}」请求启动游戏 ${params.versionId}，是否允许？`)
    if (!confirmed) throw new Error('用户取消了启动')
    // 只允许传 versionId，禁止自定义 JVM 参数
    return await window.electronAPI?.launchGame?.(params.versionId, {})
  },
  'game.getState': async (params, ctx) => {
    if (!ctx.has('game.state')) throw new Error('权限不足')
    return await window.electronAPI?.isGameRunning?.() || false
  },
  'download.search': async (params, ctx) => {
    if (!ctx.has('download.search')) throw new Error('权限不足')
    const { searchMods } = await import('../services/modrinth.js')
    return await searchMods(params.query, params.opts)
  },
  'download.install': async (params, ctx) => {
    if (!ctx.has('download.install')) throw new Error('权限不足')
    return await window.electronAPI?.installProjectFile?.({
      projectId: params.projectId,
      ...(params.opts || {})
    })
  },
  'network.fetch': async (params, ctx) => {
    if (!ctx.networkHosts || ctx.networkHosts.length === 0) throw new Error('权限不足：network.http')
    // 域名白名单检查
    let urlObj
    try { urlObj = new URL(params.url) } catch { throw new Error('无效 URL') }
    const allowed = ctx.networkHosts || []
    const host = urlObj.hostname.toLowerCase()
    const ok = allowed.some((d) => {
      if (d === host) return true
      // 声明 *.example.com：允许 example.com 及所有子域名
      if (d.startsWith('*.')) {
        const suffix = d.slice(2)
        return host === suffix || host.endsWith('.' + suffix)
      }
      // 声明 example.com：自动允许所有子域名（要求至少含一个点，防裸顶级域）
      if (d.includes('.') && host.endsWith('.' + d)) return true
      return false
    })
    if (!ok) throw new Error('未在 manifest 中声明该域名：' + host)
    const res = await fetch(params.url, params.opts)
    const text = await res.text()
    return { status: res.status, text }
  },
  'fs.readFile': async (params, ctx) => {
    const perm = 'fs.read:' + params.dir
    if (!ctx.has(perm) && !ctx.has('fs.read:plugins-data/' + ctx.pluginId)) throw new Error('权限不足：' + perm)
    return await window.electronAPI?.pluginFsRead?.(params.dir, params.relPath) || ''
  },
  'fs.writeFile': async (params, ctx) => {
    const perm = 'fs.write:' + params.dir
    if (!ctx.has(perm) && !ctx.has('fs.write:plugins-data/' + ctx.pluginId)) throw new Error('权限不足：' + perm)
    return await window.electronAPI?.pluginFsWrite?.(params.dir, params.relPath, params.content)
  },
  'fs.listDir': async (params, ctx) => {
    const perm = 'fs.read:' + params.dir
    if (!ctx.has(perm) && !ctx.has('fs.read:plugins-data/' + ctx.pluginId)) throw new Error('权限不足：' + perm)
    return await window.electronAPI?.pluginFsList?.(params.dir, params.relPath) || []
  },
  'fs.remove': async (params, ctx) => {
    const perm = 'fs.write:' + params.dir
    if (!ctx.has(perm) && !ctx.has('fs.write:plugins-data/' + ctx.pluginId)) throw new Error('权限不足：' + perm)
    return await window.electronAPI?.pluginFsRemove?.(params.dir, params.relPath)
  },
  'events.subscribe': async (params, ctx) => {
    ctx.subscriptions.add(params.event)
    return true
  }
}

/* ==================== 插件实例管理 ==================== */

const activePlugins = new Map()

function createPluginContext(manifest, permissions) {
  const permSet = new Set(permissions || [])
  const networkHosts = (permissions || [])
    .filter((p) => p.startsWith('network.http:'))
    .map((p) => p.replace('network.http:', '').toLowerCase())
  return {
    pluginId: manifest.id,
    pluginName: manifest.name || manifest.id,
    has: (perm) => permSet.has(perm),
    networkHosts,
    subscriptions: new Set()
  }
}

/* ==================== 对外接口 ==================== */

/**
 * 启动单个插件：创建 iframe，注入代码，建立消息通道
 */
export function launchPlugin(pluginInfo, hostContainer) {
  const { id, name, code, manifest, permissions } = pluginInfo
  if (activePlugins.has(id)) {
    // 已运行则先停止旧实例
    try { stopPlugin(id) } catch {}
  }

  const iframe = document.createElement('iframe')
  iframe.setAttribute('sandbox', 'allow-scripts')
  iframe.style.cssText = 'position:absolute;left:-9999px;width:0;height:0;border:0;'
  // 把代码编码为 base64 内嵌到 srcdoc，避免 sandbox 里加载 blob URL 失败
  const b64 = btoa(unescape(encodeURIComponent(code || '')))
  iframe.srcdoc = buildSandboxHtml(id, b64)
  hostContainer.appendChild(iframe)

  const ctx = createPluginContext(manifest, permissions)

  const onMessage = async (e) => {
    const msg = e.data
    if (!msg || msg.__zpc !== 1 || msg.type !== 'api-call') return
    // 用消息里的 pluginId 过滤（sandbox iframe 的 contentWindow 比较不可靠）
    if (msg.pluginId !== id) return
    console.log('%c[Plugin] ' + id + ' → ' + msg.method, 'color:#4ade80;font-weight:bold')
    const handler = HOST_API[msg.method]
    if (!handler) {
      iframe.contentWindow.postMessage({ __zpc: 1, type: 'api-response', id: msg.id, error: '未知 API: ' + msg.method }, '*')
      return
    }
    try {
      const result = await handler(msg.params || {}, ctx)
      iframe.contentWindow.postMessage({ __zpc: 1, type: 'api-response', id: msg.id, result }, '*')
    } catch (err) {
      iframe.contentWindow.postMessage({ __zpc: 1, type: 'api-response', id: msg.id, error: err?.message || String(err) }, '*')
    }
  }
  window.addEventListener('message', onMessage)

  activePlugins.set(id, { iframe, onMessage, ctx, manifest })
  return { success: true, id }
}

/** 停止插件 */
export function stopPlugin(id) {
  const p = activePlugins.get(id)
  if (!p) return
  try { window.removeEventListener('message', p.onMessage) } catch {}
  try { p.iframe.remove() } catch {}
  activePlugins.delete(id)
}

/** 停止所有插件 */
export function stopAllPlugins() {
  for (const id of [...activePlugins.keys()]) stopPlugin(id)
}

/** 广播事件给所有订阅的插件 */
export function broadcastEvent(event, data) {
  for (const [, p] of activePlugins) {
    if (p.ctx.subscriptions.has(event)) {
      try {
        p.iframe.contentWindow.postMessage({ __zpc: 1, type: 'event', event, data }, '*')
      } catch {}
    }
  }
}

/** 启动所有已启用插件 */
export async function launchAllPlugins(hostContainer) {
  console.log('%c[Plugins] launchAllPlugins 开始执行', 'color:#4ade80;font-weight:bold')
  try {
    if (!window.electronAPI?.getEnabledPlugins) {
      console.error('[Plugins] getEnabledPlugins API 未就绪')
      return []
    }
    // 3 秒超时，防止 IPC 卡住
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('IPC timeout')), 3000))
    const list = await Promise.race([window.electronAPI.getEnabledPlugins(), timeout]).catch((e) => {
      console.error('[Plugins] 获取插件列表失败/超时:', e)
      return []
    })
    console.log('%c[Plugins] 已启用插件数量: ' + (list?.length || 0), 'color:#4ade80')
    const results = []
    for (const p of list || []) {
      try {
        console.log('[Plugins] 启动插件: ' + p.id + ' (' + p.name + ')')
        const r = launchPlugin(p, hostContainer)
        console.log('[Plugins] 插件 ' + p.id + ' 启动结果:', r)
        results.push(r)
      } catch (e) {
        console.error('[Plugins] 插件 ' + p.id + ' 启动异常:', e)
        results.push({ success: false, id: p.id, error: String(e) })
      }
    }
    return results
  } catch (e) {
    console.error('[Plugins] 批量启动失败', e)
    return []
  }
}

export default { launchPlugin, stopPlugin, stopAllPlugins, launchAllPlugins, broadcastEvent }
