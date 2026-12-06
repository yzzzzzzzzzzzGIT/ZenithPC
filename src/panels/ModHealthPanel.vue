<template>
  <div class="mod-health">
    <div class="group-head">
      <div class="title-md">{{ activeTab === 'update' ? t('modupdate.title') : t('modhealth.title') }}</div>
      <div class="line"></div>
      <select v-model="instanceId" class="textbox mini-select" @change="runScan">
        <option value="">{{ t('modhealth.defaultMc') }}</option>
        <option v-for="ins in instances" :key="ins.id" :value="ins.id">{{ ins.name }}</option>
      </select>
      <button v-if="activeTab === 'health'" class="btn ghost tiny" :disabled="busy" @click="runScan">
        {{ busy ? t('modhealth.scanning') : t('modhealth.scan') }}
      </button>
      <button v-else class="btn ghost tiny" :disabled="updateBusy" @click="checkUpdates">
        {{ updateBusy ? t('modupdate.checking') : t('modupdate.check') }}
      </button>
    </div>

    <!-- 分段切换：体检 / 更新 -->
    <div class="mh-tabs">
      <button class="mh-tab" :class="{ active: activeTab === 'health' }" @click="activeTab = 'health'">
        {{ t('modhealth.title') }}
      </button>
      <button class="mh-tab" :class="{ active: activeTab === 'update' }" @click="activeTab = 'update'">
        {{ t('modupdate.title') }}
      </button>
    </div>

    <!-- ========== 体检区块 ========== -->
    <template v-if="activeTab === 'health'">
    <!-- 概览 -->
    <div v-if="report" class="mh-summary">
      <span class="mh-stat">{{ t('modhealth.total', { n: report.total }) }}</span>
      <span class="mh-stat ok" v-if="!report.summary.error && !report.summary.warn">
        {{ t('modhealth.allGood') }}
      </span>
      <span v-else class="mh-stat">
        <span class="err" v-if="report.summary.error">{{ t('modhealth.errorCount', { n: report.summary.error }) }}</span>
        <span class="warn" v-if="report.summary.warn">{{ t('modhealth.warnCount', { n: report.summary.warn }) }}</span>
      </span>
      <span class="muted mh-dir">{{ report.modsDir }}</span>
    </div>

    <!-- 问题列表 -->
    <div v-if="report && report.issues.length" class="mh-issues">
      <div v-for="(issue, i) in report.issues" :key="i" class="mh-issue" :class="issue.severity">
        <span class="mh-badge">{{ issue.severity === 'error' ? '!' : '△' }}</span>
        <div class="mh-issue-body">
          <div class="mh-issue-msg">{{ issue.message }}</div>
          <div class="muted mh-issue-kind">{{ kindLabel(issue.kind) }}</div>
        </div>
      </div>
    </div>
    <div v-else-if="report && !report.issues.length" class="muted empty">
      {{ t('modhealth.noIssues') }}
    </div>
    <div v-else-if="!report" class="muted empty">
      {{ t('modhealth.hint') }}
    </div>

    <!-- 修复操作 -->
    <div v-if="report && (report.summary.error || report.summary.warn)" class="mh-actions">
      <button
        v-if="hasMissing"
        class="btn accent"
        :disabled="busy"
        @click="installMissing"
      >
        {{ busy ? t('modhealth.installing') : t('modhealth.installMissing') }}
      </button>
      <button
        v-if="hasDuplicate"
        class="btn"
        :disabled="busy"
        @click="repair({ deleteDuplicates: true })"
      >
        {{ t('modhealth.removeDuplicates') }}
      </button>
      <button
        v-if="hasBroken"
        class="btn"
        :disabled="busy"
        @click="repair({ deleteBroken: true })"
      >
        {{ t('modhealth.removeBroken') }}
      </button>
    </div>

    <div v-if="status" class="muted status">{{ status }}</div>

    <!-- 模组清单 -->
    <details v-if="report && report.mods.length" class="mh-list-box">
      <summary class="muted">{{ t('modhealth.modList', { n: report.mods.filter(m => m.modId).length }) }}</summary>
      <div class="mh-list">
        <div v-for="m in report.mods" :key="m.file" class="mh-mod">
          <span class="mh-mod-name">{{ m.name || m.file }}</span>
          <span class="muted mh-mod-ver">{{ m.version || '—' }}</span>
          <span v-if="m.loader" class="mh-mod-loader">{{ m.loader }}</span>
        </div>
      </div>
    </details>
    </template>

    <!-- ========== 更新区块 ========== -->
    <template v-if="activeTab === 'update'">
      <div v-if="updatesReport" class="mh-summary">
        <span class="mh-stat">{{ t('modupdate.total', { n: updatesReport.total }) }}</span>
        <span v-if="!updatesReport.updates.length" class="mh-stat ok">
          {{ t('modupdate.noUpdates') }}
        </span>
        <span v-else class="mh-stat">
          <span class="err" v-if="updatesReport.summary.risky">{{ t('modupdate.level.risky') }} {{ updatesReport.summary.risky }}</span>
          <span class="warn" v-if="updatesReport.summary.caution">{{ t('modupdate.level.caution') }} {{ updatesReport.summary.caution }}</span>
          <span style="color: #57b36b" v-if="updatesReport.summary.safe">{{ t('modupdate.level.safe') }} {{ updatesReport.summary.safe }}</span>
        </span>
      </div>
      <div v-if="updatesReport && updatesReport.updates.length" class="mu-list">
        <div v-for="u in updatesReport.updates" :key="u.projectId" class="mu-item" :class="'mu-' + u.level">
          <div class="mu-head">
            <span class="mu-name">{{ u.modName }}</span>
            <span class="mu-level" :class="'mu-level-' + u.level">{{ t('modupdate.level.' + u.level) }}</span>
          </div>
          <div class="mu-versions">
            <span class="mu-ver-current">{{ u.currentVersion }}</span>
            <span class="mu-arrow">→</span>
            <span class="mu-ver-latest">{{ u.latestVersion }}</span>
          </div>
          <div class="muted mu-reason">{{ u.reason }}</div>
        </div>
      </div>
      <div v-else-if="updatesReport && !updatesReport.updates.length" class="muted empty">
        {{ t('modupdate.noUpdates') }}
      </div>
      <div v-else class="muted empty">
        {{ t('modhealth.hint') }}
      </div>
      <div v-if="updatesReport && updatesReport.updates.length" class="mh-actions">
        <button class="btn accent" :disabled="updateBusy" @click="applyUpdates(false)">
          {{ updateBusy ? t('modupdate.applying') : t('modupdate.apply') }}
        </button>
        <button class="btn" :disabled="updateBusy" @click="applyUpdates(true)">
          {{ t('modupdate.applyAll') }}
        </button>
      </div>
      <div v-if="updateStatus" class="muted status">{{ updateStatus }}</div>
    </template>
  </div>
</template>

<script setup>
/**
 * ModHealthPanel —— 模组体检
 *
 * 扫描实例 mods/ 目录，检测：缺少前置、重复安装、损坏 / 空文件。
 * 支持一键补前置 / 删重复 / 删损坏。
 */
import { ref, computed, onMounted } from 'vue'
import { t } from '../i18n.js'

const instances = ref([])
const instanceId = ref('')
const report = ref(null)
const busy = ref(false)
const status = ref('')

/* ---------- 模组更新 ---------- */
const activeTab = ref('health')
const updatesReport = ref(null)
const updateBusy = ref(false)
const updateStatus = ref('')
let instanceMeta = { gameVersion: '', loader: '', loaderVersion: '' }

const hasMissing = computed(() => !!report.value?.issues.some((i) => i.kind === 'missing_dependency'))
const hasDuplicate = computed(() => !!report.value?.issues.some((i) => i.kind === 'duplicate'))
const hasBroken = computed(() => !!report.value?.issues.some((i) => i.kind === 'broken' || i.kind === 'empty'))

function kindLabel(kind) {
  const map = {
    missing_dependency: t('modhealth.kind.missing'),
    duplicate: t('modhealth.kind.duplicate'),
    broken: t('modhealth.kind.broken'),
    empty: t('modhealth.kind.empty')
  }
  return map[kind] || kind
}

async function loadInstances() {
  try {
    instances.value = (await window.electronAPI?.listInstances?.()) || []
  } catch {
    instances.value = []
  }
}

async function runScan() {
  if (busy.value) return
  busy.value = true
  status.value = ''
  try {
    report.value = await window.electronAPI?.scanModHealth?.(instanceId.value)
  } catch (e) {
    status.value = String(e?.message || e)
  } finally {
    busy.value = false
  }
}

async function installMissing() {
  if (busy.value || !report.value) return
  const modIds = report.value.issues
    .filter((i) => i.kind === 'missing_dependency' && i.modId)
    .map((i) => i.modId)
  if (!modIds.length) return
  busy.value = true
  status.value = t('modhealth.installingMissing', { n: modIds.length })
  try {
    const res = await window.electronAPI?.installMissingMods?.(instanceId.value, modIds)
    const ok = (res?.installed || []).length
    const fail = (res?.failed || []).length
    status.value = t('modhealth.installedResult', { ok, fail })
    await runScan()
  } catch (e) {
    status.value = String(e?.message || e)
  } finally {
    busy.value = false
  }
}

async function repair(actions) {
  if (busy.value) return
  busy.value = true
  status.value = t('modhealth.repairing')
  try {
    const res = await window.electronAPI?.repairModHealth?.(instanceId.value, actions)
    status.value = t('modhealth.repairResult', { n: (res?.deleted || []).length })
    await runScan()
  } catch (e) {
    status.value = String(e?.message || e)
  } finally {
    busy.value = false
  }
}

async function loadInstanceMeta() {
  try {
    instanceMeta = (await window.electronAPI?.getInstanceMeta?.(instanceId.value)) || {}
  } catch {
    instanceMeta = {}
  }
}

async function checkUpdates() {
  if (updateBusy.value) return
  updateBusy.value = true
  updateStatus.value = ''
  try {
    await loadInstanceMeta()
    updatesReport.value = await window.electronAPI?.checkModUpdates?.(
      instanceId.value,
      instanceMeta?.gameVersion || '',
      instanceMeta?.loader || ''
    )
  } catch (e) {
    updateStatus.value = String(e?.message || e)
  } finally {
    updateBusy.value = false
  }
}

async function applyUpdates(forceAll) {
  if (updateBusy.value || !updatesReport.value) return
  const updates = (updatesReport.value.updates || []).filter((u) => forceAll || u.level === 'safe')
  if (!updates.length) {
    updateStatus.value = forceAll ? '没有可更新的项目' : '没有「安全更新」级别的项目'
    return
  }
  updateBusy.value = true
  updateStatus.value = t('modupdate.applying')
  try {
    const res = await window.electronAPI?.applyModUpdates?.(instanceId.value, updates)
    // 主进程返回 { success: boolean, updated: [], failed: [] }
    const okList = Array.isArray(res?.updated) ? res.updated : []
    const failList = Array.isArray(res?.failed) ? res.failed : []
    const ok = okList.length
    const fail = failList.length
    updateStatus.value = t('modupdate.result', { ok, fail })
    if (res?.error) updateStatus.value += '：' + res.error
    await checkUpdates()
  } catch (e) {
    updateStatus.value = String(e?.message || e)
  } finally {
    updateBusy.value = false
  }
}

function onInstanceChange() {
  report.value = null
  updatesReport.value = null
  status.value = ''
  updateStatus.value = ''
}

onMounted(loadInstances)
</script>

<style scoped>
.mod-health { display: flex; flex-direction: column; gap: 12px; }
.mini-select { max-width: 180px; }
.mh-summary { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-size: 13px; }
.mh-stat { font-weight: 600; }
.mh-stat.ok { color: #57b36b; }
.mh-stat .err { color: #e06c75; margin-right: 10px; }
.mh-stat .warn { color: #d9a441; }
.mh-dir { font-size: 11px; word-break: break-all; }
.mh-issues { display: flex; flex-direction: column; gap: 8px; }
.mh-issue {
  display: flex; gap: 10px; align-items: flex-start;
  padding: 10px 12px; border-radius: 12px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  background: rgba(var(--surface-alt-rgb), 0.5);
}
.mh-issue.error { border-color: rgba(224, 108, 117, 0.5); }
.mh-issue.warn { border-color: rgba(217, 164, 65, 0.5); }
.mh-badge {
  flex: 0 0 auto; width: 18px; height: 18px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 700; color: #fff;
}
.mh-issue.error .mh-badge { background: #e06c75; }
.mh-issue.warn .mh-badge { background: #d9a441; }
.mh-issue-body { flex: 1; min-width: 0; }
.mh-issue-msg { font-size: 13px; }
.mh-issue-kind { font-size: 11px; margin-top: 2px; }
.mh-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 4px; }
.mh-list-box { margin-top: 8px; }
.mh-list-box summary { cursor: pointer; font-size: 12px; }
.mh-list { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
.mh-mod {
  display: flex; align-items: center; gap: 10px;
  padding: 6px 10px; border-radius: 9px;
  background: rgba(var(--surface-alt-rgb), 0.4);
  font-size: 12px;
}
.mh-mod-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mh-mod-ver { flex: 0 0 auto; }
.mh-mod-loader {
  flex: 0 0 auto; font-size: 10px; padding: 1px 6px; border-radius: 999px;
  background: rgba(var(--accent-rgb), 0.15); color: var(--accent);
}
.mh-tabs { display: flex; gap: 4px; margin: 4px 0 8px; border-bottom: 1px solid rgba(var(--border-rgb), 0.6); }
.mh-tab {
  padding: 8px 18px; font-size: 13px; background: transparent; border: none;
  border-bottom: 2px solid transparent; color: var(--text-muted); cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}
.mh-tab:hover { color: var(--text); }
.mh-tab.active { color: var(--accent); border-bottom-color: var(--accent); font-weight: 600; }
.mu-list { display: flex; flex-direction: column; gap: 8px; }
.mu-item {
  padding: 10px 12px; border-radius: 12px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  background: rgba(var(--surface-alt-rgb), 0.5);
  display: flex; flex-direction: column; gap: 4px;
}
.mu-safe { border-color: rgba(87, 179, 107, 0.5); }
.mu-caution { border-color: rgba(217, 164, 65, 0.5); }
.mu-risky { border-color: rgba(224, 108, 117, 0.5); }
.mu-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.mu-name { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mu-level { font-size: 10px; padding: 1px 8px; border-radius: 999px; flex-shrink: 0; }
.mu-level-safe { background: rgba(87, 179, 107, 0.15); color: #57b36b; }
.mu-level-caution { background: rgba(217, 164, 65, 0.15); color: #d9a441; }
.mu-level-risky { background: rgba(224, 108, 117, 0.15); color: #e06c75; }
.mu-versions { font-size: 12px; display: flex; align-items: center; gap: 6px; color: var(--text-muted); }
.mu-ver-current { text-decoration: line-through; }
.mu-ver-latest { color: var(--accent); font-weight: 600; }
.mu-arrow { opacity: 0.6; }
.mu-reason { font-size: 11px; }
</style>

