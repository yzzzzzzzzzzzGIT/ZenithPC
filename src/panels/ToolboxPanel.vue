<template>
  <div class="panel-toolbox">
    <div class="tb-head">
      <div>
        <div class="title-xl">{{ t('toolbox.title') }}</div>
        <div class="muted sub">{{ t('toolbox.subtitle') }}</div>
      </div>
      <button class="btn ghost tiny" :disabled="busy" @click="refresh">{{ t('toolbox.refresh') }}</button>
    </div>

    <!-- 标签页 -->
    <div class="segmented tabs">
      <button
        v-for="tab in TABS"
        :key="tab.id"
        class="seg"
        :class="{ active: active === tab.id }"
        @click="switchTab(tab.id)"
      >
        {{ t(tab.key) }}
      </button>
    </div>

    <div class="tb-body">
      <!-- ================= 模组体检 ================= -->
      <section v-if="active === 'modhealth'">
        <ModHealthPanel />
      </section>

      <!-- ================= 存档时光机 ================= -->
      <section v-else-if="active === 'timemachine'">
        <SaveTimeMachinePanel />
      </section>

      <!-- ================= 备份 / 还原 ================= -->
      <section v-else-if="active === 'backups'">
        <div class="group-head">
          <div class="title-md">{{ t('backups.create') }}</div>
          <div class="line"></div>
          <button class="btn ghost tiny" @click="openBackupsFolder">{{ t('toolbox.openFolder') }}</button>
        </div>

        <div class="form-grid">
          <label class="field">
            <span class="muted">{{ t('backups.kind') }}</span>
            <select v-model="backupForm.kind" class="textbox">
              <option value="world">{{ t('backups.kind.world') }}</option>
              <option value="instance">{{ t('backups.kind.instance') }}</option>
              <option value="version">{{ t('backups.kind.version') }}</option>
            </select>
          </label>
          <label class="field">
            <span class="muted">{{ t('backups.target') }}</span>
            <select v-model="backupForm.instanceId" class="textbox">
              <option value="">（默认 .minecraft）</option>
              <option v-for="ins in instances" :key="ins.id" :value="ins.id">{{ ins.name }}</option>
            </select>
          </label>
          <label v-if="backupForm.kind === 'world'" class="field">
            <span class="muted">{{ t('backups.world') }}</span>
            <select v-model="backupForm.worldName" class="textbox">
              <option value="">—</option>
              <option v-for="w in worlds" :key="w" :value="w">{{ w }}</option>
            </select>
          </label>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn accent" :disabled="busy" @click="createBackup">
            {{ busy ? t('backups.creating') : t('backups.create') }}
          </button>
        </div>
        <div class="muted hint">{{ t('backups.hint') }}</div>

        <div class="group-head" style="margin-top:22px">
          <div class="title-md">{{ t('backups.list') }}</div>
          <div class="line"></div>
        </div>
        <div v-if="!backups.length" class="muted empty">{{ t('toolbox.empty') }}</div>
        <table v-else class="tb-table">
          <thead>
            <tr>
              <th>{{ t('backups.name') }}</th>
              <th>{{ t('backups.kind') }}</th>
              <th>{{ t('backups.size') }}</th>
              <th>{{ t('backups.time') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in backups" :key="b.id">
              <td class="ellipsis">{{ b.name }}</td>
              <td>{{ b.kind }}</td>
              <td>{{ fmtSize(b.size) }}</td>
              <td>{{ fmtTime(b.created) }}</td>
              <td class="cell-actions">
                <button class="btn ghost tiny" @click="restoreBackup(b)">{{ t('backups.restore') }}</button>
                <button class="btn danger tiny" @click="removeBackup(b)">{{ t('backups.remove') }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- ================= 崩溃分析 ================= -->
      <section v-else-if="active === 'crash'">
        <div class="group-head">
          <div class="title-md">{{ t('crash.list') }}</div>
          <div class="line"></div>
          <select v-model="crashInstance" class="textbox mini-select" @change="loadCrashes">
            <option value="">（默认 .minecraft）</option>
            <option v-for="ins in instances" :key="ins.id" :value="ins.id">{{ ins.name }}</option>
          </select>
          <button class="btn ghost tiny" @click="loadCrashes">{{ t('crash.refresh') }}</button>
          <button class="btn ghost tiny" @click="openCrashFolder">{{ t('toolbox.openFolder') }}</button>
        </div>

        <div v-if="!crashes.length" class="muted empty">{{ t('crash.empty') }}</div>
        <div v-else class="crash-list">
          <button
            v-for="c in crashes"
            :key="c.path"
            class="crash-item"
            :class="{ active: crashFile === c.path }"
            @click="pickCrash(c)"
          >
            <span class="ellipsis">{{ c.name }}</span>
            <span class="muted tiny-text">{{ fmtSize(c.size) }} · {{ fmtTime(c.time) }}</span>
          </button>
        </div>

        <div v-if="crashFile" class="row ai-actions" style="margin-top:14px">
          <button class="btn accent" :disabled="busy" @click="analyzeCrash">
            {{ busy ? t('crash.analyzing') : t('crash.analyze') }}
          </button>
          <label class="checkbox" :class="{ disabled: busy }">
            <input v-model="useAi" type="checkbox" :disabled="busy" />
            <span class="box">
              <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
                <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
            {{ t('crash.useAi') }}
          </label>
        </div>

        <div v-if="diagnosis" class="diag">
          <div class="title-md" style="margin:16px 0 8px">{{ t('crash.diagnosis') }}</div>
          <div v-if="diagnosis.local && diagnosis.local.exception" class="muted mono">
            {{ diagnosis.local.exception }}
          </div>
          <div v-for="(it, i) in (diagnosis.local && diagnosis.local.items) || []" :key="i" class="diag-item">
            <div class="diag-reason">{{ it.reason }}</div>
            <div class="muted diag-sol">{{ it.solution }}</div>
          </div>
          <div v-if="diagnosis.ai && !diagnosis.ai.error" class="notice accent" style="margin-top:12px">
            <span class="dot"></span>
            <span class="pre-wrap">{{ diagnosis.ai.summary || diagnosis.ai.text || diagnosis.ai }}</span>
          </div>
        </div>

        <details v-if="crashText" class="log-box">
          <summary class="muted">原始日志</summary>
          <pre class="mono log-pre">{{ crashText }}</pre>
        </details>
      </section>

      <!-- ================= 服务器列表 ================= -->
      <section v-else-if="active === 'servers'">
        <div class="group-head">
          <div class="title-md">{{ t('servers.list') }}</div>
          <div class="line"></div>
          <select v-model="serverInstance" class="textbox mini-select" @change="loadServers">
            <option value="">（默认 .minecraft）</option>
            <option v-for="ins in instances" :key="ins.id" :value="ins.id">{{ ins.name }}</option>
          </select>
          <button class="btn ghost tiny" @click="openServersFolder">{{ t('toolbox.openFolder') }}</button>
        </div>

        <div v-if="!servers.length" class="muted empty">{{ t('servers.empty') }}</div>
        <div v-else class="srv-list">
          <div v-for="s in servers" :key="s.index" class="srv-row">
            <div class="srv-main">
              <div class="inst-name">{{ s.name }}</div>
              <div class="muted inst-meta">{{ s.ip }}</div>
            </div>
            <div class="inst-actions">
              <button class="btn ghost tiny" @click="quickJoin(s)">{{ t('servers.quickJoin') }}</button>
              <button class="btn danger tiny" @click="removeServer(s)">{{ t('servers.remove') }}</button>
            </div>
          </div>
        </div>

        <div class="group-head" style="margin-top:22px">
          <div class="title-md">{{ t('servers.add') }}</div>
          <div class="line"></div>
        </div>
        <div class="form-grid">
          <label class="field">
            <span class="muted">{{ t('servers.name') }}</span>
            <input v-model="newServer.name" class="textbox" />
          </label>
          <label class="field">
            <span class="muted">{{ t('servers.address') }}</span>
            <input v-model="newServer.ip" class="textbox" placeholder="play.example.com" />
          </label>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn accent" :disabled="busy" @click="addServer">{{ t('servers.save') }}</button>
          <button class="btn ghost" :disabled="busy || !servers.length" @click="clearServers">{{ t('servers.clear') }}</button>
        </div>
        <div class="muted hint">{{ t('servers.hint') }}</div>
        <div class="muted hint">{{ t('servers.quickJoinHint') }}</div>
      </section>

      <!-- ================= 整合包导入 ================= -->
      <section v-else-if="active === 'modpack'">
        <div class="group-head">
          <div class="title-md">{{ t('modpack.choose') }}</div>
          <div class="line"></div>
        </div>
        <div class="row">
          <button class="btn" @click="pickModpack">{{ t('modpack.choose') }}</button>
          <span class="muted ellipsis file-path">{{ modpackPath || '—' }}</span>
        </div>

        <div v-if="modpackInfo" class="mp-info">
          <div class="title-md" style="margin:16px 0 8px">{{ t('modpack.info') }}</div>
          <div class="kv"><span class="muted">{{ t('modpack.format') }}</span><span>{{ modpackInfo.format }}</span></div>
          <div class="kv"><span class="muted">{{ t('modpack.name') }}</span><span>{{ modpackInfo.name }}</span></div>
          <div class="kv"><span class="muted">{{ t('modpack.version') }}</span><span>{{ modpackInfo.version || '—' }}</span></div>
          <div class="kv"><span class="muted">{{ t('modpack.gameVersion') }}</span><span>{{ modpackInfo.gameVersion || '—' }}</span></div>
          <div class="kv"><span class="muted">{{ t('modpack.loader') }}</span><span>{{ modpackInfo.loader }} {{ modpackInfo.loaderVersion }}</span></div>
          <div class="kv"><span class="muted">{{ t('modpack.files') }}</span><span>{{ (modpackInfo.files || []).length }}</span></div>

          <div class="form-grid" style="margin-top:14px">
            <label class="field">
              <span class="muted">{{ t('modpack.target') }}</span>
              <select v-model="modpackTarget" class="textbox">
                <option value="">（默认：当前选中实例）</option>
                <option v-for="ins in instances" :key="ins.id" :value="ins.id">{{ ins.name }}</option>
              </select>
            </label>
          </div>
          <label class="checkbox" style="margin-top:10px">
            <input v-model="modpackOptional" type="checkbox" />
            <span class="box">
              <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
                <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
            {{ t('modpack.includeOptional') }}
          </label>

          <div class="row" style="margin-top:14px">
            <button class="btn accent" :disabled="busy" @click="importModpack">
              {{ busy ? t('modpack.importing') : t('modpack.import') }}
            </button>
          </div>
          <div v-if="progressText" class="muted hint">{{ progressText }}</div>
        </div>
        <div class="muted hint">{{ t('modpack.hint') }}</div>
      </section>

      <!-- ================= Java 管理 ================= -->
      <section v-else-if="active === 'java'">
        <div class="group-head">
          <div class="title-md">{{ t('java.detected') }}</div>
          <div class="line"></div>
          <button class="btn ghost tiny" :disabled="busy" @click="loadJava">{{ t('toolbox.refresh') }}</button>
          <button class="btn ghost tiny" :disabled="busy" @click="pickJavaFile">{{ t('java.pickFile') }}</button>
        </div>
        <div class="muted hint">{{ t('java.autoScanHint') }}</div>

        <div v-if="!javas.length" class="muted empty">{{ t('java.none') }}</div>
        <table v-else class="tb-table">
          <thead>
            <tr>
              <th>{{ t('java.version') }}</th>
              <th>{{ t('java.path') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="j in javas" :key="j.javaPath" :class="{ picked: isSuitable(j) }">
              <td>
                Java {{ j.major }}（{{ j.version }}）
                <span v-if="isSuitable(j)" class="badge accent" style="margin-left:6px">{{ t('java.autoPicked') }}</span>
              </td>
              <td class="ellipsis mono">{{ j.javaPath }}</td>
              <td class="cell-actions">
                <button class="btn ghost tiny" @click="selectJava(j)">{{ t('java.select') }}</button>
              </td>
            </tr>
          </tbody>
        </table>
        <div class="muted hint" style="margin-top:10px">
          {{ currentJavaPath ? t('java.currentIs', { path: currentJavaPath }) : t('java.currentAuto') }}
        </div>
        <div class="group-head" style="margin-top:22px">
          <div class="title-md">{{ t('java.manualInstall') }}</div>
          <div class="line"></div>
        </div>
        <div class="row">
          <select v-model.number="javaMajor" class="textbox mini-input">
            <option v-for="v in javaVersions" :key="v" :value="v">Java {{ v }}</option>
          </select>
          <button class="btn accent" :disabled="busy" @click="ensureJava">
            {{ busy ? t('java.ensuring') : t('java.install') }}
          </button>
        </div>
        <div v-if="progressText" class="muted hint">{{ progressText }}</div>
        <div class="muted hint">{{ t('java.manualHint') }}</div>
      </section>

      <!-- ================= 游戏目录（主用 / 备用 / 自定义） ================= -->
      <section v-else-if="active === 'dirs'">
        <div class="group-head">
          <div class="title-md">{{ t('launch.gameDirs') }}</div>
          <div class="line"></div>
          <button class="btn ghost tiny" :disabled="busy" @click="addDir">{{ t('launch.addDir') }}</button>
          <button class="btn ghost tiny" :disabled="busy" @click="refresh">{{ t('toolbox.refresh') }}</button>
        </div>
        <div class="muted hint">{{ t('gameDirs.hint') }}</div>

        <div class="dir-list">
          <div v-for="root in roots" :key="root.id" class="dir-card" :class="{ active: root.active }">
            <div class="dir-card-main">
              <div class="dir-card-name">
                {{ rootLabel(root) }}
                <span class="badge soft">{{ rootRoleLabel(root.role) }}</span>
                <span v-if="root.active" class="badge accent">{{ t('gameDirs.inUse') }}</span>
              </div>
              <div class="muted mono ellipsis dir-card-path">{{ root.path }}</div>
              <div class="muted tiny-text">{{ t('gameDirs.count', { n: root.versions || 0 }) }}</div>
            </div>
            <div class="dir-card-actions">
              <button class="btn ghost tiny" @click="openRoot(root)">{{ t('toolbox.openFolder') }}</button>
              <button v-if="root.role === 'custom'" class="btn danger tiny" @click="removeRoot(root)">
                {{ t('common.remove') }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>

    <div v-if="status" class="muted status-bar">{{ status }}</div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onActivated, onUnmounted } from 'vue'
import { t, locale } from '../i18n.js'
import { store, persistSettings } from '../store/index.js'
import ModHealthPanel from './ModHealthPanel.vue'
import SaveTimeMachinePanel from './SaveTimeMachinePanel.vue'

const TABS = [
  { id: 'modhealth', key: 'toolbox.tab.modhealth' },
  { id: 'dirs', key: 'toolbox.tab.dirs' },
  { id: 'timemachine', key: 'toolbox.tab.timemachine' },
  { id: 'backups', key: 'toolbox.tab.backups' },
  { id: 'crash', key: 'toolbox.tab.crash' },
  { id: 'servers', key: 'toolbox.tab.servers' },
  { id: 'modpack', key: 'toolbox.tab.modpack' },
  { id: 'java', key: 'toolbox.tab.java' }
]

const active = ref('dirs')
const busy = ref(false)
const status = ref('')
const progressText = ref('')

const instances = ref([])
const selectedInstance = ref('')
const worlds = ref([])
const conflicts = ref(null)

const newInstance = reactive({ id: '', name: '', notes: '' })

const backups = ref([])
const backupForm = reactive({ kind: 'world', instanceId: '', worldName: '' })

const crashes = ref([])
const crashInstance = ref('')
const crashFile = ref('')
const crashText = ref('')
const diagnosis = ref(null)
const useAi = ref(true)

const servers = ref([])
const serverInstance = ref('')
const newServer = reactive({ name: '', ip: '' })

const modpackPath = ref('')
const modpackInfo = ref(null)
const modpackTarget = ref('')
const modpackOptional = ref(false)

const javas = ref([])
const javaMajor = ref(17)
/** 可手动安装的 Java 主版本（与 Adoptium 发布对齐） */
const javaVersions = [8, 11, 17, 21, 24]
/** 每个主版本自动挑选出的「最合适」Java（供表格标注） */
const javaSuitable = ref([])
/** 当前手选的 Java（空表示自动匹配） */
const currentJavaPath = ref(store.settings.javaPath || '')

/** 游戏目录列表（主用 / 备用 / 自定义） */
const roots = ref([])

function rootLabel(root) {
  if (root.role === 'primary') return t('launch.dirPrimary')
  if (root.role === 'secondary') return t('launch.dirSecondary')
  return root.name || root.path
}
function rootRoleLabel(role) {
  if (role === 'primary') return t('gameDirs.primary')
  if (role === 'secondary') return t('gameDirs.secondary')
  return t('gameDirs.custom')
}
async function loadRoots() {
  try {
    roots.value = (await api()?.listGameRoots?.()) || []
  } catch {
    roots.value = []
  }
}
async function addDir() {
  try {
    const dir = await api()?.openDirectoryPicker?.()
    const path = Array.isArray(dir) ? dir[0] : dir
    if (!path) return
    busy.value = true
    const res = await api()?.addGameRoot?.({ path })
    if (res && res.success === false) {
      fail(res.error || t('launch.addDirFailed'))
      return
    }
    await loadRoots()
    ok(t('launch.addDirDone'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function removeRoot(root) {
  if (!window.confirm(t('launch.removeDirConfirm', { name: rootLabel(root) }))) return
  busy.value = true
  try {
    const res = await api()?.removeGameRoot?.(root.id)
    if (res && res.success === false) {
      fail(res.error || '')
      return
    }
    await loadRoots()
    ok(t('launch.removeDir'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function openRoot(root) {
  try {
    await api()?.openGameRoot?.(root.id)
  } catch {
    /* 忽略 */
  }
}

const appVersion = ref('')
const updateResult = ref(null)
const updateFile = ref('')

const api = () => (typeof window !== 'undefined' ? window.electronAPI : null)

/* ---------------- 通用 ---------------- */
function fmtSize(n) {
  const v = Number(n) || 0
  if (v < 1024) return v + ' B'
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB'
  if (v < 1024 * 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + ' MB'
  return (v / 1024 / 1024 / 1024).toFixed(2) + ' GB'
}
function fmtTime(ms) {
  const v = Number(ms) || 0
  if (!v) return t('instances.never')
  try {
    return new Date(v).toLocaleString(locale.value === 'en-US' ? 'en-US' : 'zh-CN')
  } catch {
    return '—'
  }
}
function ok(msg) {
  status.value = msg || t('toolbox.success')
}
function fail(err) {
  status.value = typeof err === 'string' ? err : err?.message || t('toolbox.failed')
}

/* ---------------- 数据加载 ---------------- */
async function loadInstances() {
  try {
    instances.value = (await api()?.listInstances?.()) || []
    if (!selectedInstance.value && instances.value.length) selectedInstance.value = instances.value[0].id
  } catch (e) {
    instances.value = []
  }
}
async function loadWorlds() {
  if (!selectedInstance.value) {
    worlds.value = []
    return
  }
  try {
    worlds.value = (await api()?.instanceWorlds?.(selectedInstance.value)) || []
  } catch {
    worlds.value = []
  }
}
async function loadBackups() {
  try {
    backups.value = (await api()?.listBackups?.()) || []
  } catch {
    backups.value = []
  }
}
async function loadCrashes() {
  try {
    crashes.value = (await api()?.listCrashes?.(crashInstance.value)) || []
  } catch {
    crashes.value = []
  }
  crashFile.value = ''
  crashText.value = ''
  diagnosis.value = null
}
async function loadServers() {
  try {
    servers.value = (await api()?.listServers?.(serverInstance.value)) || []
  } catch {
    servers.value = []
  }
}
async function loadJava() {
  busy.value = true
  try {
    // 自动扫描全部已安装的 Java（含启动器自带运行时 / 官方启动器 runtime / 各启动器缓存目录）
    javas.value = (await api()?.detectJava?.()) || []
    // 每个主版本自动挑一个最合适的，在表格里标出来
    javaSuitable.value = (await api()?.detectSuitableJava?.()) || []
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}

/** 该 Java 是否是「自动为这个主版本选中的那个」 */
function isSuitable(j) {
  return javaSuitable.value.some((s) => s.javaPath === j.javaPath)
}

async function refresh() {
  busy.value = true
  status.value = ''
  try {
    await loadRoots()
    await loadInstances()
    await loadBackups()
    await loadCrashes()
    await loadServers()
    await loadWorlds()
    appVersion.value = (await api()?.getAppVersion?.()) || ''
  } finally {
    busy.value = false
  }
}

function switchTab(id) {
  active.value = id
  status.value = ''
  if (id === 'java' && !javas.value.length) loadJava()
  if (id === 'crash') loadCrashes()
  if (id === 'servers') loadServers()
  if (id === 'dirs') loadRoots()
  if (id === 'instances') loadWorlds()
}

/* ---------------- 实例 ---------------- */
function selectInstance(id) {
  selectedInstance.value = id
  conflicts.value = null
  loadWorlds()
}
async function openInstance(id) {
  try {
    await api()?.openInstanceFolder?.(id)
  } catch (e) {
    fail(e)
  }
}
async function createInstance() {
  const id = String(newInstance.id || '').trim()
  if (!id) return fail('实例 ID 不能为空')
  busy.value = true
  try {
    await api()?.createInstance?.(id, { name: newInstance.name || id, notes: newInstance.notes || '' })
    newInstance.id = ''
    newInstance.name = ''
    newInstance.notes = ''
    await loadInstances()
    ok(t('instances.created'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function cloneInstance(ins) {
  const to = window.prompt(t('instances.id'), ins.id + '-copy')
  if (!to) return
  busy.value = true
  try {
    await api()?.cloneInstance?.(ins.id, to)
    await loadInstances()
    ok(t('instances.cloned'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function removeInstance(ins) {
  if (!window.confirm(t('instances.confirmRemove', { name: ins.name }))) return
  busy.value = true
  try {
    await api()?.removeInstance?.(ins.id)
    await loadInstances()
    ok(t('instances.removed'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function checkConflicts() {
  if (!selectedInstance.value) return
  busy.value = true
  try {
    conflicts.value = await api()?.detectModConflicts?.(selectedInstance.value)
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}

/* ---------------- 备份 ---------------- */
async function openBackupsFolder() {
  try {
    await api()?.openBackupsFolder?.()
  } catch (e) {
    fail(e)
  }
}
async function createBackup() {
  busy.value = true
  progressText.value = ''
  try {
    const res = await api()?.createBackup?.({
      instanceId: backupForm.instanceId,
      kind: backupForm.kind,
      worldName: backupForm.worldName
    })
    if (res && res.success === false) fail(res.error)
    else ok(t('backups.created'))
    await loadBackups()
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function restoreBackup(b) {
  if (!window.confirm(t('backups.confirmRestore'))) return
  busy.value = true
  try {
    const res = await api()?.restoreBackup?.(b.id, { instanceId: b.instanceId })
    if (res && res.success === false) fail(res.error)
    else ok(t('backups.restored'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function removeBackup(b) {
  busy.value = true
  try {
    await api()?.removeBackup?.(b.id)
    await loadBackups()
    ok(t('backups.removed'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}

/* ---------------- 崩溃 ---------------- */
async function openCrashFolder() {
  try {
    await api()?.openCrashFolder?.(crashInstance.value)
  } catch (e) {
    fail(e)
  }
}
async function pickCrash(c) {
  crashFile.value = c.path
  diagnosis.value = null
  try {
    const r = await api()?.readCrash?.(c.path)
    crashText.value = r && r.success ? r.text || '' : ''
  } catch {
    crashText.value = ''
  }
}
async function analyzeCrash() {
  if (!crashFile.value) return
  busy.value = true
  try {
    diagnosis.value = await api()?.analyzeCrash?.({ filePath: crashFile.value, useAi: useAi.value })
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}

/* ---------------- 服务器 ---------------- */
async function openServersFolder() {
  try {
    await api()?.openServersFolder?.(serverInstance.value)
  } catch (e) {
    fail(e)
  }
}
async function addServer() {
  if (!newServer.name || !newServer.ip) return fail(t('servers.address'))
  busy.value = true
  try {
    const res = await api()?.addServer?.(serverInstance.value, { name: newServer.name, ip: newServer.ip })
    if (res && res.success === false) fail(res.error)
    else {
      newServer.name = ''
      newServer.ip = ''
      await loadServers()
      ok(t('toolbox.success'))
    }
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function removeServer(s) {
  busy.value = true
  try {
    await api()?.removeServer?.(serverInstance.value, s.index)
    await loadServers()
    ok(t('servers.removed'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function clearServers() {
  if (!window.confirm(t('servers.clearConfirm'))) return
  busy.value = true
  try {
    await api()?.clearServers?.(serverInstance.value)
    await loadServers()
    ok(t('servers.removed'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function quickJoin(s) {
  store.settings.quickJoinServer = s.ip
  try {
    await persistSettings({ quickJoinServer: s.ip })
  } catch {
    /* 忽略 */
  }
  ok(t('servers.quickJoin') + '：' + s.ip)
}

/* ---------------- 整合包 ---------------- */
async function pickModpack() {
  try {
    const files = await api()?.openFilePicker?.([{ name: 'Modpack', extensions: ['zip', 'mrpack'] }])
    if (!files || !files.length) return
    modpackPath.value = files[0]
    busy.value = true
    modpackInfo.value = await api()?.inspectModpack?.(modpackPath.value)
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
  }
}
async function importModpack() {
  if (!modpackPath.value) return
  busy.value = true
  progressText.value = t('modpack.importing')
  try {
    const res = await api()?.importModpack?.({
      zipPath: modpackPath.value,
      instanceId: modpackTarget.value,
      includeOptional: modpackOptional.value
    })
    if (res && res.success === false) fail(res.error)
    else ok(t('modpack.imported'))
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
    progressText.value = ''
  }
}

/* ---------------- Java ---------------- */
async function selectJava(j) {
  try {
    // 走统一持久化通道（同步到主进程设置并落盘）
    await persistSettings({ javaPath: j.javaPath })
    currentJavaPath.value = j.javaPath
    ok(t('java.selected') + '：' + j.javaPath)
  } catch (e) {
    fail(e)
  }
}
/** 手动选择 Java：只允许 java.exe / javaw.exe */
async function pickJavaFile() {
  try {
    const files = await api()?.openFilePicker?.([{ name: 'Java', extensions: ['exe'] }])
    if (!files || !files.length) return
    const res = await api()?.validateJava?.(files[0])
    if (!res?.success) return fail(res?.error || t('java.invalidFile'))
    await persistSettings({ javaPath: res.javaPath })
    currentJavaPath.value = res.javaPath
    await loadJava()
    ok(t('java.selected') + '：' + res.javaPath)
  } catch (e) {
    fail(e)
  }
}

async function ensureJava() {
  busy.value = true
  progressText.value = t('java.preparing')
  try {
    const res = await api()?.ensureJava?.(Number(javaMajor.value) || 17)
    if (res && res.success === false) fail(res.error)
    else {
      await loadJava()
      ok(t('java.installed'))
    }
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
    progressText.value = ''
  }
}

/* ---------------- 进度订阅 ---------------- */
let offInstall = null
let offDownload = null
let offLaunch = null
function subscribe() {
  try {
    offInstall = api()?.onInstallProgress?.((p) => {
      if (p && p.message) progressText.value = p.message
    })
    offDownload = api()?.onDownloadProgress?.((p) => {
      if (p && p.title) progressText.value = p.title
    })
    // Java 自动安装进度走 launch:progress 通道
    offLaunch = api()?.onLaunchProgress?.((p) => {
      if (p && p.message && active.value === 'java') progressText.value = p.message
    })
  } catch {
    /* 忽略 */
  }
}

onMounted(() => {
  refresh()
  subscribe()
})
onActivated(() => {
  refresh()
})
onUnmounted(() => {
  try {
    offInstall && offInstall()
    offDownload && offDownload()
    offLaunch && offLaunch()
  } catch {
    /* 忽略 */
  }
})
</script>

<style scoped>
.panel-toolbox {
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 24px;
}
.tb-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.sub { font-size: 12px; margin-top: 4px; }
.tabs { align-self: flex-start; flex-wrap: wrap; }
.tb-body { flex: 1; min-height: 0; }
.group-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.group-head .line { flex: 1; height: 1px; background: var(--border); }
.tiny-text { font-size: 11px; }
.empty { font-size: 12px; padding: 16px 0; }
.hint { font-size: 11px; margin-top: 8px; opacity: .78; line-height: 1.7; }
.label { margin: 14px 0 6px; font-size: 12px; }
.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.btn.tiny { font-size: 12px; padding: 4px 10px; }
.mini-select { max-width: 180px; }
.mini-input { max-width: 110px; }
.status-bar { font-size: 12px; padding-top: 8px; }

.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}
.field { display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
.file-path { max-width: 460px; }

.inst-list, .crash-list, .srv-list { display: flex; flex-direction: column; gap: 8px; }
.inst-row, .srv-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: var(--surface);
  cursor: pointer;
  transition: background .12s ease, border-color .12s ease;
}
.inst-row:hover, .srv-row:hover { background: var(--hover); }
.inst-row.active { border-color: var(--accent); background: var(--accent-soft); }
.inst-main, .srv-main { flex: 1; min-width: 0; }
.inst-name { font-size: 14px; font-weight: 600; }
.inst-meta { font-size: 11px; margin-top: 3px; word-break: break-all; }
.inst-actions { display: flex; gap: 6px; flex: 0 0 auto; }

/* ---------- 游戏目录 ---------- */
.dir-list { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.dir-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: var(--surface);
}
.dir-card.active { border-color: var(--accent); }
.dir-card-main { flex: 1; min-width: 0; }
.dir-card-name { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; }
.dir-card-path { font-size: 11.5px; margin-top: 4px; }
.dir-card-actions { display: flex; gap: 6px; flex: 0 0 auto; }
.tb-table tr.picked td { background: var(--accent-soft); }

.crash-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font);
  font-size: 13px;
  cursor: pointer;
  text-align: left;
}
.crash-item:hover { background: var(--hover); }
.crash-item.active { border-color: var(--accent); background: var(--accent-soft); }

.tb-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.tb-table th {
  text-align: left;
  font-weight: 600;
  font-size: 12px;
  color: var(--text-muted);
  padding: 8px 10px;
  border-bottom: 1px solid var(--border);
}
.tb-table td { padding: 9px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
.cell-actions { display: flex; gap: 6px; justify-content: flex-end; }
.mono { font-family: Consolas, "Courier New", monospace; font-size: 12px; }

.diag { margin-top: 4px; }
.diag-item {
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--warn-soft);
  border: 1px solid var(--warn-line);
  margin-top: 8px;
}
.diag-reason { font-size: 13px; font-weight: 600; color: var(--warn-text); }
.diag-sol { font-size: 12px; margin-top: 4px; line-height: 1.7; }
.pre-wrap { white-space: pre-wrap; word-break: break-word; }
.notes { font-size: 12px; line-height: 1.7; }

.log-box { margin-top: 14px; }
.log-pre {
  max-height: 320px;
  overflow: auto;
  background: var(--surface-alt);
  border-radius: 12px;
  padding: 12px;
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
  margin-top: 8px;
}
.mp-info { margin-top: 6px; }
.kv {
  display: flex;
  gap: 12px;
  font-size: 13px;
  padding: 6px 0;
  border-bottom: 1px solid var(--border);
}
.kv > .muted { min-width: 120px; }
</style>
