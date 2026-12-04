<template>
  <div class="plugin-panel">
    <div class="group-head">
      <div class="title-md">{{ t('plugins.title') }}</div>
      <div class="line"></div>
      <button class="btn accent tiny" :disabled="busy" @click="installPlugin">
        {{ t('plugins.install') }}
      </button>
      <button class="btn ghost tiny" @click="reloadAll">{{ t('plugins.reloadAll') }}</button>
      <button class="btn ghost tiny" @click="openFolder">{{ t('plugins.openFolder') }}</button>
    </div>

    <div class="tabs">
      <button class="tab" :class="{ active: tab === 'market' }" @click="switchTab('market')">
        {{ t('plugins.marketTab') }}
      </button>
      <button class="tab" :class="{ active: tab === 'installed' }" @click="switchTab('installed')">
        {{ t('plugins.installedTab') }}<span v-if="plugins.length" class="tab-count">{{ plugins.length }}</span>
      </button>
    </div>

    <!-- ==================== 插件市场 ==================== -->
    <template v-if="tab === 'market'">
      <div class="market-bar">
        <span class="muted market-source">
          {{ marketSource === 'remote' ? t('plugins.marketRemote')
            : marketSource === 'bundled-fallback' ? t('plugins.marketLocalFallback')
            : t('plugins.marketLocal') }}
          <span v-if="marketUpdatedAt"> · {{ marketUpdatedAt }}</span>
        </span>
        <button class="btn ghost tiny" :disabled="marketLoading" @click="loadMarket">
          {{ t('plugins.refreshMarket') }}
        </button>
      </div>

      <div v-if="marketWarning" class="market-notice muted">{{ marketWarning }}</div>

      <div v-if="marketLoading" class="muted">{{ t('plugins.marketLoading') }}</div>
      <div v-else-if="marketError" class="market-error">
        <div>{{ t('plugins.marketFailed') }}</div>
        <div class="muted market-error-msg">{{ marketError }}</div>
      </div>
      <div v-else-if="!market.length" class="muted empty">{{ t('plugins.marketEmpty') }}</div>

      <transition name="mk-slide" mode="out-in">
        <!-- 插件详情（下载页） -->
        <div v-if="activeItem" key="detail" class="mk-detail">
          <button class="btn tiny mk-back" @click="backToGrid">{{ t('common.back') }}</button>

          <div class="mk-detail-head">
            <div class="mk-detail-icon">
              <img v-if="activeItem.icon" :src="activeItem.icon" alt="" />
              <span v-else>🧩</span>
            </div>
            <div class="mk-detail-meta">
              <div class="mk-detail-name">{{ activeItem.name }}</div>
              <div class="muted mk-detail-sub">
                v{{ activeItem.version }} · {{ t('plugins.by') }} {{ activeItem.author }}
              </div>
              <div class="mk-detail-badges">
                <span v-if="installedIds.has(activeItem.id)" class="plugin-badge badge-on">
                  {{ t('plugins.marketInstalled') }}
                </span>
              </div>
            </div>
          </div>

          <div class="mk-detail-desc">{{ activeItem.description || '—' }}</div>

          <div class="title-md mk-section">{{ t('plugins.permissions') }}（{{ (activeItem.permissions || []).length }}）</div>
          <div class="perm-list">
            <span v-for="perm in activeItem.permissions || []" :key="perm" class="perm-tag">{{ perm }}</span>
            <span v-if="!(activeItem.permissions || []).length" class="muted">—</span>
          </div>
          <div v-if="comboWarnings(activeItem.permissions).length" class="combo-warn">
            ⚠️ {{ t('plugins.riskHint') }} {{ comboWarnings(activeItem.permissions).join('；') }}
          </div>

          <div class="mk-detail-actions">
            <button
              v-if="activeItem.author"
              class="btn trust-btn"
              :class="{ 'trusted-on': isTrusted(activeItem.author) }"
              @click="toggleTrust(activeItem.author)"
            >
              {{ isTrusted(activeItem.author) ? t('plugins.trusted') : t('plugins.trustAuthor') }}
            </button>
            <button v-if="installedIds.has(activeItem.id)" class="btn" @click="switchTab('installed')">
              {{ t('plugins.marketInstalled') }}
            </button>
            <button
              v-else
              class="btn accent"
              :disabled="marketBusyId === activeItem.id"
              @click="installFromMarket(activeItem)"
            >
              {{ marketBusyId === activeItem.id ? t('plugins.marketInstalling') : t('plugins.marketInstall') }}
            </button>
          </div>
          <div v-if="activeItem.author" class="muted trust-hint">{{ t('plugins.trustHint') }}</div>
          <div v-if="detailStatus" class="muted status">{{ detailStatus }}</div>
        </div>

        <!-- 插件市场：只显示图标 + 名称 -->
        <div v-else key="grid" class="mk-grid">
          <button
            v-for="item in market"
            :key="item.id"
            class="mk-tile"
            :title="item.name"
            @click="openDetail(item)"
          >
            <div class="mk-tile-icon">
              <img v-if="item.icon" :src="item.icon" alt="" />
              <span v-else>🧩</span>
            </div>
            <div class="mk-tile-name">{{ item.name }}</div>
          </button>
        </div>
      </transition>
    </template>

    <!-- ==================== 已安装 ==================== -->
    <template v-else>
      <div v-if="busy" class="muted">{{ t('plugins.loading') }}</div>

      <div v-else-if="!plugins.length" class="muted empty">{{ t('plugins.empty') }}</div>

      <div v-else class="plugin-list">
        <div v-for="p in plugins" :key="p.id" class="plugin-card">
          <div class="plugin-icon">
            <div class="plugin-icon-ph">📦</div>
          </div>
          <div class="plugin-info">
            <div class="plugin-head">
              <span class="plugin-name">{{ p.name }}</span>
              <span class="plugin-ver muted">v{{ p.version }}</span>
              <span class="plugin-badge" :class="p.enabled ? 'badge-on' : 'badge-off'">
                {{ p.enabled ? t('plugins.enabled') : t('plugins.disabled') }}
              </span>
            </div>
            <div class="muted plugin-author">
              {{ t('plugins.by') }} {{ p.author }}
              <a v-if="p.homepage" :href="p.homepage" target="_blank" class="plugin-link">{{ t('plugins.homepage') }}</a>
            </div>
            <div class="plugin-desc">{{ p.description || '—' }}</div>
            <details class="plugin-perms">
              <summary class="muted">{{ t('plugins.permissions') }}（{{ (p.permissions || []).length }}）</summary>
              <div class="perm-list">
                <span v-for="perm in p.permissions || []" :key="perm" class="perm-tag">{{ perm }}</span>
              </div>
            </details>
            <div class="plugin-actions">
              <button v-if="p.enabled" class="btn tiny" @click="toggle(p, false)">{{ t('plugins.disable') }}</button>
              <button v-else class="btn accent tiny" @click="toggle(p, true)">{{ t('plugins.enable') }}</button>
              <button class="btn danger tiny" @click="uninstall(p)">{{ t('plugins.uninstall') }}</button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <div v-if="status" class="muted status">{{ status }}</div>

    <!-- 应用内弹窗 -->
    <transition name="dlg-fade">
      <div v-if="dialog" class="dlg-mask" @click.self="closeDialog(dialog.type === 'alert')">
        <div class="dlg" :class="{ 'dlg-danger': dialog.danger }" role="dialog" aria-modal="true">
          <div class="dlg-title">{{ dialog.title }}</div>
          <div class="dlg-body">{{ dialog.message }}</div>
          <div class="dlg-actions">
            <button
              v-if="dialog.type === 'confirm'"
              class="btn tiny"
              @click="closeDialog(false)"
            >
              {{ t('plugins.dialogCancel') }}
            </button>
            <button
              class="btn accent tiny"
              :class="{ danger: dialog.danger }"
              @click="closeDialog(true)"
            >
              {{ dialog.type === 'confirm' ? t('plugins.dialogOk') : t('plugins.dialogClose') }}
            </button>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { t } from '../i18n.js'
import { launchAllPlugins, stopAllPlugins } from '../services/pluginRuntime.js'

const plugins = ref([])
const busy = ref(false)
const status = ref('')

const tab = ref('market')

const market = ref([])
const marketLoading = ref(false)
const marketError = ref('')
const marketWarning = ref('')
const marketUpdatedAt = ref('')
const marketSource = ref('bundled')

// ==================== 应用内弹窗（替代 window.confirm / alert） ====================
const dialog = ref(null)

function showAlert(title, message) {
  return new Promise((resolve) => {
    dialog.value = { type: 'alert', title, message, danger: false, resolve }
  })
}

function showConfirm(title, message, danger = false) {
  return new Promise((resolve) => {
    dialog.value = { type: 'confirm', title, message, danger, resolve }
  })
}

function closeDialog(ok) {
  const current = dialog.value
  dialog.value = null
  current?.resolve?.(ok)
}
const marketBusyId = ref('')
const activeItem = ref(null)
const detailStatus = ref('')

const installedIds = computed(() => new Set(plugins.value.map((p) => p.id)))

// ==================== 作者信任 ====================
// 信任某个作者后，其插件安装时不再对「危险权限组合」做二次确认；
// 代码扫描的 high 风险仍然强制阻止，不受信任影响。
const TRUST_KEY = 'zenithpc.pluginTrustedAuthors'
const trustedAuthors = ref(new Set())
try {
  const raw = localStorage.getItem(TRUST_KEY)
  trustedAuthors.value = new Set(Array.isArray(JSON.parse(raw || '[]')) ? JSON.parse(raw) : [])
} catch {
  trustedAuthors.value = new Set()
}

function isTrusted(author) {
  const name = String(author || '').trim()
  return !!name && trustedAuthors.value.has(name)
}

function toggleTrust(author) {
  const name = String(author || '').trim()
  if (!name) return
  const next = new Set(trustedAuthors.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  trustedAuthors.value = next
  try {
    localStorage.setItem(TRUST_KEY, JSON.stringify([...next]))
  } catch { /* 忽略 */ }
}

/** 安装前确认：高风险直接阻止；危险组合未信任作者时强制二次确认 */
async function confirmInstall(manifest, scanResult) {
  const high = (scanResult?.issues || []).filter((i) => i.level === 'high')
  if (high.length) {
    await showAlert(
      '已阻止安装',
      '代码扫描发现高风险行为，该插件无法安装：\n\n' +
        high.map((i) => '• ' + i.message).join('\n')
    )
    return false
  }
  if (!(await showConfirm('安装插件', buildConfirmMessage(manifest, scanResult)))) return false
  const combos = comboWarnings(manifest.permissions || [])
  if (combos.length && !isTrusted(manifest.author)) {
    return await showConfirm(
      '危险权限组合 · 二次确认',
      '该插件申请了危险权限组合：\n' +
        combos.map((c) => '  - ' + c).join('\n') +
        '\n\n这些能力组合起来可能危及你的账户或游戏文件。\n确定仍然安装吗？',
      true
    )
  }
  return true
}

function openDetail(item) {
  detailStatus.value = ''
  activeItem.value = item
}

function backToGrid() {
  activeItem.value = null
  detailStatus.value = ''
}

/** 危险权限组合检测：单个权限合理，组合起来可能越权 */
function comboWarnings(perms = []) {
  const list = Array.isArray(perms) ? perms : []
  const hasNetwork = list.some((p) => String(p).startsWith('network.http:'))
  const hasRead = list.some((p) => String(p).startsWith('fs.read:')) || list.includes('launcher.settings.read')
  const hasMods = list.includes('fs.write:mods')
  const hasLaunch = list.includes('game.launch')
  const hasInstall = list.includes('download.install')
  const hasSettingsWrite = list.includes('launcher.settings.write')
  const out = []
  if (hasNetwork && hasRead) out.push('可读取本地文件/设置并发送到网络')
  if (hasNetwork && hasInstall) out.push('可联网并引导安装外部内容')
  if (hasLaunch && hasMods) out.push('可写入 mods 并启动游戏')
  if (hasSettingsWrite) out.push('可修改启动器设置')
  return out
}

function buildConfirmMessage(manifest, scanResult) {
  const perms = manifest.permissions || []
  const permText = perms.length ? perms.map((p) => '  • ' + p).join('\n') : '（无）'
  const combos = comboWarnings(perms)
  const issues = (scanResult?.issues || []).filter((i) => i.level === 'high' || i.level === 'medium')
  let msg = '即将安装插件：\n\n'
    + '  名称：' + manifest.name + '\n'
    + '  版本：v' + manifest.version + '\n'
    + '  作者：' + manifest.author + '\n\n'
    + '该插件申请以下权限：\n' + permText
  if (combos.length) {
    msg += '\n\n⚠️ 危险权限组合：\n' + combos.map((c) => '  - ' + c).join('\n')
  }
  if (issues.length) {
    msg += '\n\n⚠️ 代码扫描发现：\n' + issues.map((i) => '  - [' + i.level + '] ' + i.message).join('\n')
  }
  msg += '\n\n确定要安装吗？'
  return msg
}

async function loadPlugins() {
  busy.value = true
  try {
    plugins.value = (await window.electronAPI?.listPlugins?.()) || []
  } catch {
    plugins.value = []
  } finally {
    busy.value = false
  }
}

async function loadMarket() {
  marketLoading.value = true
  marketError.value = ''
  marketWarning.value = ''
  try {
    const res = await window.electronAPI?.marketIndex?.()
    if (!res?.success) {
      market.value = []
      marketError.value = res?.error || 'Electron API 未就绪'
      return
    }
    market.value = res.plugins || []
    marketSource.value = res.source || 'bundled'
    marketWarning.value = res.warning || ''
    marketUpdatedAt.value = res.updatedAt || ''
  } catch (e) {
    market.value = []
    marketError.value = e?.message || String(e)
  } finally {
    marketLoading.value = false
  }
}

function switchTab(next) {
  tab.value = next
  backToGrid()
}

async function installFromMarket(item) {
  if (marketBusyId.value) return
  marketBusyId.value = item.id
  try {
    const fetched = await window.electronAPI?.marketFetch?.(item.downloadUrl, item.sha256)
    if (!fetched?.success) {
      await showAlert('下载插件失败', fetched?.error || '未知错误')
      return
    }
    if (!(await confirmInstall(fetched.manifest, fetched.scanResult))) return

    const res = await window.electronAPI?.installPlugin?.(fetched.tempPath, fetched.manifest.permissions, 'market:' + item.id)
    if (res?.success) {
      detailStatus.value = '插件 ' + fetched.manifest.name + ' 已安装'
      await loadPlugins()
      await reloadAll()
      status.value = '插件 ' + fetched.manifest.name + ' 已安装，已自动重新加载'
    } else {
      await showAlert('安装失败', res?.error || '未知错误')
    }
  } catch (e) {
    await showAlert('安装失败', e?.message || String(e))
  } finally {
    marketBusyId.value = ''
  }
}

async function installPlugin() {
  const path = await window.electronAPI?.pickZnsFile?.()
  if (!path) return
  busy.value = true
  try {
    const scan = await window.electronAPI?.scanZnsFile?.(path)
    if (!scan?.success) {
      await showAlert('无法解析插件', scan?.error || '未知错误')
      return
    }
    if (!(await confirmInstall(scan.manifest, scan.scanResult))) return

    const res = await window.electronAPI?.installPlugin?.(path, scan.manifest.permissions, 'local')
    if (res?.success) {
      await loadPlugins()
      await reloadAll()
      status.value = '插件 ' + scan.manifest.name + ' 已安装，已自动重新加载'
    } else {
      await showAlert('安装失败', res?.error || '未知错误')
    }
  } catch (e) {
    await showAlert('安装失败', e?.message || String(e))
  } finally {
    busy.value = false
  }
}

async function toggle(p, enable) {
  busy.value = true
  try {
    if (enable) await window.electronAPI?.enablePlugin?.(p.id)
    else await window.electronAPI?.disablePlugin?.(p.id)
    await loadPlugins()
  } finally {
    busy.value = false
  }
}

async function uninstall(p) {
  const ok = await showConfirm(
    '卸载插件',
    '确定卸载「' + p.name + '」？\n（插件数据会保留，可在插件目录手动删除）',
    true
  )
  if (!ok) return
  busy.value = true
  try {
    const res = await window.electronAPI?.uninstallPlugin?.(p.id, false)
    if (res?.success) {
      await loadPlugins()
      await reloadAll()
      status.value = '已卸载「' + p.name + '」，已自动重新加载'
    } else {
      await showAlert('卸载失败', res?.error || '未知错误')
    }
  } finally {
    busy.value = false
  }
}

async function openFolder() {
  await window.electronAPI?.openPluginsFolder?.()
}

let reloadBusy = false
async function reloadAll() {
  if (reloadBusy) return
  reloadBusy = true
  try {
    stopAllPlugins()
    await new Promise((r) => setTimeout(r, 200))
    const results = await launchAllPlugins(document.body)
    status.value = '已重新加载 ' + results.length + ' 个插件'
  } catch (e) {
    status.value = '重新加载失败：' + (e?.message || e)
  } finally {
    setTimeout(() => { reloadBusy = false }, 500)
  }
}

onMounted(() => {
  loadPlugins()
  loadMarket()
})
</script>

<style scoped>
.plugin-panel { display: flex; flex-direction: column; gap: 12px; height: 100%; min-height: 0; overflow-y: auto; padding-right: 2px; }

/* 应用内弹窗 */
.dlg-mask { position: fixed; inset: 0; z-index: 9000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.32); backdrop-filter: blur(6px); }
.dlg { width: min(440px, 86vw); background: var(--surface, #fff); border: 1px solid var(--border); border-radius: 18px; padding: 18px 20px; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.28); }
.dlg-title { font-size: 15px; font-weight: 600; margin-bottom: 10px; }
.dlg-body { font-size: 13px; line-height: 1.65; white-space: pre-line; color: var(--text-secondary, #555); max-height: 46vh; overflow: auto; }
.dlg-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.dlg-danger .dlg-actions .btn.accent { background: #E5484D; border-color: #E5484D; color: #fff; }
.dlg-fade-enter-active, .dlg-fade-leave-active { transition: opacity 0.2s ease; }
.dlg-fade-enter-from, .dlg-fade-leave-to { opacity: 0; }
.plugin-list { display: flex; flex-direction: column; gap: 10px; }

/* 市场入口：只显示图标 + 名称的方块 */
.mk-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 12px; align-items: start; }
.mk-tile {
  display: flex; flex-direction: column; align-items: center; gap: 9px;
  padding: 16px 8px 12px; border-radius: 16px; cursor: pointer;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  background: rgba(var(--surface-alt-rgb), 0.5);
  color: inherit; font: inherit;
  transition: transform .18s ease, border-color .18s ease, background .18s ease;
}
.mk-tile:hover { transform: translateY(-2px); border-color: var(--accent-line); background: var(--accent-soft); }
.mk-tile:active { transform: translateY(0) scale(.98); }
.mk-tile-icon {
  width: 56px; height: 56px; border-radius: 18px; overflow: hidden;
  display: grid; place-items: center; font-size: 28px;
  background: rgba(var(--accent-rgb), 0.1);
}
.mk-tile-icon img { width: 100%; height: 100%; object-fit: cover; }
.mk-tile-name {
  width: 100%; font-size: 12px; font-weight: 600; line-height: 1.4; text-align: center;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}

/* 插件详情（下载页） */
.mk-detail {
  display: flex; flex-direction: column; gap: 14px;
  padding: 20px; border-radius: 16px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  background: rgba(var(--surface-alt-rgb), 0.5);
}
.mk-back { align-self: flex-start; }
.mk-detail-head { display: flex; align-items: center; gap: 18px; }
.mk-detail-icon {
  width: 76px; height: 76px; flex-shrink: 0; border-radius: 22px; overflow: hidden;
  display: grid; place-items: center; font-size: 38px;
  background: rgba(var(--accent-rgb), 0.1);
}
.mk-detail-icon img { width: 100%; height: 100%; object-fit: cover; }
.mk-detail-meta { min-width: 0; }
.mk-detail-badges { margin-top: 8px; }
.mk-detail-name { font-size: 22px; font-weight: 700; }
.mk-detail-sub { font-size: 12px; margin-top: 6px; }
.mk-detail-desc { font-size: 13px; line-height: 1.65; color: var(--text-muted); }
.mk-section { margin-top: 4px; }
.mk-detail-actions { display: flex; gap: 10px; margin-top: 4px; flex-wrap: wrap; }
.mk-detail-actions .btn { padding: 10px 24px; font-size: 14px; }
.trust-btn { font-size: 12px !important; padding: 8px 16px !important; }
.trust-btn.trusted-on { border-color: var(--accent); color: var(--accent); }
.trust-hint { font-size: 12px; margin-top: 6px; line-height: 1.5; }

/* 列表 ↔ 详情 平滑过渡 */
.mk-slide-enter-active, .mk-slide-leave-active {
  transition:
    opacity calc(.26s * var(--anim-scale, 1)) ease,
    transform calc(.26s * var(--anim-scale, 1)) cubic-bezier(.4, 0, .2, 1);
}
.mk-slide-enter-from { opacity: 0; transform: translateX(26px) scale(.98); }
.mk-slide-leave-to { opacity: 0; transform: translateX(-26px) scale(.98); }

.tabs {
  display: flex; gap: 4px; padding: 3px;
  border-radius: 12px; width: fit-content;
  background: rgba(var(--surface-alt-rgb), 0.6);
  border: 1px solid rgba(var(--border-rgb), 0.7);
}
.tab {
  border: 0; background: transparent; cursor: pointer;
  padding: 5px 14px; border-radius: 9px;
  font-size: 12px; color: var(--text-muted);
  transition: background .18s ease, color .18s ease;
}
.tab:hover { color: var(--text); }
.tab.active {
  background: rgba(var(--accent-rgb), 0.16);
  color: var(--accent);
  font-weight: 600;
}
.tab-count {
  margin-left: 6px; font-size: 10px; padding: 0 5px;
  border-radius: 999px; background: rgba(var(--accent-rgb), 0.18);
}

.market-bar { display: flex; align-items: center; justify-content: space-between; }
.market-source { font-size: 11px; }
.market-notice { font-size: 12px; margin: 8px 0; padding: 8px 12px; border-radius: 12px; border: 1px solid rgba(255, 180, 60, 0.3); background: rgba(255, 180, 60, 0.08); }
.market-error { padding: 14px; border-radius: 14px; background: rgba(220, 80, 80, 0.08); border: 1px solid rgba(220, 80, 80, 0.2); }
.market-error-msg { font-size: 11px; margin-top: 4px; }
.market-perms { margin-top: 2px; }
.combo-warn { font-size: 11px; line-height: 1.5; color: #d9822b; }

.plugin-card {
  display: flex; gap: 12px; padding: 12px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 14px;
  background: rgba(var(--surface-alt-rgb), 0.5);
}
.plugin-icon {
  width: 56px; height: 56px; flex-shrink: 0;
  border-radius: 14px; overflow: hidden;
  background: rgba(var(--accent-rgb), 0.1);
  display: flex; align-items: center; justify-content: center;
}
.plugin-icon-ph { font-size: 26px; }
.plugin-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.plugin-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.plugin-name { font-size: 14px; font-weight: 600; }
.plugin-ver { font-size: 11px; }
.plugin-badge { font-size: 10px; padding: 1px 8px; border-radius: 999px; }
.badge-on { background: rgba(87, 179, 107, 0.18); color: #57b36b; }
.badge-off { background: rgba(150, 150, 150, 0.18); color: var(--text-muted); }
.plugin-author { font-size: 11px; display: flex; gap: 8px; align-items: center; }
.plugin-link { color: var(--accent); text-decoration: none; }
.plugin-desc { font-size: 12px; color: var(--text-muted); line-height: 1.5; }
.plugin-perms { margin-top: 4px; }
.plugin-perms summary { cursor: pointer; font-size: 11px; }
.perm-list { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.perm-tag {
  font-size: 10px; padding: 1px 6px; border-radius: 7px;
  background: rgba(var(--accent-rgb), 0.12); color: var(--accent);
  font-family: 'Consolas', monospace;
}
.plugin-actions { display: flex; gap: 6px; margin-top: 8px; }
.status { font-size: 11px; }
</style>
