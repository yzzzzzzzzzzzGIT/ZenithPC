<template>
  <div class="panel-settings">
    <div class="settings-card">
      <div class="title-xl">{{ t('settings.title') }}</div>
      <div class="muted sub">{{ t('settings.instantHint') }}</div>

      <!-- 界面语言 -->
      <div class="muted label">{{ t('settings.language') }}</div>
      <select v-model="language" class="textbox" @change="apply('language', language)">
        <option v-for="l in LOCALES" :key="l.id" :value="l.id">{{ l.native }}</option>
      </select>
      <div class="muted hint">{{ t('settings.languageHint') }}</div>

      <div class="divider"></div>

      <!-- 游戏目录：只做只读展示，管理统一在「实例」侧栏里 -->
      <div class="muted label">{{ t('settings.gameDir') }}</div>
      <div class="dir-summary">
        <div v-for="root in roots" :key="root.id" class="dir-line">
          <span class="badge soft">{{ rootRoleLabel(root.role) }}</span>
          <span class="ellipsis mono">{{ root.path }}</span>
          <span v-if="root.active" class="badge accent">{{ t('gameDirs.inUse') }}</span>
        </div>
      </div>
      <div class="row" style="margin-top:8px">
        <button class="btn ghost" @click="emit('navigate', 'toolbox')">{{ t('settings.manageGameDirs') }}</button>
        <button class="btn ghost" @click="openLauncherRoot">{{ t('settings.openLauncherDir') }}</button>
      </div>
      <div class="muted hint">{{ t('settings.gameDirHint') }}</div>

      <label class="checkbox" style="margin-top:14px">
        <input v-model="autoInstallJava" type="checkbox" @change="apply('autoInstallJava', autoInstallJava)" />
        <span class="box">
          <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        {{ t('settings.autoJava') }}
      </label>
      <div class="muted hint">{{ t('settings.autoJavaHint') }}</div>

      <div class="muted" style="margin:18px 0 6px">
        {{ t('settings.maxMemory') }}：<span style="color:var(--text)">{{ maxMemory }} MB</span>
      </div>
      <input
        v-model.number="maxMemory"
        class="slider"
        type="range"
        min="512"
        max="32768"
        step="512"
        @change="apply('maxMemoryMb', maxMemory)"
      />

      <div class="muted label" style="margin-top:18px">{{ t('settings.downloadThreads') }}</div>
      <select v-model.number="downloadThreads" class="textbox" @change="apply('downloadThreads', downloadThreads)">
        <option v-for="n in THREAD_OPTIONS" :key="n" :value="n">{{ n }}</option>
      </select>
      <div class="muted hint">{{ t('settings.downloadThreadsHint') }}</div>

      <div class="muted label" style="margin-top:18px">{{ t('settings.dockRenderPath') }}</div>
      <select v-model="dockRenderPath" class="textbox" @change="applyDockRenderPath">
        <option value="portal">{{ t('settings.dockRenderPath.portal') }}</option>
        <option value="inline">{{ t('settings.dockRenderPath.inline') }}</option>
      </select>
      <div class="muted hint">{{ t('settings.dockRenderPathHint') }}</div>

      <div class="divider"></div>

      <label class="checkbox">
        <input v-model="useMirror" type="checkbox" @change="apply('useMirror', useMirror)" />
        <span class="box">
          <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        {{ t('settings.useMirror') }}
      </label>

      <label class="checkbox" style="margin-top:10px">
        <input v-model="versionIsolation" type="checkbox" @change="apply('versionIsolation', versionIsolation)" />
        <span class="box">
          <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        {{ t('settings.versionIsolation') }}
      </label>

      <div class="divider"></div>

      <!-- 插件市场索引：留空时使用内置 plugins-index.json -->
      <div class="muted label">{{ t('settings.pluginMarketIndex') }}</div>
      <input
        v-model="pluginMarketIndexUrl"
        class="textbox"
        type="text"
        data-ime="off"
        :placeholder="t('settings.pluginMarketIndexPlaceholder')"
        @change="apply('pluginMarketIndexUrl', String(pluginMarketIndexUrl || '').trim())"
      />
      <div class="muted hint">{{ t('settings.pluginMarketIndexHint') }}</div>

      <div class="divider"></div>

      <!-- CurseForge API Key（默认已内置，可覆盖） -->
      <div class="muted label">{{ t('settings.cfKey') }}</div>
      <input
        v-model="curseforgeApiKey"
        class="textbox mono"
        type="text"
        data-ime="off"
        :placeholder="t('settings.cfKeyPlaceholder')"
        @change="applyCfKey"
      />
      <div class="muted hint">{{ t('settings.cfKeyHint') }}</div>

      <div class="divider"></div>

      <!-- 网络代理（"梯子"）：直连国外源超时时使用 -->
      <label class="checkbox">
        <input v-model="proxyEnabled" type="checkbox" @change="applyProxy" />
        <span class="box">
          <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        {{ t('settings.proxy') }}
      </label>
      <div class="muted hint">{{ t('settings.proxyHint') }}</div>

      <template v-if="proxyEnabled">
        <div class="row" style="margin-top:8px;align-items:center">
          <input
            v-model="proxyUrl"
            class="textbox"
            placeholder="http://127.0.0.1:7890"
            data-ime="off"
            :disabled="proxyAutoDetect"
            @change="applyProxy"
          />
          <button class="btn" :disabled="proxyTesting" @click="testProxy">
            {{ proxyTesting ? t('settings.proxyTesting') : t('settings.proxyTest') }}
          </button>
        </div>
        <label class="checkbox" style="margin-top:10px">
          <input v-model="proxyAutoDetect" type="checkbox" @change="applyProxy" />
          <span class="box">
            <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
              <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </span>
          {{ t('settings.proxyAuto') }}
        </label>
        <div class="muted hint">
          {{ t('settings.proxyDetected') }}{{ detectedProxy || t('settings.proxyNone') }}
        </div>
        <div v-if="proxyTestResult" class="muted hint" :style="{ color: proxyTestOk ? '#57b36b' : '#e06c75' }">
          {{ proxyTestResult }}
        </div>
      </template>

      <label class="checkbox" style="margin-top:10px">
        <input v-model="memoryOptimize" type="checkbox" @change="apply('memoryOptimizeOnLaunch', memoryOptimize)" />
        <span class="box">
          <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        {{ t('settings.memoryOptimize') }}
      </label>
      <div class="muted hint">{{ t('settings.memoryOptimizeHint') }}</div>

      <div class="divider"></div>

      <!-- AI 报错解读 -->
      <label class="checkbox">
        <input v-model="aiErrorAnalysis" type="checkbox" @change="apply('aiErrorAnalysis', aiErrorAnalysis)" />
        <span class="box">
          <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        {{ t('settings.aiAnalysis') }}
      </label>
      <div class="muted hint">{{ t('settings.aiAnalysisHint') }}</div>

      <div class="muted status">{{ status }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue'
import { store, persistSettings } from '../store/index.js'
import { t, LOCALES } from '../i18n.js'

const emit = defineEmits(['navigate'])

/** 游戏目录（只读展示，管理在「实例」侧栏） */
const roots = ref([])

const maxMemory = ref(store.settings.maxMemoryMb || 2048)
const useMirror = ref(store.settings.useMirror ?? false)
const versionIsolation = ref(store.settings.versionIsolation ?? true)
const pluginMarketIndexUrl = ref(store.settings.pluginMarketIndexUrl || '')
const memoryOptimize = ref(store.settings.memoryOptimizeOnLaunch === true)
const language = ref(store.settings.language || 'zh-CN')
const autoInstallJava = ref(store.settings.autoInstallJava !== false)
const aiErrorAnalysis = ref(store.settings.aiErrorAnalysis !== false)
const downloadThreads = ref(store.settings.downloadThreads || 16)
/* 右下角下载坞渲染路径：portal = 独立层（Teleport 到 body），inline = 窗口内 */
const dockRenderPath = ref(store.settings.dockRenderPath === 'inline' ? 'inline' : 'portal')
async function applyDockRenderPath() {
  await apply('dockRenderPath', dockRenderPath.value)
}
const curseforgeApiKey = ref(store.settings.curseforgeApiKey || '')
const THREAD_OPTIONS = [4, 8, 16, 32, 64]
const status = ref('')

/* ---------------- 网络代理（"梯子"） ---------------- */
const proxyEnabled = ref(store.settings.proxyEnabled === true)
const proxyUrl = ref(store.settings.proxyUrl || '')
const proxyAutoDetect = ref(store.settings.proxyAutoDetect !== false)
const proxyTesting = ref(false)
const proxyTestResult = ref('')
const proxyTestOk = ref(false)
const detectedProxy = ref('')

async function loadProxyInfo() {
  try {
    const info = await window.electronAPI?.getProxy?.()
    if (info) detectedProxy.value = info.systemProxy || ''
  } catch { /* 忽略 */ }
}
async function loadRoots() {
  try {
    roots.value = (await window.electronAPI?.listGameRoots?.()) || []
  } catch {
    roots.value = []
  }
}

function rootRoleLabel(role) {
  if (role === 'primary') return t('gameDirs.primary')
  if (role === 'secondary') return t('gameDirs.secondary')
  return t('gameDirs.custom')
}
async function openLauncherRoot() {
  try {
    await window.electronAPI?.openPath?.(await window.electronAPI?.getLauncherRoot?.())
  } catch { /* 忽略 */ }
}

async function testProxy() {
  if (proxyTesting.value) return
  proxyTesting.value = true
  proxyTestResult.value = ''
  try {
    const useUrl = proxyAutoDetect.value ? '' : proxyUrl.value.trim()
    const res = await window.electronAPI?.testProxy?.(useUrl)
    if (res?.ok) {
      proxyTestOk.value = true
      proxyTestResult.value = t('settings.proxyTestOk', { ms: res.ms })
    } else {
      proxyTestOk.value = false
      proxyTestResult.value = t('settings.proxyTestFail', { msg: res?.error || 'timeout' })
    }
  } catch (e) {
    proxyTestOk.value = false
    proxyTestResult.value = t('settings.proxyTestFail', { msg: e?.message || String(e) })
  } finally {
    proxyTesting.value = false
  }
}

onMounted(() => {
  loadProxyInfo()
  loadRoots()
})

watch(maxMemory, (v) => {
  const clamped = Math.min(32768, Math.max(512, Math.round(v / 512) * 512))
  if (clamped !== v) maxMemory.value = clamped
})

/* ================= 即时生效：改完就写盘，没有「保存」按钮 ================= */
async function apply(field, value) {
  const ok = await persistSettings({ [field]: value })
  status.value = ok === false ? t('settings.saveFailed') : t('settings.autoSaved')
}

async function applyCfKey() {
  const key = String(curseforgeApiKey.value || '').trim()
  await persistSettings({ curseforgeApiKey: key })
  try {
    // 主进程会立刻用新 Key 重新探测能力；渲染层无需额外操作
    await window.electronAPI?.curseforgeSetKey?.(key)
  } catch { /* 忽略 */ }
  status.value = t('settings.autoSaved')
}

async function applyProxy() {
  await persistSettings({
    proxyEnabled: proxyEnabled.value,
    proxyUrl: proxyUrl.value,
    proxyAutoDetect: proxyAutoDetect.value
  })
  // 代理设置立即生效（切换全局 fetch 的 dispatcher）
  try {
    await window.electronAPI?.setProxy?.({
      enabled: proxyEnabled.value,
      url: proxyUrl.value,
      autoDetect: proxyAutoDetect.value
    })
  } catch { /* 忽略 */ }
  status.value = t('settings.autoSaved')
}
</script>

<style scoped>
.panel-settings { height: 100%; overflow-y: auto; }
.settings-card {
  max-width: 720px;
  display: flex;
  flex-direction: column;
}
.sub { font-size: 12px; margin: 4px 0 6px; }
.label { margin: 16px 0 6px; }
.hint { font-size: 11px; margin-top: 4px; opacity: .75; }
.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.status { font-size: 12px; margin-top: 16px; word-break: break-all; opacity: .8; }
.divider {
  height: 1px;
  background: var(--border);
  margin: 22px 0 4px;
}
select.textbox { cursor: pointer; }
.dir-summary { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }
.dir-line {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  font-size: 12px;
}
</style>
