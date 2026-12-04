<template>
  <div class="seed-search">
    <div class="ss-head">
      <div class="ss-title">{{ tt('lab.seed.search.title') }}</div>
      <button class="ss-close" @click="$emit('close')">✕</button>
    </div>

    <!-- 条件区 -->
    <div class="ss-form">
      <label class="ss-field">
        <span class="ss-label">{{ tt('lab.seed.search.radius') }}</span>
        <select v-model.number="radius" class="ss-input">
          <option :value="500">500</option>
          <option :value="1000">1000</option>
          <option :value="2000">2000</option>
          <option :value="5000">5000</option>
          <option :value="10000">10000</option>
        </select>
      </label>
      <label class="ss-field">
        <span class="ss-label">{{ tt('lab.seed.search.count') }}</span>
        <select v-model.number="count" class="ss-input">
          <option :value="3">3</option>
          <option :value="5">5</option>
          <option :value="10">10</option>
          <option :value="20">20</option>
        </select>
      </label>
    </div>

    <!-- 目标群系 -->
    <div class="ss-group">
      <div class="ss-group-title">{{ tt('lab.seed.search.biomes') }}</div>
      <div class="ss-chips">
        <button
          v-for="b in biomeOptions"
          :key="b.id"
          class="ss-chip"
          :class="{ active: pickedBiomes.includes(b.id) }"
          @click="toggleBiome(b.id)"
        >
          <span class="ss-swatch" :style="{ background: b.color }"></span>
          {{ nameOf(b, locale) }}
        </button>
      </div>
    </div>

    <!-- 目标结构 -->
    <div class="ss-group">
      <div class="ss-group-title">{{ tt('lab.seed.search.structures') }}</div>
      <div class="ss-chips">
        <button
          v-for="s in structureOptions"
          :key="s.id"
          class="ss-chip"
          :class="{ active: pickedStructures.includes(s.engName) }"
          @click="toggleStructure(s.engName)"
        >
          <span class="ss-swatch" :style="{ background: s.color }"></span>
          {{ nameOf(s, locale) }}
        </button>
      </div>
    </div>

    <!-- 操作 -->
    <div class="ss-actions">
      <button class="ss-btn accent" :disabled="running" @click="start">
        {{ running ? tt('lab.seed.search.searching') : tt('lab.seed.search.start') }}
      </button>
      <button v-if="running" class="ss-btn" @click="stop">{{ tt('lab.seed.search.stop') }}</button>
    </div>

    <div v-if="progressText" class="ss-progress">{{ progressText }}</div>

    <!-- 结果 -->
    <div v-if="results.length" class="ss-results">
      <div class="ss-group-title">{{ tt('lab.seed.search.results') }}</div>
      <div
        v-for="r in results"
        :key="r.seed"
        class="ss-result"
        @click="useSeed(r.seed)"
      >
        <div class="ss-result-seed">{{ r.seed }}</div>
        <div class="ss-result-meta">
          <span v-if="r.spawn">{{ tt('lab.seed.search.spawn') }} {{ r.spawn.x }},{{ r.spawn.z }}</span>
        </div>
      </div>
    </div>
    <div v-else-if="searched && !running" class="ss-empty">{{ tt('lab.seed.search.noResult') }}</div>
  </div>
</template>

<script setup>
/**
 * SeedSearchPanel —— 智能种子搜索（条件 → 种子）
 *
 * 选定目标群系 / 结构 / 半径，遍历种子并用 cubiomes 判定，
 * 返回满足条件的种子；点击结果可跳转到该种子的地图。
 */
import { ref, computed } from 'vue'
import { locale } from '../../i18n.js'
import { zh as labZh, en as labEn } from '../../locales/lab-world.js'
import { t } from '../../i18n.js'
import { MC_BIOMES, biomeName, biomeColor } from '../../services/seed-engine/biome-map.js'
import { structuresForDimension, nameOf } from '../../services/seedmap.js'
import { searchSeeds } from '../../services/seed-engine/seed-search.js'

const props = defineProps({
  gameVersion: { type: String, default: '' },
  dimension: { type: String, default: 'overworld' }
})
const emit = defineEmits(['close', 'use'])

function tt(key) {
  const dict = locale.value === 'en-US' ? labEn : labZh
  let text = dict[key]
  if (text == null) text = labZh[key]
  if (text == null) return t(key)
  return text
}

const radius = ref(2000)
const count = ref(5)
const running = ref(false)
const searched = ref(false)
const progressText = ref('')
const results = ref([])
const pickedBiomes = ref([])
const pickedStructures = ref([])
const control = { aborted: false }

/** 可选群系（仅主世界常见群系，避免列表过长） */
const biomeOptions = computed(() => {
  const list = []
  for (const [id, b] of Object.entries(MC_BIOMES)) {
    if (b.dim !== 'overworld') continue
    list.push({ id: Number(id), color: b.color, zh: b.zh, en: b.en })
  }
  return list.slice(0, 40)
})

/** 可选结构（来自 seedmap 定义，过滤掉引擎不支持的） */
const STRUCTURE_ENGINE_NAME = {
  village: 'village',
  pillager_outpost: 'pillager_outpost',
  woodland_mansion: 'mansion',
  desert_pyramid: 'desert_pyramid',
  jungle_temple: 'jungle_pyramid',
  witch_hut: 'swamp_hut',
  igloo: 'igloo',
  ocean_monument: 'monument',
  ruined_portal: 'ruined_portal',
  ancient_city: 'ancient_city',
  trail_ruins: 'trail_ruins',
  trial_chambers: 'trial_chambers',
  mineshaft: 'mineshaft'
}
const structureOptions = computed(() =>
  structuresForDimension('overworld')
    .filter((s) => STRUCTURE_ENGINE_NAME[s.id])
    .map((s) => ({ ...s, engName: STRUCTURE_ENGINE_NAME[s.id] }))
)

function toggleBiome(id) {
  const i = pickedBiomes.value.indexOf(id)
  if (i >= 0) pickedBiomes.value.splice(i, 1)
  else pickedBiomes.value.push(id)
}
function toggleStructure(name) {
  const i = pickedStructures.value.indexOf(name)
  if (i >= 0) pickedStructures.value.splice(i, 1)
  else pickedStructures.value.push(name)
}

async function start() {
  if (running.value) return
  if (!pickedBiomes.value.length && !pickedStructures.value.length) {
    progressText.value = tt('lab.seed.search.needCondition')
    return
  }
  running.value = true
  searched.value = true
  results.value = []
  progressText.value = tt('lab.seed.search.searching')
  control.aborted = false

  try {
    await searchSeeds({
      startSeed: 0,
      gameVersion: props.gameVersion,
      biomes: pickedBiomes.value,
      structures: pickedStructures.value,
      radius: radius.value,
      count: count.value,
      maxScan: 500000,
      control,
      onProgress: (p) => {
        progressText.value = tt('lab.seed.search.progress', { scanned: p.scanned, found: p.found })
      },
      onResult: (r) => {
        results.value.push(r)
      }
    })
  } catch (e) {
    progressText.value = String(e?.message || e)
  } finally {
    running.value = false
    if (!results.value.length) progressText.value = tt('lab.seed.search.noResult')
    else progressText.value = ''
  }
}

function stop() {
  control.aborted = true
}

function useSeed(seed) {
  emit('use', String(seed))
}
</script>

<style scoped>
.seed-search {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 20;
  width: 380px;
  max-height: calc(100% - 24px);
  overflow-y: auto;
  padding: 14px;
  border-radius: 16px;
  border: 1px solid rgba(var(--border-rgb), 0.9);
  background: rgba(var(--surface-rgb), 0.98);
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ss-head { display: flex; align-items: center; justify-content: space-between; }
.ss-title { font-size: 15px; font-weight: 700; }
.ss-close {
  border: none; background: transparent; color: var(--text-muted);
  cursor: pointer; font-size: 14px; padding: 2px 6px; border-radius: 9px;
}
.ss-close:hover { background: var(--hover); color: var(--text); }
.ss-form { display: flex; gap: 10px; }
.ss-field { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.ss-label { font-size: 12px; color: var(--text-muted); }
.ss-input {
  padding: 6px 8px; border-radius: 12px; font-size: 13px;
  border: 1px solid rgba(var(--border-rgb), 0.9);
  background: rgba(var(--surface-alt-rgb), 0.6); color: var(--text);
}
.ss-group { display: flex; flex-direction: column; gap: 8px; }
.ss-group-title { font-size: 12px; font-weight: 600; color: var(--text-muted); }
.ss-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.ss-chip {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 10px; border-radius: 999px; font-size: 12px;
  border: 1px solid rgba(var(--border-rgb), 0.9);
  background: rgba(var(--surface-alt-rgb), 0.5); color: var(--text);
  cursor: pointer;
}
.ss-chip.active { border-color: var(--accent); background: rgba(var(--accent-rgb), 0.15); }
.ss-swatch { width: 10px; height: 10px; border-radius: 6px; flex: 0 0 auto; }
.ss-actions { display: flex; gap: 10px; }
.ss-btn {
  flex: 1; padding: 9px 0; border-radius: 12px; font-size: 13px;
  border: 1px solid rgba(var(--border-rgb), 0.9);
  background: rgba(var(--surface-alt-rgb), 0.6); color: var(--text); cursor: pointer;
}
.ss-btn.accent { background: var(--accent); color: var(--on-accent); border-color: transparent; font-weight: 600; }
.ss-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.ss-progress { font-size: 12px; color: var(--text-muted); }
.ss-results { display: flex; flex-direction: column; gap: 6px; }
.ss-result {
  padding: 8px 10px; border-radius: 12px; cursor: pointer;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  background: rgba(var(--surface-alt-rgb), 0.4);
}
.ss-result:hover { border-color: var(--accent); }
.ss-result-seed { font-size: 14px; font-weight: 600; font-family: ui-monospace, monospace; }
.ss-result-meta { font-size: 11px; color: var(--text-muted); margin-top: 2px; }
.ss-empty { font-size: 12px; color: var(--text-muted); }
</style>
