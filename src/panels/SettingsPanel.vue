<template>
  <div class="panel-settings">
    <div class="settings-card">
      <div class="title-xl">{{ t('settings.title') }}</div>

      <!-- 界面语言 -->
      <div class="muted label">{{ t('settings.language') }}</div>
      <select v-model="language" class="textbox" @change="onLanguageChange">
        <option v-for="l in LOCALES" :key="l.id" :value="l.id">{{ l.native }}</option>
      </select>
      <div class="muted hint">{{ t('settings.languageHint') }}</div>

      <div class="divider"></div>

      <div class="muted label">{{ t('settings.gameDir') }}</div>
      <div class="row">
        <input v-model="minecraftRoot" class="textbox" data-ime="off" />
        <button class="btn" @click="browseRoot">{{ t('common.browse') }}</button>
      </div>

      <div class="muted label">{{ t('settings.javaPath') }}</div>
      <div class="row">
        <input v-model="javaPath" class="textbox" data-ime="off" :placeholder="t('settings.javaPlaceholder')" />
        <button class="btn" @click="browseJava">{{ t('common.browse') }}</button>
      </div>

      <label class="checkbox" style="margin-top:14px">
        <input v-model="autoInstallJava" type="checkbox" />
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
      <input v-model.number="maxMemory" class="slider" type="range" min="512" max="32768" step="512" />

      <div class="muted label" style="margin-top:18px">{{ t('settings.downloadThreads') }}</div>
      <select v-model.number="downloadThreads" class="textbox">
        <option v-for="n in THREAD_OPTIONS" :key="n" :value="n">{{ n }}</option>
      </select>
      <div class="muted hint">{{ t('settings.downloadThreadsHint') }}</div>

      <div class="divider"></div>

      <label class="checkbox">
        <input v-model="useMirror" type="checkbox" />
        <span class="box">
          <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        {{ t('settings.useMirror') }}
      </label>

      <div class="muted hint">{{ t('settings.polishHint') }}</div>

      <label class="checkbox" style="margin-top:10px">
        <input v-model="versionIsolation" type="checkbox" />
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
      />
      <div class="muted hint">{{ t('settings.pluginMarketIndexHint') }}</div>

      <div class="divider"></div>

      <!-- 网络代理（"梯子"）：直连国外源超时时使用 -->
      <label class="checkbox">
        <input v-model="proxyEnabled" type="checkbox" />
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
          />
          <button class="btn" :disabled="proxyTesting" @click="testProxy">
            {{ proxyTesting ? t('settings.proxyTesting') : t('settings.proxyTest') }}
          </button>
        </div>
        <label class="checkbox" style="margin-top:10px">
          <input v-model="proxyAutoDetect" type="checkbox" />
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
        <input v-model="memoryOptimize" type="checkbox" />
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
        <input v-model="aiErrorAnalysis" type="checkbox" />
        <span class="box">
          <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        {{ t('settings.aiAnalysis') }}
      </label>
      <div class="muted hint">{{ t('settings.aiAnalysisHint') }}</div>

      <div class="divider"></div>

      <div class="muted label">{{ t('settings.clientId') }}</div>
      <input v-model="clientId" class="textbox" placeholder="Azure application (client) ID" data-ime="off" />

      <button class="btn accent" style="margin-top:24px;align-self:flex-start" @click="save">
        {{ t('settings.save') }}
      </button>
      <div class="muted status">{{ status }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue'
import { store, persistSettings } from '../store/index.js'
import { t, LOCALES } from '../i18n.js'

const minecraftRoot = ref(store.settings.minecraftRoot || '')
const javaPath = ref(store.settings.javaPath || '')
const maxMemory = ref(store.settings.maxMemoryMb || 2048)
const useMirror = ref(store.settings.useMirror ?? false)
const versionIsolation = ref(store.settings.versionIsolation ?? true)
const pluginMarketIndexUrl = ref(store.settings.pluginMarketIndexUrl || '')
const memoryOptimize = ref(store.settings.memoryOptimizeOnLaunch === true)
const clientId = ref(store.settings.microsoftClientId || '')
const language = ref(store.settings.language || 'zh-CN')
const autoInstallJava = ref(store.settings.autoInstallJava !== false)
const aiErrorAnalysis = ref(store.settings.aiErrorAnalysis !== false)
const downloadThreads = ref(store.settings.downloadThreads || 16)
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

onMounted(loadProxyInfo)

watch(maxMemory, (v) => {
  const clamped = Math.min(32768, Math.max(512, Math.round(v / 512) * 512))
  if (clamped !== v) maxMemory.value = clamped
})

/** 语言即时生效（无需点保存） */
async function onLanguageChange() {
  await persistSettings({ language: language.value })
}

async function browseRoot() {
  const dir = await window.electronAPI?.openDirectoryPicker()
  if (dir) minecraftRoot.value = Array.isArray(dir) ? dir[0] : dir
}
async function browseJava() {
  const files = await window.electronAPI?.openFilePicker([{ name: 'Java', extensions: ['exe'] }])
  if (files && files.length) javaPath.value = files[0]
}

async function save() {
  const ok = await persistSettings({
    language: language.value,
    minecraftRoot: minecraftRoot.value,
    javaPath: javaPath.value || null,
    maxMemoryMb: maxMemory.value,
    useMirror: useMirror.value,
    versionIsolation: versionIsolation.value,
    memoryOptimizeOnLaunch: memoryOptimize.value,
    microsoftClientId: clientId.value,
    autoInstallJava: autoInstallJava.value,
    aiErrorAnalysis: aiErrorAnalysis.value,
    downloadThreads: downloadThreads.value,
    pluginMarketIndexUrl: pluginMarketIndexUrl.value.trim(),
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
  status.value = ok === false ? t('settings.saveFailed') : t('settings.saved')
}
</script>

<style scoped>
.panel-settings { height: 100%; overflow-y: auto; }
.settings-card {
  max-width: 720px;
  display: flex;
  flex-direction: column;
}
.label { margin: 16px 0 6px; }
.hint { font-size: 11px; margin-top: 4px; opacity: .75; }
.row { display: flex; gap: 8px; align-items: center; }
.status { font-size: 12px; margin-top: 18px; word-break: break-all; }
.divider {
  height: 1px;
  background: var(--border);
  margin: 22px 0 4px;
}
select.textbox { cursor: pointer; }
</style>
