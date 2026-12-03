<template>
  <div class="panel-launch">
    <!-- 左：已安装版本列表 -->
    <div class="col-versions">
      <button class="btn" style="margin-bottom:10px" @click="refresh">{{ t('launch.refreshInstalled') }}</button>
      <div class="listbox version-list">
        <div
          v-for="v in store.versions"
          :key="v.id"
          class="listbox-item"
          :class="{ selected: v.id === store.selectedVersionId }"
          @click="store.selectedVersionId = v.id"
        >
          <div class="version-row">
            <img class="version-icon" :src="IMG.grass" alt="" />
            <div class="version-meta">
              <div class="version-name ellipsis">{{ v.id }}</div>
              <div class="version-tags">
                <span class="badge">{{ editionLabel(v.type) }}</span>
                <span v-if="loaderOf(v.id)" class="badge accent">{{ loaderOf(v.id) }}</span>
              </div>
            </div>
          </div>
        </div>
        <div v-if="!store.versions.length" class="empty-hint muted">{{ t('launch.noVersions') }}</div>
      </div>
    </div>

    <div class="col-gap"></div>

    <!-- 右：启动卡片 -->
    <div class="card col-main">
      <div class="title-xl">{{ t('launch.title') }}</div>

      <!-- 玩家卡片（PCL 风格带头像耳朵） -->
      <div class="player-card">
        <SkinHead :skin="currentSkin" :size="64" :model="skinModel" />
        <div class="player-info">
          <div class="player-name ellipsis">{{ store.account.playerName || 'Player' }}</div>
          <div class="player-label muted">{{ accountLabel(store.account.source) }}</div>
        </div>
      </div>

      <button class="btn accent launch-btn" :disabled="!selected || launching" @click="launch">
        {{ launching ? t('launch.launching') : t('launch.start') }}
      </button>

      <!-- 进度 + 五阶段 -->
      <div class="progress-wrap">
        <div class="progressbar thick"><span :style="{ width: progress + '%' }"></span></div>
        <div class="progress-meta">
          <span class="muted ellipsis">{{ statusText }}</span>
          <span class="muted">{{ progress }}%</span>
        </div>
        <div class="stage-list">
          <div
            v-for="(st, i) in stages"
            :key="st.id"
            class="stage-item"
            :class="stageClass(i)"
          >
            <span class="stage-dot">
              <template v-if="stageClass(i) === 'done'">✓</template>
              <template v-else-if="stageClass(i) === 'failed'">!</template>
              <template v-else>{{ i + 1 }}</template>
            </span>
            <span class="ellipsis">{{ st.label }}</span>
            <span v-if="i === activeStage && launching" class="spinner stage-spin"></span>
          </div>
        </div>
      </div>

      <div class="muted" style="margin:24px 0 8px">{{ t('launch.versionMgmt') }}</div>

      <div v-if="!confirmDelete" class="actions">
        <button class="btn" :disabled="!selected" @click="confirmDelete = true">{{ t('launch.deleteVersion') }}</button>
        <button class="btn" :disabled="!selected" @click="openFolder('version')">{{ t('launch.openVersionDir') }}</button>
        <button class="btn" :disabled="!selected" @click="openFolder('mods')">{{ t('launch.openModsDir') }}</button>
        <button class="btn" :disabled="!selected" @click="openFolder('resourcepacks')">{{ t('launch.openResourcepacksDir') }}</button>
      </div>
      <div v-else class="confirm-row">
        <span class="muted">{{ t('launch.deleteVersion') }} <b>{{ selected?.id }}</b> ?</span>
        <button class="btn danger" @click="doDelete">{{ t('common.confirm') }}</button>
        <button class="btn" @click="confirmDelete = false">{{ t('common.cancel') }}</button>
      </div>

      <div class="status muted">{{ status }}</div>
    </div>

    <!-- 报错弹窗 + AI 解读 -->
    <div v-if="errorVisible" class="modal-mask" @click.self="closeError">
      <div class="modal">
        <div class="modal-head">
          <div class="err-title">
            <span class="err-ico">!</span>
            <span class="title-l">{{ t('error.title') }}</span>
            <span v-if="analysis" class="badge" :class="analysis.source === 'ai' ? 'accent' : ''">
              {{ analysis.source === 'ai' ? t('error.aiBadge') : t('error.localBadge') }}
            </span>
          </div>
          <button class="icon-close" @click="closeError">✕</button>
        </div>
        <div class="modal-body">
          <div v-if="analyzing" class="analyzing">
            <span class="spinner"></span>
            <span class="muted">{{ t('error.analyzing') }}</span>
          </div>
          <template v-else>
            <div v-if="analysis?.aiError" class="warn-line muted">{{ t('error.aiFailed') }}</div>
            <div class="md" v-html="rendered"></div>
            <div v-if="errorLogs" class="log-block">
              <div class="log-head" @click="showLog = !showLog">
                <span>{{ t('error.detail') }}</span>
                <span class="muted">{{ showLog ? '▲' : '▼' }}</span>
              </div>
              <pre v-if="showLog" class="log-pre">{{ errorLogs }}</pre>
            </div>
            <div v-else class="muted" style="margin-top:10px">{{ t('error.noLog') }}</div>
          </template>
        </div>
        <div class="modal-foot">
          <button class="btn" :disabled="analyzing" @click="runAnalysis">{{ t('error.reanalyze') }}</button>
          <button class="btn accent" @click="closeError">{{ t('common.close') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onActivated, onBeforeUnmount } from 'vue'
import { store, accountLabel } from '../store/index.js'
import { t } from '../i18n.js'
import { IMG } from '../assets.js'
import SkinHead from './SkinHead.vue'

const status = ref(t('common.ready'))
const launching = ref(false)
const progress = ref(0)
const activeStage = ref(-1)
const stageDone = ref(-1)      // 已完成的最高阶段索引
const failed = ref(false)
const confirmDelete = ref(false)
let unsubscribe = null
let resetTimer = null

/* ---------------- 报错弹窗 ---------------- */
const errorVisible = ref(false)
const analyzing = ref(false)
const analysis = ref(null)
const errorLogs = ref('')
const errorPayload = ref({ error: '', exitCode: null, versionId: '' })
const showLog = ref(false)

const selected = computed(() => store.versions.find((v) => v.id === store.selectedVersionId) || null)

const currentSkin = computed(() => {
  const s = store.settings
  if (s.accountSource && s.accountSource !== 'offline') return s.accountSkinUrl || s.offlineSkinPath || ''
  return s.offlineSkinPath || ''
})
const skinModel = computed(() => store.settings.offlineSkinModel || 'classic')

/* ---------------- 五阶段 ---------------- */
const stages = computed(() => [
  { id: 'login', label: t('launch.stage.login') },
  { id: 'files', label: t('launch.stage.files') },
  { id: 'extract', label: t('launch.stage.extract') },
  { id: 'args', label: t('launch.stage.args') },
  { id: 'optimize', label: t('launch.stage.optimize') },
  { id: 'window', label: t('launch.stage.window') }
])

const statusText = computed(() => {
  if (failed.value) return t('launch.failed')
  if (launching.value) return status.value
  return status.value
})

function stageClass(i) {
  if (failed.value && i === activeStage.value) return 'failed'
  if (i < stageDone.value || stageDone.value >= stages.value.length) return 'done'
  if (i === activeStage.value) return 'active'
  return ''
}

/* ---------------- 版本列表 ---------------- */
function editionLabel(type) {
  if (type === 'snapshot') return t('launch.snapshot')
  if (type === 'old_beta' || type === 'old_alpha') return t('launch.old')
  return t('launch.release')
}
function loaderOf(id) {
  const s = String(id || '').toLowerCase()
  if (s.includes('neoforge')) return 'NeoForge'
  if (s.includes('forge')) return 'Forge'
  if (s.includes('fabric')) return 'Fabric'
  if (s.includes('quilt')) return 'Quilt'
  if (s.includes('optifine')) return 'OptiFine'
  return ''
}

async function refresh() {
  if (!window.electronAPI?.getInstalledVersions) return
  try {
    const list = await window.electronAPI.getInstalledVersions()
    const next = Array.isArray(list) ? list : []
    // 若版本列表内容没变，就不要替换数组引用 ——
    // 否则 keep-alive 切回时列表会整体重新渲染并重算高度，
    // 配合过渡动画会明显抖动。
    const same =
      next.length === store.versions.length &&
      next.every((v, i) => v.id === store.versions[i]?.id && v.type === store.versions[i]?.type)
    if (!same) store.versions = next
    if (!store.selectedVersionId && store.versions.length) {
      store.selectedVersionId = store.versions[0].id
    }
    if (store.selectedVersionId && !store.versions.some((v) => v.id === store.selectedVersionId)) {
      store.selectedVersionId = store.versions[0]?.id || ''
    }
  } catch (e) {
    status.value = String(e?.message || e)
  }
}

/* ---------------- 启动 ---------------- */
function resetProgressUi() {
  progress.value = 0
  activeStage.value = -1
  stageDone.value = -1
  failed.value = false
}

async function launch() {
  if (!selected.value || launching.value) return
  clearTimeout(resetTimer)
  launching.value = true
  failed.value = false
  resetProgressUi()
  progress.value = 2
  activeStage.value = 0
  status.value = t('launch.launching')

  try {
    const res = await window.electronAPI.launchGame(selected.value.id, {
      playerName: store.account.playerName
    })
    if (res?.success) {
      stageDone.value = stages.value.length
      activeStage.value = -1
      progress.value = 100
      status.value = t('launch.started')
      // 启动成功后进度条归零（任务栏由后端清理）
      resetTimer = setTimeout(() => {
        progress.value = 0
        stageDone.value = -1
      }, 1400)
    } else {
      onLaunchFailed(res || {})
    }
  } catch (e) {
    onLaunchFailed({ error: e?.message || String(e), logs: e?.logs || '', exitCode: e?.code ?? null, versionId: selected.value?.id })
  } finally {
    launching.value = false
  }
}

function onLaunchFailed(res) {
  failed.value = true
  progress.value = 0
  status.value = `${t('launch.failed')}：${res.error || ''}`
  openError(res)
}

/* ---------------- 报错弹窗 ---------------- */
async function openError(res) {
  errorPayload.value = {
    error: res.error || '',
    exitCode: res.exitCode ?? null,
    versionId: res.versionId || selected.value?.id || ''
  }
  errorLogs.value = res.logs || ''
  analysis.value = null
  showLog.value = false
  errorVisible.value = true
  await runAnalysis()
}

async function runAnalysis() {
  if (!window.electronAPI?.analyzeError) return
  analyzing.value = true
  try {
    const res = await window.electronAPI.analyzeError({
      logs: errorLogs.value,
      error: errorPayload.value.error,
      exitCode: errorPayload.value.exitCode,
      versionId: errorPayload.value.versionId
    })
    analysis.value = res || null
  } catch (e) {
    analysis.value = {
      source: 'local',
      title: t('error.title'),
      content: `**${t('error.reason')}**\n${errorPayload.value.error}\n\n**${t('error.solution')}**\n${String(e?.message || e)}`
    }
  } finally {
    analyzing.value = false
  }
}

function closeError() {
  errorVisible.value = false
}

/** 极简 Markdown 渲染：**加粗**、换行、- 列表 */
const rendered = computed(() => {
  const raw = analysis.value?.content || analysis.value?.title || ''
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return esc(raw)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .split('\n')
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return '<div class="md-gap"></div>'
      if (/^[-*]\s+/.test(trimmed)) return `<div class="md-li">• ${trimmed.replace(/^[-*]\s+/, '')}</div>`
      return `<div>${line}</div>`
    })
    .join('')
})

/* ---------------- 版本管理 ---------------- */
async function openFolder(kind) {
  if (!selected.value || !window.electronAPI) return
  const versionId = selected.value.id
  const map = {
    version: () => window.electronAPI.getVersionDir(versionId),
    mods: () => window.electronAPI.getModsDir(versionId),
    resourcepacks: () => window.electronAPI.getResourcePacksDir(versionId)
  }
  try {
    const dir = map[kind] ? await map[kind]() : null
    if (dir) await window.electronAPI.openPath(dir)
  } catch (e) {
    status.value = String(e?.message || e)
  }
}

async function doDelete() {
  if (!selected.value) return
  const id = selected.value.id
  confirmDelete.value = false
  try {
    const res = await window.electronAPI.deleteVersion(id)
    if (res?.success) {
      status.value = t('launch.deleted', { id })
      await refresh()
    } else {
      status.value = `${t('launch.failed')}：${res?.error || ''}`
    }
  } catch (e) {
    status.value = String(e?.message || e)
  }
}

/* ---------------- 生命周期 ---------------- */
onMounted(async () => {
  await refresh()
  if (window.electronAPI?.onLaunchProgress) {
    unsubscribe = window.electronAPI.onLaunchProgress((msg) => {
      if (!msg) return
      if (msg.message) status.value = msg.message
      if (msg.percent != null) progress.value = Math.max(0, Math.min(100, Math.round(msg.percent)))

      const idx = typeof msg.stageIndex === 'number' ? msg.stageIndex : -1
      if (msg.error) {
        failed.value = true
        if (idx >= 0) activeStage.value = idx
        return
      }
      if (msg.done) {
        // 阶段全部完成（进度归零由 launch() 的定时器负责）
        if (idx >= stages.value.length || idx >= 5) {
          stageDone.value = stages.value.length
          activeStage.value = -1
        } else if (idx >= 0) {
          stageDone.value = Math.max(stageDone.value, idx + 1)
          activeStage.value = -1
        }
        return
      }
      if (idx >= 0) {
        activeStage.value = idx
        stageDone.value = Math.max(stageDone.value, idx)
      }
    })
  }
})
onActivated(() => {
  // 面板被 keep-alive 缓存，切回启动页时刷新已安装版本列表
  refresh()
})
onBeforeUnmount(() => {
  clearTimeout(resetTimer)
  if (typeof unsubscribe === 'function') unsubscribe()
})
</script>

<style scoped>
.panel-launch {
  height: 100%;
  display: grid;
  grid-template-columns: 280px 16px 1fr;
}
.col-versions {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.version-list { flex: 1; }
.version-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.version-icon { width: 24px; height: 24px; object-fit: contain; image-rendering: pixelated; }
.version-meta { min-width: 0; }
.version-name { font-weight: 600; font-size: 13px; }
.version-tags { display: flex; gap: 6px; margin-top: 3px; }
.empty-hint { padding: 16px 10px; font-size: 12px; }

.col-main {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.player-card {
  display: flex;
  align-items: center;
  gap: 14px;
  background: var(--surface-alt);
  border-radius: 12px;
  padding: 16px;
  margin: 4px 0 20px;
}
.player-info { min-width: 0; }
.player-name { font-size: 18px; font-weight: 600; }
.player-label { font-size: 12px; margin-top: 4px; }

.launch-btn {
  margin-top: 6px;
  padding: 13px 0;
  font-size: 16px;
  width: 100%;
}

.progress-wrap { margin-top: 18px; }
.progress-meta {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  margin: 8px 0 12px;
}
.stage-spin { margin-left: auto; width: 14px; height: 14px; }

.actions { display: flex; flex-wrap: wrap; gap: 8px; }
.confirm-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 13px; }
.status { margin-top: 12px; font-size: 12px; word-break: break-all; }

/* ---- 报错弹窗 ---- */
.err-title { display: flex; align-items: center; gap: 10px; min-width: 0; }
.err-ico {
  width: 24px; height: 24px; flex: 0 0 24px;
  border-radius: 50%;
  background: var(--danger-fill); color: #fff;
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 14px;
}
.err-title .title-l { font-size: 16px; font-weight: 600; }
.analyzing { display: flex; align-items: center; gap: 10px; padding: 24px 0; }
.warn-line { font-size: 12px; margin-bottom: 8px; }

.md { font-size: 13px; line-height: 1.7; color: var(--text); }
.md :deep(strong) { color: var(--accent); }
.md-gap { height: 8px; }
.md-li { padding-left: 6px; }

.log-block { margin-top: 14px; border-top: 1px solid var(--border); padding-top: 10px; }
.log-head {
  display: flex; justify-content: space-between; align-items: center;
  cursor: pointer; font-size: 12px; color: var(--text-muted); user-select: none;
}
.log-pre {
  margin-top: 8px;
  max-height: 220px;
  overflow: auto;
  background: var(--surface-alt);
  border-radius: 8px;
  padding: 10px;
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
