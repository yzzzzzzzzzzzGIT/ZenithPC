<template>
  <div class="tm-panel">
    <div class="group-head">
      <div class="title-md">{{ t('tm.title') }}</div>
      <div class="line"></div>
      <select v-model="instanceId" class="textbox mini-select" @change="loadWorlds">
        <option value="">{{ t('modhealth.defaultMc') }}</option>
        <option v-for="ins in instances" :key="ins.id" :value="ins.id">{{ ins.name }}</option>
      </select>
      <button class="btn ghost tiny" :disabled="busy" @click="loadWorlds">
        {{ t('tm.refresh') }}
      </button>
      <button class="btn ghost tiny" @click="openFolder">
        {{ t('toolbox.openFolder') }}
      </button>
    </div>

    <div v-if="busy" class="muted">{{ t('tm.loading') }}</div>

    <!-- 存档列表 -->
    <div v-else-if="!worlds.length" class="muted empty">
      {{ t('tm.noWorlds') }}
    </div>

    <div v-else class="tm-world-list">
      <div
        v-for="w in worlds"
        :key="w.name"
        class="tm-world"
        :class="{ active: currentWorld?.name === w.name }"
        @click="selectWorld(w)"
      >
        <div class="tm-icon">
          <img v-if="w.icon" :src="w.icon" alt="" />
          <div v-else class="tm-icon-placeholder">🌍</div>
        </div>
        <div class="tm-info">
          <div class="tm-name">{{ w.name }}</div>
          <div class="muted tm-sub">
            {{ formatSize(w.size) }} · {{ w.snapshotCount }} 个快照
            <span v-if="w.meta?.playerName"> · {{ w.meta.playerName }}</span>
          </div>
          <div class="muted tm-sub">
            {{ t('tm.lastModified') }}：{{ formatTime(w.lastModified) }}
          </div>
        </div>
      </div>
    </div>

    <!-- 时间轴 -->
    <div v-if="currentWorld" class="tm-timeline-wrap">
      <div class="tm-timeline-head">
        <div class="title-md">{{ currentWorld.name }} · 时间轴</div>
        <button class="btn accent tiny" :disabled="busy" @click="createSnapshot">
          {{ busy ? t('tm.creating') : t('tm.createNow') }}
        </button>
      </div>

      <div v-if="!snapshots.length" class="muted empty">
        {{ t('tm.noSnapshots') }}
      </div>

      <div v-else class="tm-timeline">
        <div
          v-for="(s, i) in snapshots"
          :key="s.id"
          class="tm-node"
          :class="{ 'is-latest': i === 0 }"
        >
          <div class="tm-node-line"></div>
          <div class="tm-node-dot"></div>
          <div class="tm-node-body">
            <div class="tm-node-head">
              <span class="tm-node-time">{{ formatTime(s.created) }}</span>
              <span class="tm-node-trigger" :class="'tm-trigger-' + s.trigger">
                {{ triggerLabel(s.trigger) }}
              </span>
            </div>
            <div class="tm-node-meta">
              <span>{{ formatSize(s.size) }} · {{ s.files }} 个文件</span>
              <span v-if="s.meta?.version" class="muted"> · MC {{ s.meta.version }}</span>
              <span v-if="s.meta?.dayTime !== undefined" class="muted"> · {{ t('tm.day') }} {{ Math.floor(s.meta.dayTime / 24000) }}</span>
            </div>
            <div class="tm-node-actions">
              <button class="btn ghost tiny" :disabled="busy" @click.stop="restoreSnapshot(s)">
                {{ t('tm.restore') }}
              </button>
              <button class="btn danger tiny" :disabled="busy" @click.stop="removeSnapshot(s)">
                {{ t('tm.remove') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { t } from '../i18n.js'

const instances = ref([])
const instanceId = ref('')
const worlds = ref([])
const currentWorld = ref(null)
const snapshots = ref([])
const busy = ref(false)

function formatSize(n) {
  if (!n) return '0 B'
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB'
  return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB'
}

function formatTime(ms) {
  if (!ms) return '—'
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function triggerLabel(trig) {
  const m = {
    auto: '自动',
    manual: '手动',
    'pre-restore': '回滚前'
  }
  return m[trig] || trig
}

async function loadInstances() {
  try {
    instances.value = (await window.electronAPI?.listInstances?.()) || []
  } catch {
    instances.value = []
  }
}

async function loadWorlds() {
  busy.value = true
  currentWorld.value = null
  snapshots.value = []
  try {
    worlds.value = (await window.electronAPI?.listSaveWorlds?.(instanceId.value)) || []
  } catch {
    worlds.value = []
  } finally {
    busy.value = false
  }
}

async function selectWorld(w) {
  currentWorld.value = w
  await loadSnapshots()
}

async function loadSnapshots() {
  if (!currentWorld.value) return
  try {
    snapshots.value = (await window.electronAPI?.listSaveSnapshots?.(
      instanceId.value,
      currentWorld.value.name
    )) || []
  } catch {
    snapshots.value = []
  }
}

async function createSnapshot() {
  if (!currentWorld.value || busy.value) return
  busy.value = true
  try {
    await window.electronAPI?.createSaveSnapshot?.(instanceId.value, currentWorld.value.name)
    await loadSnapshots()
    await loadWorlds()
  } finally {
    busy.value = false
  }
}

async function restoreSnapshot(s) {
  if (!window.confirm('回滚到 ' + formatTime(s.created) + '？当前存档会先自动备份。')) return
  busy.value = true
  try {
    const res = await window.electronAPI?.restoreSaveSnapshot?.(s.id)
    if (res?.success) {
      window.alert('已回滚到该快照')
      await loadSnapshots()
    } else {
      window.alert('回滚失败：' + (res?.error || ''))
    }
  } finally {
    busy.value = false
  }
}

async function removeSnapshot(s) {
  if (!window.confirm('删除这个快照？不可恢复。')) return
  busy.value = true
  try {
    await window.electronAPI?.removeSaveSnapshot?.(s.id)
    await loadSnapshots()
    await loadWorlds()
  } finally {
    busy.value = false
  }
}

async function openFolder() {
  try {
    await window.electronAPI?.openTimeMachineFolder?.()
  } catch { /* 忽略 */ }
}

onMounted(async () => {
  await loadInstances()
  await loadWorlds()
})
</script>

<style scoped>
.tm-panel { display: flex; flex-direction: column; gap: 12px; }
.mini-select { max-width: 180px; }

.tm-world-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 10px;
}

.tm-world {
  display: flex;
  gap: 12px;
  padding: 10px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 14px;
  background: rgba(var(--surface-alt-rgb), 0.5);
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.tm-world:hover { border-color: rgba(var(--accent-rgb), 0.5); }
.tm-world.active {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.tm-icon {
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  border-radius: 12px;
  overflow: hidden;
  background: rgba(var(--accent-rgb), 0.15);
}
.tm-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.tm-icon-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
}

.tm-info { flex: 1; min-width: 0; }
.tm-name {
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tm-sub { font-size: 11px; margin-top: 2px; }

.tm-timeline-wrap {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tm-timeline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tm-timeline {
  display: flex;
  flex-direction: column;
  position: relative;
  padding-left: 20px;
}

.tm-node {
  position: relative;
  padding: 8px 0 8px 20px;
}

.tm-node-line {
  position: absolute;
  left: 5px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: rgba(var(--border-rgb), 0.8);
}
.tm-node:last-child .tm-node-line { bottom: 50%; }

.tm-node-dot {
  position: absolute;
  left: 0;
  top: 14px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: rgba(var(--border-rgb), 1);
  border: 2px solid var(--surface);
}
.tm-node.is-latest .tm-node-dot {
  background: var(--accent);
  box-shadow: 0 0 8px var(--accent-glow);
}

.tm-node-body {
  background: rgba(var(--surface-alt-rgb), 0.5);
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 12px;
  padding: 10px 12px;
}

.tm-node-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.tm-node-time { font-size: 13px; font-weight: 600; }
.tm-node-trigger {
  font-size: 10px;
  padding: 1px 8px;
  border-radius: 999px;
}
.tm-trigger-auto { background: rgba(var(--accent-rgb), 0.15); color: var(--accent); }
.tm-trigger-manual { background: rgba(87, 179, 107, 0.15); color: #57b36b; }
.tm-trigger-pre-restore { background: rgba(217, 164, 65, 0.15); color: #d9a441; }

.tm-node-meta {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 4px;
}
.tm-node-actions {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}
</style>
