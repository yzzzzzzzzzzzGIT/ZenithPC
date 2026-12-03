<template>
  <div class="panel-mp">
    <!-- ==================== 模式选择 ==================== -->
    <div v-if="mode === 'select'" class="mp-select">
      <div class="mp-select-head">
        <div class="mp-select-title">{{ tt('lab.mp.mode.title') }}</div>
        <div class="mp-select-sub">{{ tt('lab.mp.mode.subtitle') }}</div>
      </div>

      <div class="mp-mode-list">
        <div
          v-for="m in MODES"
          :key="m.id"
          class="mp-mode-card"
          :class="{ disabled: m.soon }"
          @click="pick(m)"
        >
          <span class="mp-mode-icon">
            <img v-if="m.isImg" :src="m.icon" alt="" />
            <span v-else v-html="m.icon"></span>
          </span>
          <span class="mp-mode-text">
            <span class="mp-mode-name">{{ tt(m.nameKey) }}</span>
            <span class="mp-mode-desc">{{ tt(m.descKey) }}</span>
            <span v-if="m.latency" class="mp-latency">
              <span class="mp-latency-val" :style="{ color: latencyColor(m.latency) }">
                {{ tt('lab.mp.mode.latency') }} {{ m.latency }}
              </span>
              <span
                v-if="m.latencyFar"
                class="mp-latency-far"
                :style="{ color: latencyColor(m.latencyFar) }"
              >
                · {{ tt('lab.mp.mode.latencyFar') }} {{ m.latencyFar }}
              </span>
            </span>
          </span>
          <span v-if="m.soon" class="mp-mode-soon">{{ tt('lab.mp.mode.comingSoon') }}</span>
        </div>
      </div>
    </div>

    <!-- ==================== 陶瓦联机（保持原源码不变） ==================== -->
    <div v-else-if="mode === 'terracotta'" class="mp-mode-view">
      <button class="mp-back-btn" @click="mode = 'select'">← {{ tt('lab.mp.mode.back') }}</button>
      <MultiplayerTool />
    </div>

    <!-- ==================== 内置联机（占位） ==================== -->
    <div v-else-if="mode === 'builtin'" class="mp-mode-view">
      <button class="mp-back-btn" @click="mode = 'select'">← {{ tt('lab.mp.mode.back') }}</button>
      <div class="mp-placeholder">
        <div class="mp-placeholder-title">{{ tt('lab.mp.mode.builtin') }}</div>
        <div class="mp-placeholder-desc">{{ tt('lab.mp.mode.comingSoon') }}</div>
      </div>
    </div>

    <!-- ==================== 红石联机（占位） ==================== -->
    <div v-else-if="mode === 'redstone'" class="mp-mode-view">
      <button class="mp-back-btn" @click="mode = 'select'">← {{ tt('lab.mp.mode.back') }}</button>
      <div class="mp-placeholder">
        <div class="mp-placeholder-title">{{ tt('lab.mp.mode.redstone') }}</div>
        <div class="mp-placeholder-desc">{{ tt('lab.mp.mode.comingSoon') }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * MultiplayerPanel —— 联机（独立导航页）
 *
 * 进入后先展示「联机方式选择」，共三种：
 *   1. ZenithPC 内置联机（占位，待开发）
 *   2. 陶瓦联机 —— 原 MultiplayerTool.vue 原样保留，源码不变
 *   3. 红石联机（占位，待开发）
 *
 * 说明：MultiplayerTool.vue 未做任何改动，本面板仅在其外层加一层模式选择。
 */
import { ref, onMounted, watch } from 'vue'
import { store } from '../store/index.js'
import { t, locale } from '../i18n.js'
import { zh as labZh, en as labEn } from '../locales/lab-community.js'
import MultiplayerTool from '../components/lab/MultiplayerTool.vue'
import terracottaImg from '../../Assets/Red_Glazed_Terracotta.png'
import redstoneImg from '../../Assets/Redstone_Block.png'

/** 本地文案查找（与 MultiplayerTool 一致：先查 lab-community，再回退 i18n） */
function tt(key) {
  const dict = locale.value === 'en-US' ? labEn : labZh
  let text = dict[key]
  if (text == null) text = labZh[key]
  if (text == null) return t(key)
  return text
}

const mode = ref('select')

const ICONS = {
  builtin: '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M5,5 L19,5 L19,7 L9,17 L19,17 L19,19 L5,19 L5,17 L15,7 L5,7 Z" fill="currentColor"/></svg>',
  terracotta: terracottaImg,
  redstone: redstoneImg
}

const MODES = [
  { id: 'builtin', nameKey: 'lab.mp.mode.builtin', descKey: 'lab.mp.mode.builtinDesc', icon: ICONS.builtin, soon: true },
  { id: 'terracotta', nameKey: 'lab.mp.mode.terracotta', descKey: 'lab.mp.mode.terracottaDesc', icon: ICONS.terracotta, isImg: true, soon: false, latency: '60–120 ms', latencyFar: '120–180 ms' },
  { id: 'redstone', nameKey: 'lab.mp.mode.redstone', descKey: 'lab.mp.mode.redstoneDesc', icon: ICONS.redstone, isImg: true, soon: true, latency: '30–80 ms', latencyFar: '60–100 ms' }
]

/** 当前主题背景是否为浅色（白底主题需要更深的延迟配色才看得清） */
const isLightTheme = ref(false)

function detectThemeLuminance() {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--bg-rgb').trim()
    const parts = raw.split(',').map((v) => Number(v.trim()))
    if (parts.length < 3 || parts.some((v) => !Number.isFinite(v))) return
    const lum = (0.299 * parts[0] + 0.587 * parts[1] + 0.114 * parts[2]) / 255
    isLightTheme.value = lum > 0.6
  } catch {
    /* 忽略 */
  }
}

// 延迟档位色板：深色主题用亮色，浅色主题用深色，保证两种背景都有足够对比度
const PALETTE_DARK = ['#4ade80', '#a3e635', '#fde047', '#fb923c', '#f87171', '#dc2626']
const PALETTE_LIGHT = ['#15803d', '#4d7c0f', '#854d0e', '#c2410c', '#b91c1c', '#7f1d1d']

/** 按延迟档位取色：低→高 = 绿→黄→橙→红（取区间中值判定，非连续渐变） */
function latencyColor(range) {
  const matched = String(range || '').match(/(\d+)\D+(\d+)/)
  if (!matched) return 'var(--text-muted)'
  const mid = (Number(matched[1]) + Number(matched[2])) / 2
  const palette = isLightTheme.value ? PALETTE_LIGHT : PALETTE_DARK
  if (mid <= 40) return palette[0]
  if (mid <= 70) return palette[1]
  if (mid <= 100) return palette[2]
  if (mid <= 130) return palette[3]
  if (mid <= 160) return palette[4]
  return palette[5]
}

onMounted(() => {
  detectThemeLuminance()
})

// 主题 / OLED / 强调色变化时重新判断背景明暗（等 applyTheme 写完 CSS 变量后再读）
watch(
  () => [store.settings.themeId, store.settings.oledMode, store.settings.accentOverride, store.settings.glassEffect],
  () => {
    requestAnimationFrame(detectThemeLuminance)
  }
)

function pick(m) {
  if (m.soon) return
  mode.value = m.id
}
</script>

<style scoped>
.panel-mp {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding-bottom: 24px;
}

/* ---------- 模式选择 ---------- */
.mp-select {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  flex: 1;
  min-height: 0;
  padding-top: 40px;
}
.mp-select-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.mp-select-title {
  font-size: 30px;
  font-weight: 700;
}
.mp-select-sub {
  font-size: 15px;
  color: var(--text-muted);
}
.mp-mode-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 14px;
  width: 540px;
  max-width: 100%;
  margin: auto;
}
.mp-mode-card {
  position: relative;
  appearance: none;
  margin: 0;
  display: grid;
  grid-template-columns: 54px 1fr auto;
  align-items: center;
  gap: 16px;
  padding: 18px 22px;
  width: 100%;
  box-sizing: border-box;
  height: 116px;
  overflow: hidden;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 16px;
  background: rgba(var(--surface-alt-rgb), 0.5);
  color: var(--text);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s, transform 0.1s;
}

/* 禁用态：不可点击，加灰色半透明蒙版 */
.mp-mode-card.disabled {
  cursor: not-allowed;
  pointer-events: none;
}
.mp-mode-card.disabled::after {
  content: '';
  position: absolute;
  inset: 0;
  background: rgba(128, 128, 128, 0.35);
  border-radius: inherit;
  z-index: 10;
}
.mp-mode-card:hover {
  border-color: rgba(var(--accent-rgb), 0.7);
  background: rgba(var(--accent-rgb), 0.08);
}
.mp-mode-card:active {
  transform: scale(0.995);
}
.mp-mode-icon {
  display: inline-flex;
  color: var(--accent);
  flex-shrink: 0;
}
.mp-mode-icon svg,
.mp-mode-icon img {
  width: 54px;
  height: 54px;
  object-fit: contain;
  image-rendering: pixelated;
}
.mp-mode-text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
}
.mp-mode-name {
  font-size: 19px;
  font-weight: 700;
}
.mp-mode-desc {
  font-size: 13px;
  color: var(--text-muted);
}
/* 延迟范围：色条与文字统一按「低→高 = 绿→黄→红」渐变 */
.mp-latency {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}
.mp-latency-val {
  font-size: 12px;
  font-weight: 600;
}
.mp-latency-far {
  font-size: 12px;
  font-weight: 500;
  opacity: 0.9;
}
.mp-mode-soon {
  position: relative;
  z-index: 11;
  font-size: 11px;
  color: var(--text-muted);
  border: 1px solid rgba(var(--border-rgb), 0.9);
  border-radius: 999px;
  padding: 3px 10px;
  flex-shrink: 0;
  background: var(--surface-alt);
}

/* ---------- 模式内容 ---------- */
.mp-mode-view {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.mp-back-btn {
  align-self: flex-start;
  font-size: 13px;
  color: var(--text-muted);
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 4px 0;
}
.mp-back-btn:hover {
  color: var(--accent);
}
.mp-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 240px;
  border: 1px dashed rgba(var(--border-rgb), 0.9);
  border-radius: 12px;
  color: var(--text-muted);
}
.mp-placeholder-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--text);
}
.mp-placeholder-desc {
  font-size: 12px;
}
</style>
