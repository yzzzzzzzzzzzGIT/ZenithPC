<template>
  <div class="seedmap-tool">
    <!-- ==================== 顶部工具栏 ==================== -->
    <div class="sm-toolbar">
      <label class="sm-field sm-field-seed">
        <span class="sm-label">{{ tt('lab.seed.seedLabel') }}</span>
        <input
          v-model="seedInput"
          class="sm-input sm-mono"
          :placeholder="tt('lab.seed.seedPlaceholder')"
          @change="onSeedChange"
        />
      </label>
      <button class="sm-btn" @click="randomSeed">{{ tt('lab.seed.random') }}</button>
      <button class="sm-btn" @click="copySeed">{{ tt('lab.seed.copySeed') }}</button>
      <button class="sm-btn" @click="searchOpen = !searchOpen">{{ tt('lab.seed.searchBtn') }}</button>

      <label class="sm-field sm-field-version">
        <span class="sm-label">{{ tt('lab.seed.version') }}</span>
        <select v-model="gameVersion" class="sm-input sm-select" @change="onVersionChange">
          <option v-for="gv in GAME_VERSIONS" :key="gv.id" :value="gv.id">{{ nameOf(gv, locale) }}</option>
        </select>
      </label>

      <div class="sm-seg">
        <button
          v-for="d in DIMENSIONS"
          :key="d.id"
          class="sm-seg-btn"
          :class="{ active: dimension === d.id }"
          @click="switchDimension(d.id)"
        >
          {{ nameOf(d, locale) }}
        </button>
      </div>

      <div class="sm-spacer"></div>

      <div class="sm-zoom-group">
        <button class="sm-btn sm-btn-icon" :title="tt('lab.seed.zoomOut')" @click="zoomBy(1 / 1.4)">-</button>
        <span class="sm-zoom-text sm-mono">{{ zoom.toFixed(1) }}x</span>
        <button class="sm-btn sm-btn-icon" :title="tt('lab.seed.zoomIn')" @click="zoomBy(1.4)">+</button>
        <button class="sm-btn" @click="resetView">{{ tt('lab.seed.resetView') }}</button>
      </div>
    </div>

    <!-- ==================== 主体 ==================== -->
    <div class="sm-main">
      <div ref="wrapEl" class="sm-canvas-wrap">
        <canvas
          ref="canvasEl"
          class="sm-canvas"
          @mousedown="onDown"
          @mousemove="onMove"
          @mouseup="onUp"
          @mouseleave="onLeave"
          @wheel.prevent="onWheel"
          @contextmenu.prevent
        ></canvas>

        <!-- 悬停信息 -->
        <div v-if="hoverInfo" class="sm-hover sm-mono">
          <span>X {{ hoverInfo.x }} Z {{ hoverInfo.z }}</span>
          <span class="sm-dot" :style="{ background: hoverInfo.biome.color }"></span>
          <span>{{ nameOf(hoverInfo.biome, locale) }}</span>
        </div>

        <!-- 结构信息气泡 -->
        <div v-if="bubble" class="sm-bubble" :style="bubbleStyle">
          <div class="sm-bubble-head">
            <span class="sm-swatch" :style="{ background: bubble.color }"></span>
            <span class="sm-bubble-title">{{ nameOf(bubble.def, locale) }}</span>
            <button class="sm-bubble-close" @click="bubble = null">×</button>
          </div>
          <div class="sm-bubble-row sm-mono">X {{ bubble.x }} / Z {{ bubble.z }}</div>
          <div class="sm-bubble-row sm-muted">
            {{ tt('lab.seed.distance') }} {{ Math.round(bubble.dist) }}
          </div>
        </div>

        <!-- 提示条 -->
        <div v-if="notice" class="sm-notice">{{ notice }}</div>

        <!-- 智能搜索面板 -->
        <SeedSearchPanel
          v-if="searchOpen"
          :game-version="gameVersion"
          :dimension="dimension"
          @close="searchOpen = false"
          @use="onUseSeed"
        />
      </div>

      <!-- ==================== 侧栏 ==================== -->
      <aside class="sm-side">
        <div class="sm-group">
          <div class="sm-group-title">{{ tt('lab.seed.layers') }}</div>
          <label class="sm-check">
            <input v-model="layers.biome" type="checkbox" />{{ tt('lab.seed.layer.biome') }}
          </label>
          <label class="sm-check">
            <input v-model="layers.structures" type="checkbox" />{{ tt('lab.seed.layer.structures') }}
          </label>
          <label class="sm-check">
            <input v-model="layers.ores" type="checkbox" />{{ tt('lab.seed.layer.ores') }}
          </label>
          <label class="sm-check">
            <input v-model="layers.slime" type="checkbox" />{{ tt('lab.seed.layer.slime') }}
          </label>
          <label class="sm-check">
            <input v-model="layers.grid" type="checkbox" />{{ tt('lab.seed.layer.grid') }}
          </label>
          <label class="sm-check">
            <input v-model="layers.spawn" type="checkbox" />{{ tt('lab.seed.layer.spawn') }}
          </label>
        </div>

        <div class="sm-group">
          <div class="sm-group-title">
            <span>{{ tt('lab.seed.structures') }}</span>
            <span class="sm-mini-actions">
              <button class="sm-link" @click="toggleAllStructures(true)">{{ tt('lab.seed.selectAll') }}</button>
              <button class="sm-link" @click="toggleAllStructures(false)">{{ tt('lab.seed.clearAll') }}</button>
            </span>
          </div>
          <div class="sm-list">
            <label v-for="s in listStructures" :key="s.id" class="sm-list-row">
              <input v-model="structureOn[s.id]" type="checkbox" />
              <span class="sm-swatch" :style="{ background: s.color }"></span>
              <span class="sm-list-name">{{ nameOf(s, locale) }}</span>
            </label>
          </div>
        </div>

        <div v-if="layers.ores" class="sm-group">
          <div class="sm-group-title">{{ tt('lab.seed.ores') }}</div>
          <div class="sm-list">
            <label v-for="o in dimOres" :key="o.id" class="sm-list-row">
              <input v-model="oreOn[o.id]" type="checkbox" />
              <span class="sm-swatch" :style="{ background: o.color }"></span>
              <span class="sm-list-name">{{ nameOf(o, locale) }}</span>
              <span class="sm-muted sm-tiny sm-mono">{{ o.yRange[0] }}~{{ o.yRange[1] }}</span>
            </label>
            <div v-if="!dimOres.length" class="sm-muted sm-empty">{{ tt('lab.seed.none') }}</div>
          </div>
        </div>

        <div class="sm-group">
          <div class="sm-group-title">{{ tt('lab.seed.coords') }}</div>
          <div class="sm-kv sm-mono">
            <span class="sm-muted">{{ tt('lab.seed.center') }}</span>
            <span>{{ Math.round(center.x) }} / {{ Math.round(center.z) }}</span>
          </div>
          <div class="sm-row">
            <button class="sm-btn sm-btn-sm" @click="copyCoords">{{ tt('lab.seed.copyCoords') }}</button>
            <button class="sm-btn sm-btn-sm" @click="openChunkbase">{{ tt('lab.seed.openChunkbase') }}</button>
          </div>
        </div>
      </aside>
    </div>

    <!-- ==================== 底部状态 ==================== -->
    <div class="sm-status">
      <span class="sm-muted">{{ tt('lab.seed.hint') }}</span>
      <span class="sm-spacer"></span>
      <span class="sm-muted sm-tiny">{{ tt('lab.seed.performance') }}</span>
    </div>
  </div>
</template>

<script setup>
/**
 * SeedMapTool —— 启动器内可交互的种子地图（canvas 2D 自制实现）
 *
 * 功能对标 Axolotl Launcher 的种子地图：结构定位、群系底图、矿物层、
 * 史莱姆区块、坐标网格、悬停信息、结构气泡、维度切换、缩放平移。
 * 群系与矿物为确定性近似模型（详见 src/services/seedmap.js）。
 */
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { t, locale } from '../../i18n.js'
import { zh as labZh, en as labEn } from '../../locales/lab-world.js'
import {
  DIMENSIONS,
  GAME_VERSIONS,
  DEFAULT_GAME_VERSION,
  ORE_LAYERS,
  structuresForDimension,
  oresForDimension,
  oreDensityAt,
  nameOf
} from '../../services/seedmap.js'
import {
  loadEngine,
  versionCode,
  createContext,
  setSeed,
  biomeAt as engineBiomeAt,
  spawnAt as engineSpawnAt,
  structurePos as engineStructurePos,
  structureRegionSize,
  structureTypeId,
  isSlimeChunk as engineSlimeChunk,
  destroyContext
} from '../../services/seed-engine/engine.js'
import { biomeName as mcBiomeName, biomeColor as mcBiomeColor } from '../../services/seed-engine/biome-map.js'
import SeedSearchPanel from './SeedSearchPanel.vue'

/** seedmap 结构 id -> cubiomes 结构名（null 表示引擎不支持，跳过标注） */
const STRUCTURE_ENGINE_NAME = {
  village: 'village',
  pillager_outpost: 'pillager_outpost',
  woodland_mansion: 'mansion',
  desert_pyramid: 'desert_pyramid',
  jungle_temple: 'jungle_pyramid',
  witch_hut: 'swamp_hut',
  igloo: 'igloo',
  ocean_monument: 'monument',
  ocean_ruin: 'ocean_ruin',
  shipwreck: 'shipwreck',
  buried_treasure: 'buried_treasure',
  ruined_portal: 'ruined_portal',
  ancient_city: 'ancient_city',
  trail_ruins: 'trail_ruins',
  trial_chambers: 'trial_chambers',
  mineshaft: 'mineshaft',
  nether_fortress: 'fortress',
  bastion_remnant: 'bastion_remnant',
  end_city: 'end_city',
  stronghold: null
}

/* ---------- 组件接口 ---------- */
const props = defineProps({
  // 初始种子（可选，父组件可传入；不传时使用默认值）
  initialSeed: { type: String, default: '' }
})
const emit = defineEmits(['update:seed'])

/* ---------- 本地文案（lab-world.js 优先，其次回退 i18n.js） ---------- */
function tt(key, params) {
  const dict = locale.value === 'en-US' ? labEn : labZh
  let text = dict[key]
  if (text == null) text = labZh[key]
  if (text == null) return t(key, params)
  if (params) {
    for (const k of Object.keys(params)) text = text.split(`{${k}}`).join(String(params[k]))
  }
  return text
}

/* ---------- 基础状态 ---------- */
const BASE_PX_PER_BLOCK = 0.14 // 1x 时每方块像素数（提高基础分辨率）
const ZOOM_MIN = 1
const ZOOM_MAX = 12
const BIOME_STEPS = [4, 8, 16, 32, 64, 128, 256, 512]
const GRID_STEPS = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096]
const MAX_MARKERS = 6000

const wrapEl = ref(null)
const canvasEl = ref(null)
let ctx = null
let ro = null
let viewW = 0
let viewH = 0
let dpr = 1

const searchOpen = ref(false)
const seedInput = ref(props.initialSeed || 'ZenithPC')
const dimension = ref('overworld')
// 游戏版本：世界生成随版本变化，界面需明确当前种子对应版本
const gameVersion = ref(DEFAULT_GAME_VERSION)

const zoom = ref(1)
const center = reactive({ x: 0, z: 0 })

const layers = reactive({
  biome: true,
  structures: true,
  ores: false,
  slime: false,
  grid: true,
  spawn: true
})

const structureOn = reactive({})
const oreOn = reactive({})

const hoverInfo = ref(null)
const bubble = ref(null)
const notice = ref('')

/** 种子归一化为 BigInt（本地实现，避免依赖近似模块） */
function toSeedBig(v) {
  if (typeof v === 'bigint') return v
  const s = String(v == null ? '' : v).trim()
  if (/^-?\d+$/.test(s)) return BigInt(s)
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return BigInt(h)
}
const seedBig = computed(() => toSeedBig(seedInput.value || '0'))

/* ---------- cubiomes 引擎（精确世界生成） ---------- */
let engine = null // wasm 模块
let engineCtx = null // 当前维度生成上下文（主世界为 0，故需独立的就绪标志）
let engineCtxReady = false
let engineReady = false
let engineVersionCode = 28
let engineHi = 0
let engineLo = 0
const structTypeId = {} // 引擎结构名 -> 类型 id

/** 洞穴群系（3D）：地表底图采样时应避开，改用高处群系 */
const CAVE_BIOMES = new Set([174, 175, 183, 187])
// 是否有引擎（响应式，用于触发重绘）
const engineLoaded = ref(false)
const listStructures = computed(() => structuresForDimension(dimension.value).filter((s) => s.id !== 'slime_chunk'))
const dimOres = computed(() => oresForDimension(dimension.value))

/* ---------- 主题色（从 CSS 变量读取） ---------- */
const theme = reactive({
  surface: '18, 20, 26',
  surfaceAlt: '26, 29, 37',
  border: '58, 63, 74',
  text: '237, 237, 242',
  textMuted: '154, 160, 174',
  accent: '#4C8BF5'
})

function readTheme() {
  if (!wrapEl.value || typeof getComputedStyle !== 'function') return
  const cs = getComputedStyle(wrapEl.value)
  const pick = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback
  theme.surface = pick('--surface-rgb', theme.surface)
  theme.surfaceAlt = pick('--surface-alt-rgb', theme.surfaceAlt)
  theme.border = pick('--border-rgb', theme.border)
  theme.text = pick('--text', theme.text)
  theme.textMuted = pick('--text-muted', theme.textMuted)
  theme.accent = pick('--accent', theme.accent)
}

function rgba(rgb, alpha) {
  return `rgba(${rgb}, ${alpha})`
}

/* ---------- 视图变换 ---------- */
function scale() {
  return BASE_PX_PER_BLOCK * zoom.value
}
function worldToScreenX(wx) {
  return (wx - center.x) * scale() + viewW / 2
}
function worldToScreenZ(wz) {
  return (wz - center.z) * scale() + viewH / 2
}
function screenToWorld(sx, sy) {
  return { x: center.x + (sx - viewW / 2) / scale(), z: center.z + (sy - viewH / 2) / scale() }
}
function visibleRect() {
  const s = scale()
  return {
    x0: center.x - viewW / 2 / s,
    x1: center.x + viewW / 2 / s,
    z0: center.z - viewH / 2 / s,
    z1: center.z + viewH / 2 / s
  }
}

/* ---------- 渲染调度（requestAnimationFrame 节流） ---------- */
let rafId = 0
let renderScheduled = false
function scheduleRender() {
  if (renderScheduled) return
  renderScheduled = true
  rafId = requestAnimationFrame(() => {
    renderScheduled = false
    draw()
  })
}

/* ---------- 群系底图缓存 ---------- */
const biomeCache = new Map()

function drawBiome(rect) {
  const s = scale()
  let step = BIOME_STEPS[BIOME_STEPS.length - 1]
  for (const cand of BIOME_STEPS) {
    if (cand * s >= 4) {
      step = cand
      break
    }
  }
  // 限制单帧查询数：超出则放大步长（引擎逐点查询较贵）
  const MAX_BIOME_QUERIES = 7000
  const est = (Math.ceil((rect.x1 - rect.x0) / step) + 1) * (Math.ceil((rect.z1 - rect.z0) / step) + 1)
  if (est > MAX_BIOME_QUERIES) {
    const scaled = step * Math.sqrt(est / MAX_BIOME_QUERIES)
    for (const cand of BIOME_STEPS) {
      if (cand >= scaled) { step = cand; break }
    }
  }
  const kx0 = Math.floor(rect.x0 / step)
  const kx1 = Math.ceil(rect.x1 / step)
  const kz0 = Math.floor(rect.z0 / step)
  const kz1 = Math.ceil(rect.z1 / step)
  const cell = step * s + 1
  for (let kz = kz0; kz <= kz1; kz++) {
    for (let kx = kx0; kx <= kx1; kx++) {
      const key = `e|${dimension.value}|${step}|${kx}|${kz}`
      let color = biomeCache.get(key)
      if (color == null) {
        const wx = Math.round(kx * step + step / 2)
        const wz = Math.round(kz * step + step / 2)
        if (engineReady && engineCtxReady) {
          // 精确：cubiomes 查询群系 id。MC 1.18+ 群系是 3D 的，
          // y=64 可能落在洞穴（溶洞/繁茂洞穴/深暗之域/硫磺洞穴），
          // 此时改用建筑上限附近的地表群系，得到正确的地表底图。
          let id = engineBiomeAt(engine, engineCtx, wx, 64, wz)
          if (CAVE_BIOMES.has(id)) id = engineBiomeAt(engine, engineCtx, wx, 319, wz)
          color = mcBiomeColor(id)
        } else {
          color = 'rgba(120,120,128,0.5)'
        }
        if (biomeCache.size > 120000) biomeCache.clear()
        biomeCache.set(key, color)
      }
      ctx.fillStyle = color
      ctx.fillRect(worldToScreenX(kx * step), worldToScreenZ(kz * step), cell, cell)
    }
  }
}

/* ---------- 矿物层（半透明热力叠加） ---------- */
function drawOres(rect) {
  const s = scale()
  const active = ORE_LAYERS.filter((o) => oreOn[o.id] && dimOres.value.some((d) => d.id === o.id))
  if (!active.length) return
  let step = BIOME_STEPS[BIOME_STEPS.length - 1]
  for (const cand of BIOME_STEPS) {
    if (cand * s >= 10) {
      step = cand
      break
    }
  }
  const kx0 = Math.floor(rect.x0 / step)
  const kx1 = Math.ceil(rect.x1 / step)
  const kz0 = Math.floor(rect.z0 / step)
  const kz1 = Math.ceil(rect.z1 / step)
  const cell = step * s + 1
  for (let kz = kz0; kz <= kz1; kz++) {
    for (let kx = kx0; kx <= kx1; kx++) {
      const wx = kx * step + step / 2
      const wz = kz * step + step / 2
      let best = null
      let bestV = 0
      for (const o of active) {
        const v = oreDensityAt(seedBig.value, wx, wz, o.id)
        if (v > bestV) {
          bestV = v
          best = o
        }
      }
      if (best && bestV > 0.62) {
        ctx.globalAlpha = Math.min(0.85, (bestV - 0.62) * 2.4)
        ctx.fillStyle = best.color
        ctx.fillRect(worldToScreenX(kx * step), worldToScreenZ(kz * step), cell, cell)
        ctx.globalAlpha = 1
      }
    }
  }
}

/* ---------- 坐标网格 ---------- */
function drawGrid(rect) {
  const s = scale()
  let step = GRID_STEPS[GRID_STEPS.length - 1]
  for (const cand of GRID_STEPS) {
    if (cand * s >= 70) {
      step = cand
      break
    }
  }
  ctx.lineWidth = 1
  ctx.strokeStyle = rgba(theme.border, 0.7)
  ctx.fillStyle = rgba(theme.textMuted, 0.9)
  ctx.font = '10px ui-monospace, monospace'
  ctx.textBaseline = 'top'
  const gx0 = Math.floor(rect.x0 / step) * step
  const gz0 = Math.floor(rect.z0 / step) * step
  for (let wx = gx0; wx <= rect.x1; wx += step) {
    const sx = Math.round(worldToScreenX(wx)) + 0.5
    ctx.beginPath()
    ctx.moveTo(sx, 0)
    ctx.lineTo(sx, viewH)
    ctx.stroke()
    ctx.fillText(String(wx), sx + 3, 3)
  }
  for (let wz = gz0; wz <= rect.z1; wz += step) {
    const sz = Math.round(worldToScreenZ(wz)) + 0.5
    ctx.beginPath()
    ctx.moveTo(0, sz)
    ctx.lineTo(viewW, sz)
    ctx.stroke()
    ctx.fillText(String(wz), 3, sz + 3)
  }
}

/* ---------- 史莱姆区块 ---------- */
function drawSlime(rect) {
  const s = scale()
  if (s * 16 < 8) return // 倍率不足时跳过，避免绘制过多区块
  const c0x = Math.floor(rect.x0 / 16)
  const c1x = Math.ceil(rect.x1 / 16)
  const c0z = Math.floor(rect.z0 / 16)
  const c1z = Math.ceil(rect.z1 / 16)
  const cell = 16 * s + 1
  ctx.fillStyle = 'rgba(131, 183, 53, 0.35)'
  ctx.strokeStyle = 'rgba(131, 183, 53, 0.75)'
  ctx.lineWidth = 1
  for (let cz = c0z; cz <= c1z; cz++) {
    for (let cx = c0x; cx <= c1x; cx++) {
      const slime = engineReady
        ? engineSlimeChunk(engine, engineHi, engineLo, cx, cz)
        : false
      if (!slime) continue
      const sx = worldToScreenX(cx * 16)
      const sz = worldToScreenZ(cz * 16)
      ctx.fillRect(sx, sz, cell, cell)
      ctx.strokeRect(sx + 0.5, sz + 0.5, cell - 1, cell - 1)
    }
  }
}

/* ---------- 结构标记 ---------- */
const markerHits = []

function drawStructures(rect) {
  markerHits.length = 0
  if (!layers.structures) return
  const s = scale()
  ctx.lineWidth = 1.5
  for (const def of listStructures.value) {
    if (!structureOn[def.id]) continue
    let positions = []
    const engName = STRUCTURE_ENGINE_NAME[def.id]
    if (engineReady && engName && structTypeId[engName] >= 0) {
      const spacing = structureRegionSize(engine, structTypeId[engName], engineVersionCode) || 32
      const rx0 = Math.floor(rect.x0 / 16 / spacing) - 1
      const rx1 = Math.ceil(rect.x1 / 16 / spacing) + 1
      const rz0 = Math.floor(rect.z0 / 16 / spacing) - 1
      const rz1 = Math.ceil(rect.z1 / 16 / spacing) + 1
      for (let rz = rz0; rz <= rz1; rz++) {
        for (let rx = rx0; rx <= rx1; rx++) {
          const p = engineStructurePos(engine, structTypeId[engName], engineVersionCode, engineHi, engineLo, rx, rz)
          if (p) positions.push(p)
        }
      }
    }
    for (const p of positions) {
      if (p.x < rect.x0 || p.x > rect.x1 || p.z < rect.z0 || p.z > rect.z1) continue
      const sx = worldToScreenX(p.x)
      const sz = worldToScreenZ(p.z)
      const r = Math.max(3.5, Math.min(7, 4 + (s - 0.09) * 3))
      ctx.beginPath()
      ctx.arc(sx, sz, r, 0, Math.PI * 2)
      ctx.fillStyle = def.color
      ctx.fill()
      ctx.strokeStyle = rgba(theme.surface, 0.9)
      ctx.stroke()
      if (markerHits.length < MAX_MARKERS) {
        markerHits.push({ id: def.id, def, x: p.x, z: p.z, sx, sy: sz, color: def.color })
      }
    }
  }
}

/* ---------- 出生点 ---------- */
function drawSpawn() {
  if (!layers.spawn) return
  let wx = 0
  let wz = 0
  if (engineReady && engineCtxReady) {
    const sp = engineSpawnAt(engine, engineCtx)
    if (sp && sp.ok) { wx = sp.x; wz = sp.z }
  }
  const sx = worldToScreenX(wx)
  const sz = worldToScreenZ(wz)
  if (sx < -20 || sx > viewW + 20 || sz < -20 || sz > viewH + 20) return
  ctx.strokeStyle = theme.accent
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(sx - 7, sz)
  ctx.lineTo(sx + 7, sz)
  ctx.moveTo(sx, sz - 7)
  ctx.lineTo(sx, sz + 7)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(sx, sz, 3, 0, Math.PI * 2)
  ctx.fillStyle = theme.accent
  ctx.fill()
  ctx.fillStyle = rgba(theme.text, 0.95)
  ctx.font = '10px ui-monospace, monospace'
  ctx.fillText(`${wx}, ${wz}`, sx + 9, sz - 9)
}

/* ---------- 主绘制 ---------- */
function draw() {
  if (!ctx || !canvasEl.value) return
  const el = canvasEl.value
  const cssW = el.clientWidth || 1
  const cssH = el.clientHeight || 1
  if (viewW !== cssW || viewH !== cssH) {
    viewW = cssW
    viewH = cssH
  }
  dpr = Math.min(2, window.devicePixelRatio || 1)
  const bw = Math.round(cssW * dpr)
  const bh = Math.round(cssH * dpr)
  if (el.width !== bw || el.height !== bh) {
    el.width = bw
    el.height = bh
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = rgba(theme.surface, 1)
  ctx.fillRect(0, 0, viewW, viewH)

  const rect = visibleRect()
  if (layers.biome) drawBiome(rect)
  if (layers.ores) drawOres(rect)
  if (layers.slime) drawSlime(rect)
  if (layers.grid) drawGrid(rect)
  drawStructures(rect)
  drawSpawn()
}

/* ---------- 交互：拖拽平移 / 滚轮缩放 ---------- */
const drag = reactive({ active: false, moved: 0, lx: 0, ly: 0 })

function onDown(e) {
  if (e.button !== 0) return
  drag.active = true
  drag.moved = 0
  drag.lx = e.offsetX
  drag.ly = e.offsetY
}

function onMove(e) {
  const mx = e.offsetX
  const my = e.offsetY
  if (drag.active) {
    const dx = mx - drag.lx
    const dy = my - drag.ly
    drag.moved += Math.abs(dx) + Math.abs(dy)
    center.x -= dx / scale()
    center.z -= dy / scale()
    drag.lx = mx
    drag.ly = my
    bubble.value = null
    scheduleRender()
  }
  // 悬停信息
  const w = screenToWorld(mx, my)
  const hx = Math.round(w.x)
  const hz = Math.round(w.z)
  let hb
  if (engineReady && engineCtxReady) {
    let id = engineBiomeAt(engine, engineCtx, hx, 64, hz)
    if (CAVE_BIOMES.has(id)) id = engineBiomeAt(engine, engineCtx, hx, 319, hz)
    hb = { id, zh: mcBiomeName(id, 'zh-CN'), en: mcBiomeName(id, 'en-US'), color: mcBiomeColor(id), name: mcBiomeName(id, locale.value) }
  } else {
    hb = { id: -1, zh: '加载中', en: 'Loading', color: '#808080', name: locale.value === 'en-US' ? 'Loading' : '加载中' }
  }
  hoverInfo.value = { x: hx, z: hz, biome: hb }
  // 光标样式
  if (canvasEl.value) {
    canvasEl.value.style.cursor = hitTest(mx, my) ? 'pointer' : drag.active ? 'grabbing' : 'crosshair'
  }
}

function onUp(e) {
  if (!drag.active) return
  const wasClick = drag.moved < 4
  drag.active = false
  if (wasClick) {
    const hit = hitTest(e.offsetX, e.offsetY)
    if (hit) {
      bubble.value = {
        def: hit.def,
        x: hit.x,
        z: hit.z,
        color: hit.color,
        dist: Math.hypot(hit.x, hit.z),
        sx: hit.sx,
        sy: hit.sy
      }
    } else {
      bubble.value = null
    }
  }
}

function onLeave() {
  drag.active = false
  hoverInfo.value = null
}

function hitTest(mx, my) {
  let best = null
  let bestD = 12
  for (const m of markerHits) {
    const d = Math.hypot(m.sx - mx, m.sy - my)
    if (d < bestD) {
      bestD = d
      best = m
    }
  }
  return best
}

function onWheel(e) {
  const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
  const before = screenToWorld(e.offsetX, e.offsetY)
  zoom.value = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom.value * factor))
  const after = screenToWorld(e.offsetX, e.offsetY)
  center.x += before.x - after.x
  center.z += before.z - after.z
  scheduleRender()
}

function zoomBy(factor) {
  const before = screenToWorld(viewW / 2, viewH / 2)
  zoom.value = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom.value * factor))
  const after = screenToWorld(viewW / 2, viewH / 2)
  center.x += before.x - after.x
  center.z += before.z - after.z
  scheduleRender()
}

function resetView() {
  zoom.value = 1
  center.x = 0
  center.z = 0
  bubble.value = null
  scheduleRender()
}

/* ---------- 数据操作 ---------- */
function onSeedChange() {
  biomeCache.clear()
  rebuildEngineCtx()
  emit('update:seed', seedInput.value)
  scheduleRender()
}

function randomSeed() {
  let n
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Int32Array(1)
    crypto.getRandomValues(buf)
    n = Math.abs(buf[0])
  } else {
    n = Math.floor(Math.random() * 2147483647)
  }
  seedInput.value = String(n)
  onSeedChange()
}

function switchDimension(id) {
  if (dimension.value === id) return
  dimension.value = id
  biomeCache.clear()
  bubble.value = null
  rebuildEngineCtx()
  scheduleRender()
}

/** 智能搜索选中某个种子：填入并刷新地图 */
function onUseSeed(seed) {
  seedInput.value = String(seed)
  searchOpen.value = false
  onSeedChange()
  center.x = 0
  center.z = 0
  scheduleRender()
}

function onVersionChange() {
  biomeCache.clear()
  bubble.value = null
  rebuildEngineCtx()
  scheduleRender()
}

function toggleAllStructures(on) {
  for (const s of listStructures.value) structureOn[s.id] = on
  scheduleRender()
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text))
    flash(tt('lab.seed.copied'))
  } catch {
    flash(tt('lab.seed.copyFailed'))
  }
}

function copySeed() {
  copyText(seedInput.value)
}

function copyCoords() {
  const x = hoverInfo.value ? hoverInfo.value.x : Math.round(center.x)
  const z = hoverInfo.value ? hoverInfo.value.z : Math.round(center.z)
  copyText(`${x} ${z}`)
}

function openChunkbase() {
  const v = gameVersion.value || DEFAULT_GAME_VERSION
  const url = `https://www.chunkbase.com/apps/seed-map#seed=${encodeURIComponent(seedInput.value)}&version=${encodeURIComponent(v)}`
  try {
    window.electronAPI?.openExternal?.(url)
  } catch {
    flash(tt('lab.seed.copyFailed'))
  }
}

let noticeTimer = 0
function flash(msg) {
  notice.value = msg
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = ''
  }, 1600)
}

/* ---------- 气泡位置 ---------- */
const bubbleStyle = computed(() => {
  if (!bubble.value) return {}
  const left = Math.max(8, Math.min(viewW - 180, bubble.value.sx + 12))
  const top = Math.max(8, Math.min(viewH - 90, bubble.value.sy + 12))
  return { left: `${left}px`, top: `${top}px` }
})

/* ---------- 初始化 ---------- */
function initDefaults() {
  for (const s of structuresForDimension(dimension.value)) {
    if (structureOn[s.id] == null) structureOn[s.id] = true
  }
  for (const o of ORE_LAYERS) {
    if (oreOn[o.id] == null) oreOn[o.id] = false
  }
}

/* ---------- 引擎：初始化 / 切换维度种子版本 ---------- */

/** 重建当前维度的生成上下文（维度 / 版本 / 种子任一变化时调用） */
function rebuildEngineCtx() {
  if (!engine) return
  if (engineCtxReady) {
    destroyContext(engine, engineCtx)
    engineCtx = null
    engineCtxReady = false
  }
  engineVersionCode = versionCode(engine, gameVersion.value)
  engineCtx = createContext(engine, engineVersionCode, dimension.value)
  engineCtxReady = true
  const s = setSeed(engine, engineCtx, seedInput.value || '0', engineVersionCode)
  engineHi = s.hi
  engineLo = s.lo
  biomeCache.clear()
}

/** 懒构建结构名->类型 id 映射 */
function ensureStructTypes() {
  if (!engine || Object.keys(structTypeId).length) return
  const names = [
    'village', 'pillager_outpost', 'mansion', 'desert_pyramid', 'jungle_pyramid',
    'swamp_hut', 'igloo', 'monument', 'ocean_ruin', 'shipwreck', 'buried_treasure',
    'ruined_portal', 'ancient_city', 'trail_ruins', 'trial_chambers', 'mineshaft',
    'fortress', 'bastion_remnant', 'end_city'
  ]
  for (const n of names) structTypeId[n] = structureTypeId(engine, n)
}

/** 异步加载 wasm 引擎（首次进入时） */
async function initEngine() {
  try {
    engine = await loadEngine()
    ensureStructTypes()
    rebuildEngineCtx()
    biomeCache.clear() // 清掉引擎就绪前缓存的灰色底图
    engineReady = true
    engineLoaded.value = true
    scheduleRender()
  } catch (e) {
    console.error('种子地图引擎加载失败：', e)
  }
}

onMounted(() => {
  initDefaults()
  readTheme()
  ctx = canvasEl.value.getContext('2d')
  if (wrapEl.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => scheduleRender())
    ro.observe(wrapEl.value)
  }
  window.addEventListener('resize', scheduleRender)
  scheduleRender()
  initEngine()
})

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId)
  clearTimeout(noticeTimer)
  if (ro) ro.disconnect()
  window.removeEventListener('resize', scheduleRender)
})

/* ---------- 监听 ---------- */
watch(
  () => [seedInput.value, dimension.value, zoom.value, center.x, center.z, layers.biome, layers.structures, layers.ores, layers.slime, layers.grid, layers.spawn],
  () => scheduleRender()
)
watch(
  () => [locale.value, Object.values(structureOn).join(','), Object.values(oreOn).join(',')],
  () => scheduleRender()
)
</script>

<style scoped>
.seedmap-tool {
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: var(--text);
  min-height: 0;
}

/* ---------- 工具栏 ---------- */
.sm-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px;
}
.sm-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sm-field-version { min-width: 84px; }
.sm-select { cursor: pointer; }
.sm-field-seed {
  min-width: 240px;
  flex: 1;
}
.sm-label {
  font-size: 12px;
  color: var(--text-muted);
}
.sm-input {
  background: rgba(var(--surface-alt-rgb), 0.7);
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 12px;
  color: var(--text);
  padding: 7px 10px;
  outline: none;
}
.sm-input:focus {
  border-color: var(--accent);
}
.sm-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.sm-btn {
  background: rgba(var(--surface-alt-rgb), 0.7);
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 12px;
  color: var(--text);
  padding: 7px 12px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.sm-btn:hover {
  background: rgba(var(--hover-rgb), 0.9);
  border-color: rgba(var(--border-rgb), 1);
}
.sm-btn-sm {
  padding: 5px 9px;
  font-size: 12px;
}
.sm-btn-icon {
  min-width: 30px;
  padding: 7px 0;
  text-align: center;
}
.sm-spacer {
  flex: 1;
}
.sm-seg {
  display: inline-flex;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 12px;
  overflow: hidden;
}
.sm-seg-btn {
  background: transparent;
  border: none;
  color: var(--text-muted);
  padding: 7px 12px;
  cursor: pointer;
}
.sm-seg-btn.active {
  background: var(--accent-soft);
  color: var(--text);
}
.sm-zoom-group {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sm-zoom-text {
  min-width: 40px;
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
}

/* ---------- 主体布局 ---------- */
.sm-main {
  display: flex;
  gap: 12px;
  min-height: 420px;
  height: 62vh;
}
.sm-canvas-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 14px;
  overflow: hidden;
  background: rgba(var(--surface-rgb), 0.6);
}
.sm-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.sm-hover {
  position: absolute;
  left: 10px;
  bottom: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  border-radius: 11px;
  font-size: 12px;
  color: var(--text);
  background: rgba(var(--surface-rgb), 0.85);
  border: 1px solid rgba(var(--border-rgb), 0.8);
  pointer-events: none;
}
.sm-dot,
.sm-swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 6px;
  border: 1px solid rgba(var(--border-rgb), 0.9);
}
.sm-bubble {
  position: absolute;
  width: 168px;
  padding: 8px 10px;
  border-radius: 13px;
  background: rgba(var(--surface-rgb), 0.96);
  border: 1px solid rgba(var(--border-rgb), 1);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
}
.sm-bubble-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 5px;
}
.sm-bubble-title {
  flex: 1;
  font-size: 13px;
}
.sm-bubble-close {
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
}
.sm-bubble-close:hover {
  color: var(--text);
}
.sm-bubble-row {
  font-size: 12px;
}
.sm-muted {
  color: var(--text-muted);
}
.sm-notice {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 12px;
  background: var(--accent-soft);
  border: 1px solid var(--accent);
  color: var(--text);
}

/* ---------- 侧栏 ---------- */
.sm-side {
  width: 250px;
  flex: 0 0 250px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
}
.sm-group {
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 14px;
  padding: 10px;
  background: rgba(var(--surface-alt-rgb), 0.5);
}
.sm-group-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 8px;
}
.sm-mini-actions {
  display: flex;
  gap: 8px;
}
.sm-link {
  background: transparent;
  border: none;
  color: var(--accent);
  cursor: pointer;
  font-size: 12px;
  padding: 0;
}
.sm-check {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 3px 0;
  font-size: 13px;
  cursor: pointer;
}
.sm-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 260px;
  overflow-y: auto;
}
.sm-list-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 3px 0;
  font-size: 13px;
  cursor: pointer;
}
.sm-list-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sm-tiny {
  font-size: 11px;
}
.sm-empty {
  font-size: 12px;
  padding: 4px 0;
}
.sm-kv {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  margin-bottom: 8px;
}
.sm-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

/* ---------- 状态栏 ---------- */
.sm-status {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  border-top: 1px solid rgba(var(--border-rgb), 0.6);
  padding-top: 8px;
}
</style>
