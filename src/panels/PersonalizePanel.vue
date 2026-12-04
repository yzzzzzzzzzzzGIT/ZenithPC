<template>
  <div class="panel-personalize">
    <div class="personalize-card">
      <div class="title-xl">{{ L.title }}</div>
      <div class="muted" style="margin:4px 0 20px">{{ L.subtitle }}</div>

      <!-- ================= 主题 ================= -->
      <div class="group-head">
        <div class="title-md">{{ L.theme }}</div>
        <div class="line"></div>
        <button class="btn ghost tiny" @click="refreshThemes">{{ L.refreshThemes }}</button>
        <button class="btn ghost tiny" @click="openFolder">{{ L.openThemesFolder }}</button>
      </div>

      <div v-if="!themes.length" class="muted hint">{{ L.themesEmpty }}</div>
      <div v-else class="theme-grid">
        <button
          v-for="th in themes"
          :key="th.id"
          class="theme-swatch"
          :class="{ active: themeId === th.id, 'swatch-liquid': isLiquid(th) }"
          :style="swatchStyle(th)"
          :title="themeLabel(th)"
          @click="pickTheme(th.id)"
        >
          <span class="bar" :style="{ background: th.colors && th.colors.accent }"></span>
          <span class="tick">✓</span>
          <span class="label">{{ themeLabel(th) }}</span>
        </button>
      </div>

      <div class="muted hint">{{ L.themeHint }}</div>

      <div v-if="currentTheme" class="theme-meta">
        <span class="badge soft">{{ L.author }}：{{ currentTheme.author || '—' }}</span>
        <span class="badge soft">{{ L.windowStyle }}：{{ currentTheme.window && currentTheme.window.glass ? L.glassOn : L.glassOff }}</span>
        <span class="badge soft">{{ L.themeFile }}：{{ currentTheme.id }}.yml</span>
      </div>
      <div class="muted hint">{{ L.customThemeHint }}</div>

      <!-- ================= 显示模式 ================= -->
      <div class="group-head">
        <div class="title-md">{{ L.display }}</div>
        <div class="line"></div>
      </div>

      <div class="switch-row">
        <div>
          <label class="checkbox">
            <input v-model="oledMode" type="checkbox" />
            <span class="box">
              <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
                <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
            {{ L.oled }}
          </label>
          <div class="desc">{{ L.oledHint }}</div>
        </div>
        <span class="badge soft">{{ oledMode ? 'ON' : 'OFF' }}</span>
      </div>

      <div class="accent-block">
        <div class="accent-head">
          <span class="muted">{{ L.accent }}</span>
          <button class="btn ghost tiny" :disabled="!accentOverride" @click="resetAccent">
            {{ L.accentReset }}
          </button>
        </div>
        <div class="row accent-row">
          <input :value="accentOverride || '#3A78E0'" class="color-input" type="color" @input="accentOverride = $event.target.value" />
          <input
            v-model="accentOverride"
            class="hex-input mono"
            type="text"
            placeholder="#4C8BF5"
            maxlength="7"
            spellcheck="false"
            @blur="normalizeAccent"
          />
          <span class="swatch-preview" :style="{ background: accentPreview }"></span>
        </div>
        <div class="muted hint">{{ L.accentHint }}</div>
      </div>

      <div class="notice" style="margin-top:10px">
        <span class="dot"></span>
        <span>{{ L.noAds }}</span>
      </div>

      <!-- ================= 窗口效果 ================= -->
      <div class="group-head">
        <div class="title-md">{{ L.windowEffect }}</div>
        <div class="line"></div>
      </div>

      <div class="switch-row">
        <div>
          <label class="checkbox">
            <input v-model="glass" type="checkbox" />
            <span class="box">
              <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
                <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
            {{ L.glass }}
          </label>
          <div class="desc">{{ L.glassHint }}</div>
        </div>
        <span class="badge soft">{{ glass ? glassOpacity + '%' : '—' }}</span>
      </div>

      <div class="strength" :class="{ disabled: !glass }">
        <div class="strength-head">
          <span class="muted">{{ L.strength }}</span>
          <span class="muted">{{ L.strengthHint }}</span>
        </div>
        <input
          v-model.number="glassOpacity"
          class="slider"
          type="range"
          min="30"
          max="100"
          step="5"
          :disabled="!glass"
        />
      </div>

      <div class="alpha-preview">
        <div class="sample" :style="{ background: 'rgba(var(--bg-rgb), ' + previewAlpha + ')' }">
          {{ L.preview }} · {{ Math.round(previewAlpha * 100) }}%
        </div>
      </div>

      <!-- ================= 过渡动画速度 ================= -->
      <div class="strength">
        <div class="strength-head">
          <span class="muted">{{ L.animSpeed }}</span>
          <span class="muted">{{ L.animSpeedHint }}</span>
          <span class="badge soft">{{ Number(animSpeed).toFixed(1) }}×</span>
        </div>
        <input
          v-model.number="animSpeed"
          class="slider"
          type="range"
          min="0.5"
          max="1.6"
          step="0.1"
        />
      </div>

      <!-- ================= 背景媒体 ================= -->
      <div class="group-head">
        <div class="title-md">{{ L.bgImage }}</div>
        <div class="line"></div>
      </div>
      <div class="row">
        <button class="btn" @click="pick('backgroundImage', '图片', ['png','jpg','jpeg','gif','webp','bmp'])">
          {{ L.chooseImage }}
        </button>
        <button class="btn accent" :disabled="bingBusy" @click="fetchBingWallpaper">
          {{ bingBusy
            ? L.bingLoading
            : (lastBingPath && store.settings.backgroundImage === lastBingPath ? L.bingRefetch : L.bingWallpaper) }}
        </button>
        <button class="btn ghost" :disabled="!store.settings.backgroundImage" @click="clear('backgroundImage')">
          {{ L.removeBg }}
        </button>
      </div>

      <div
        class="bg-preview"
        :class="{ empty: !store.settings.backgroundImage }"
        :style="store.settings.backgroundImage ? { backgroundImage: 'url(' + toFileUrl(store.settings.backgroundImage) + ')' } : {}"
      >
        <template v-if="store.settings.backgroundImage">
          <span class="tag">{{ baseName(store.settings.backgroundImage) }}</span>
        </template>
        <template v-else>{{ L.noPreview }}</template>
      </div>
      <div v-if="bingCaption" class="muted bing-caption">{{ bingCaption }}</div>

      <div class="group-head">
        <div class="title-md">{{ L.bgVideo }}</div>
        <div class="line"></div>
      </div>
      <div class="row">
        <button class="btn" @click="pick('backgroundVideo', '视频', ['mp4','webm','mkv','mov'])">
          {{ L.chooseVideo }}
        </button>
        <button class="btn ghost" :disabled="!store.settings.backgroundVideo" @click="clear('backgroundVideo')">
          {{ L.stopVideo }}
        </button>
      </div>

      <div class="notice" :class="{ accent: hasMedia }" style="margin-top:10px">
        <span class="dot"></span>
        <span>{{ hasMedia ? L.mediaOn : L.mediaOff }}</span>
      </div>

      <!-- ================= 背景音乐 ================= -->
      <div class="group-head">
        <div class="title-md">{{ L.bgMusic }}</div>
        <div class="line"></div>
      </div>
      <div class="row">
        <button class="btn" @click="pick('backgroundMusic', '音频', ['mp3','wav','ogg','flac','m4a'])">
          {{ L.chooseMusic }}
        </button>
        <button class="btn ghost" :disabled="!store.settings.backgroundMusic" @click="clear('backgroundMusic')">
          {{ L.stopMusic }}
        </button>
      </div>
      <div class="muted hint">
        {{ L.musicHint }}
        <span v-if="store.settings.backgroundMusic" class="ellipsis" style="display:block;margin-top:2px">
          {{ baseName(store.settings.backgroundMusic) }}
        </span>
      </div>

      <div class="foot-row">
        <button class="btn ghost" @click="reset">{{ L.reset }}</button>
      </div>
      <div class="muted status">{{ status }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import {
  store,
  persistSettings,
  applyTheme,
  applyWindowChrome,
  applyOledMode,
  applyAccentOverride,
  clampGlassOpacity,
  loadThemes,
  findTheme,
  DEFAULT_THEME_ID
} from '../store/index.js'
import { t, locale } from '../i18n.js'

const themeId = ref(store.settings.themeId || DEFAULT_THEME_ID)
const glass = ref(!!store.settings.glassEffect)
const glassOpacity = ref(store.settings.glassOpacity ?? 88)
const animSpeed = ref(store.settings.animSpeed ?? 1)
const oledMode = ref(!!store.settings.oledMode)
const accentOverride = ref(store.settings.accentOverride || '')
const status = ref('')

/** 主题列表（来自 {exe}/ZenithPC/themes/*.yml） */
const themes = computed(() => store.themes || [])

/** 文案：依赖 locale，语言切换后自动重算 */
const L = computed(() => {
  locale.value
  return {
    title: t('personalize.title'),
    subtitle: t('personalize.subtitle'),
    theme: t('personalize.theme'),
    themeHint: t('personalize.themeHint'),
    customThemeHint: t('personalize.customThemeHint'),
    display: t('personal.display'),
    oled: t('personal.oled'),
    oledHint: t('personal.oledHint'),
    accent: t('personal.accent'),
    accentHint: t('personal.accentHint'),
    accentReset: t('personal.accentReset'),
    noAds: t('personal.noAds'),
    refreshThemes: t('personalize.refreshThemes'),
    openThemesFolder: t('personalize.openThemesFolder'),
    themesEmpty: t('personalize.themesEmpty'),
    themesReloaded: t('personalize.themesReloaded'),
    author: t('personalize.author'),
    windowStyle: t('personalize.windowStyle'),
    themeFile: t('personalize.themeFile'),
    glassOn: t('personalize.glassOn'),
    glassOff: t('personalize.glassOff'),
    windowEffect: t('personalize.windowEffect'),
    glass: t('personalize.glass'),
    glassHint: t('personalize.glassHint'),
    strength: t('personalize.strength'),
    strengthHint: t('personalize.strengthHint'),
    preview: t('personalize.preview'),
    bgImage: t('personalize.bgImage'),
    chooseImage: t('personalize.chooseImage'),
    bingWallpaper: t('personalize.bingWallpaper'),
    bingRefetch: t('personalize.bingRefetch'),
    bingLoading: t('personalize.bingLoading'),
    bingFailed: t('personalize.bingFailed', { msg: '{msg}' }),
    removeBg: t('personalize.removeBg'),
    bgVideo: t('personalize.bgVideo'),
    chooseVideo: t('personalize.chooseVideo'),
    stopVideo: t('personalize.stopVideo'),
    bgMediaHint: t('personalize.bgMediaHint'),
    mediaOn: t('personalize.mediaOn'),
    mediaOff: t('personalize.mediaOff'),
    bgMusic: t('personalize.bgMusic'),
    chooseMusic: t('personalize.chooseMusic'),
    stopMusic: t('personalize.stopMusic'),
    musicHint: t('personalize.musicHint'),
    noPreview: t('personalize.noPreview'),
    save: t('personalize.save'),
    reset: t('personalize.reset'),
    saved: t('personalize.saved'),
    resetDone: t('personalize.resetDone'),
    picked: t('personalize.picked', { path: '{path}' }),
    cleared: t('personalize.cleared'),
    saveFailed: t('personalize.saveFailed'),
    pickFailed: t('personalize.pickFailed', { msg: '{msg}' })
  }
})

/** 当前选中主题对象 */
const currentTheme = computed(() => findTheme(themeId.value))

/** 是否设置了背景图片 / 视频 */
const hasMedia = computed(() => !!(store.settings.backgroundImage || store.settings.backgroundVideo))

/** 窗口实际透明度（用于预览条） */
const previewAlpha = computed(() => {
  if (!glass.value) return 1
  return clampGlassOpacity(glassOpacity.value)
})

/** 自定义强调色的预览色：非法/为空时回退到当前主题强调色 */
const accentPreview = computed(() => {
  const hex = accentOverride.value
  if (/^#[0-9a-fA-F]{6}$/.test(hex)) return hex
  const th = findTheme(themeId.value)
  return (th && th.colors && th.colors.accent) || '#4C8BF5'
})

/** 输入框失焦时把强调色规整为合法 hex 或清空 */
function normalizeAccent() {
  const v = String(accentOverride.value || '').trim()
  if (!v) { accentOverride.value = ''; return }
  const m = /^#?([0-9a-fA-F]{6})$/.exec(v)
  accentOverride.value = m ? '#' + m[1].toLowerCase() : ''
}

/** 清除自定义强调色，回到主题强调色 */
function resetAccent() {
  accentOverride.value = ''
}

/** 液态玻璃主题：缩略图用多层光斑 + 折射渐变，避免和其他纯色主题撞脸 */
function isLiquid(th) {
  return !!(th && th.window && th.window.effect === 'liquid')
}

/** 主题色块样式：以主题背景色为底，选中时用强调色描边 */
function swatchStyle(th) {
  const c = (th && th.colors) || {}
  const accent = c.accent || '#4C8BF5'
  const base = {
    borderColor: themeId.value === th.id ? accent : '',
    boxShadow: themeId.value === th.id ? `0 0 0 3px ${accent}33` : ''
  }
  if (isLiquid(th)) {
    return {
      ...base,
      background: `
        radial-gradient(75% 60% at 20% 8%, rgba(255,255,255,.62), rgba(255,255,255,0) 62%),
        radial-gradient(60% 55% at 84% 26%, ${accent}88, rgba(0,0,0,0) 68%),
        radial-gradient(90% 70% at 62% 104%, rgba(150,230,255,.45), rgba(0,0,0,0) 70%),
        linear-gradient(155deg, ${c.background || '#25262E'}, ${accent}55)`
    }
  }
  return { ...base, background: c.background || '#25262E' }
}

/** 主题名称：英文界面优先用 nameEn */
function themeLabel(th) {
  if (!th) return ''
  if (locale.value === 'en-US' && th.nameEn) return th.nameEn
  return th.name || th.id
}

onMounted(async () => {
  if (!themes.value.length) await loadThemes()
  // 主题列表就绪后按持久化的 id 重新应用一次
  applyTheme(themeId.value)
  syncFromTheme()
})

/** 把主题里的窗口设置同步到本地控件 */
function syncFromTheme() {
  const th = findTheme(themeId.value)
  glass.value = !!(th.window && th.window.glass)
  glassOpacity.value = (th.window && th.window.opacity) || 88
}

// 主题实时预览 + 即时保存：切换主题立即改变控件颜色、背景色与窗口样式，
// 并立刻写盘（个性化页不再需要「保存」按钮）
watch(themeId, (v) => {
  store.settings.themeId = v
  applyTheme(v)
  syncFromTheme()
  persistAppearance()
})

// 窗口效果实时预览（用户可在主题基础上微调）
watch([glass, glassOpacity], () => {
  store.settings.glassEffect = glass.value
  store.settings.glassOpacity = glassOpacity.value
  applyWindowChrome()
  persistAppearance()
})

// 过渡动画速度实时预览（0.5× 慢 ~ 1.6× 快）
watch(animSpeed, (v) => {
  store.settings.animSpeed = Number(v) || 1
  applyWindowChrome()
  persistAppearance()
})

// OLED 纯黑模式实时预览
watch(oledMode, (v) => {
  store.settings.oledMode = !!v
  applyOledMode()
  persistAppearance()
})

// 自定义强调色实时预览
watch(accentOverride, (v) => {
  store.settings.accentOverride = v || ''
  applyAccentOverride()
  persistAppearance()
})

// 插件（如「时段配色」）修改强调色时，反向同步到本面板的显示
watch(
  () => store.settings.accentOverride,
  (v) => {
    const next = v || ''
    if (next !== accentOverride.value) accentOverride.value = next
  }
)

function pickTheme(id) {
  themeId.value = id
}

/** 重新扫描主题目录（用户自制主题后无需重启） */
async function refreshThemes() {
  await loadThemes()
  applyTheme(themeId.value)
  syncFromTheme()
  status.value = L.value.themesReloaded
}

/** 在文件管理器中打开主题目录 */
async function openFolder() {
  try {
    await window.electronAPI?.openThemesFolder?.()
  } catch (e) {
    status.value = L.value.pickFailed.replace('{msg}', e?.message || String(e))
  }
}

function toFileUrl(p) {
  if (!p) return ''
  if (/^(https?|file):/i.test(p)) return p
  return 'file:///' + String(p).replace(/\\/g, '/')
}

function baseName(p) {
  if (!p) return ''
  return String(p).split(/[\\/]/).pop()
}

async function pick(field, name, exts) {
  try {
    const files = await window.electronAPI?.openFilePicker([{ name, extensions: exts }])
    if (files && files.length) {
      store.settings[field] = files[0]
      applyWindowChrome()
      // 选完立即保存，无需再点「保存」
      const ok = await persistSettings({ [field]: files[0] })
      status.value = ok === false
        ? L.value.saveFailed
        : L.value.picked.replace('{path}', files[0])
    }
  } catch (e) {
    status.value = L.value.pickFailed.replace('{msg}', e?.message || String(e))
  }
}

async function clear(field) {
  store.settings[field] = ''
  applyWindowChrome()
  const ok = await persistSettings({ [field]: '' })
  status.value = ok === false ? L.value.saveFailed : L.value.cleared
}

/* ---------------- 必应每日一图 ---------------- */
const bingBusy = ref(false)
const lastBingPath = ref('')
const bingCaption = ref('')

async function fetchBingWallpaper() {
  if (bingBusy.value) return
  bingBusy.value = true
  status.value = L.value.bingLoading
  try {
    const res = await window.electronAPI?.fetchBingWallpaper?.({ random: true })
    if (!res?.path) throw new Error('no path')
    store.settings.backgroundImage = res.path
    lastBingPath.value = res.path
    bingCaption.value = [res.title, res.copyright].filter(Boolean).join(' · ')
    applyWindowChrome()
    // 拿到壁纸后立即保存
    const ok = await persistSettings({ backgroundImage: res.path })
    status.value = ok === false
      ? L.value.saveFailed
      : L.value.picked.replace('{path}', baseName(res.path))
  } catch (e) {
    status.value = L.value.bingFailed.replace('{msg}', e?.message || String(e))
  } finally {
    bingBusy.value = false
  }
}

/** 个性化设置即时写盘（去掉了底部「保存个性化设置」按钮） */
let saveTimer = 0
function persistAppearance() {
  // 连续拖动滑杆时合并写入，避免每次 change 都落盘
  clearTimeout(saveTimer)
  saveTimer = setTimeout(async () => {
    const ok = await persistSettings({
      themeId: themeId.value,
      glassEffect: glass.value,
      glassOpacity: glassOpacity.value,
      animSpeed: Number(animSpeed.value) || 1,
      oledMode: !!oledMode.value,
      accentOverride: accentOverride.value || ''
    })
    status.value = ok === false ? L.value.saveFailed : L.value.saved
  }, 180)
}

async function save() {
  const ok = await persistSettings({
    themeId: themeId.value,
    glassEffect: glass.value,
    glassOpacity: glassOpacity.value,
    animSpeed: Number(animSpeed.value) || 1,
    oledMode: !!oledMode.value,
    accentOverride: accentOverride.value || '',
    backgroundImage: store.settings.backgroundImage || '',
    backgroundVideo: store.settings.backgroundVideo || '',
    backgroundMusic: store.settings.backgroundMusic || ''
  })
  status.value = ok === false ? L.value.saveFailed : L.value.saved
}

async function reset() {
  themeId.value = DEFAULT_THEME_ID
  oledMode.value = false
  accentOverride.value = ''
  store.settings.backgroundImage = ''
  store.settings.backgroundVideo = ''
  store.settings.backgroundMusic = ''
  applyTheme(DEFAULT_THEME_ID)
  applyOledMode()
  applyAccentOverride()
  syncFromTheme()
  applyWindowChrome()
  await save()
  status.value = L.value.resetDone
}
</script>

<style scoped>
.panel-personalize { height: 100%; overflow-y: auto; }
.personalize-card {
  max-width: 780px;
  display: flex;
  flex-direction: column;
}

/* ---------- 主题 ---------- */
.theme-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.theme-swatch {
  position: relative;
  width: 92px;
  height: 60px;
  border-radius: 14px;
  border: 2px solid var(--border);
  color: #fff;
  font-size: 11px;
  font-family: var(--font);
  cursor: pointer;
  transition: transform .12s ease, border-color .12s ease, box-shadow .12s ease;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding: 0 0 6px;
  text-shadow: 0 1px 2px rgba(0, 0, 0, .55);
  overflow: hidden;
}
.theme-swatch:hover { transform: translateY(-2px); }
.theme-swatch .bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 6px;
}
.theme-swatch .tick {
  position: absolute;
  top: 8px;
  right: 8px;
  font-size: 12px;
  opacity: 0;
  transition: opacity .12s ease;
}
.theme-swatch.active .tick { opacity: 1; }
.theme-swatch .label { pointer-events: none; }

/* 液态玻璃缩略图：内部光晕 + 顶部镜面亮弧 + 底部折射，突出“水滴玻璃”质感 */
.theme-swatch.swatch-liquid::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  background:
    radial-gradient(38% 30% at 30% 24%, rgba(255,255,255,.7), rgba(255,255,255,0) 70%),
    radial-gradient(30% 26% at 72% 64%, rgba(255,255,255,.34), rgba(255,255,255,0) 72%),
    radial-gradient(46% 34% at 58% 96%, rgba(170,240,255,.42), rgba(170,240,255,0) 70%);
  filter: blur(1.2px);
  animation: swatch-drift 9s ease-in-out infinite alternate;
}
.theme-swatch.swatch-liquid::after {
  content: '';
  position: absolute;
  inset: 1px;
  z-index: 1;
  border-radius: inherit;
  pointer-events: none;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, .8),
    inset 0 -7px 12px rgba(255, 255, 255, .16),
    inset 0 0 0 1px rgba(255, 255, 255, .18);
}
.theme-swatch.swatch-liquid .bar,
.theme-swatch.swatch-liquid .tick,
.theme-swatch.swatch-liquid .label { z-index: 2; }

@keyframes swatch-drift {
  from { transform: translate3d(-4%, -2%, 0) scale(1); }
  to   { transform: translate3d(5%, 3%, 0) scale(1.08); }
}
@media (prefers-reduced-motion: reduce) {
  .theme-swatch.swatch-liquid::before { animation: none; }
}

.theme-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

/* ---------- 窗口效果 ---------- */
.strength { margin-top: 14px; }
.strength.disabled { opacity: .5; }
.strength-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  margin-bottom: 4px;
}
.strength .slider { width: 100%; }

/* ---------- 显示模式：自定义强调色 ---------- */
.accent-block { margin-top: 16px; }
.accent-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  margin-bottom: 8px;
}
.accent-row { align-items: center; }
.color-input {
  width: 44px;
  height: 32px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  cursor: pointer;
}
.color-input::-webkit-color-swatch-wrapper { padding: 0; }
.color-input::-webkit-color-swatch { border: none; border-radius: 9px; }
.hex-input {
  width: 110px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
  outline: none;
}
.hex-input:focus { border-color: var(--accent); }
.swatch-preview {
  width: 32px;
  height: 32px;
  border-radius: 12px;
  border: 1px solid var(--border);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

/* ---------- 通用 ---------- */
.section { margin: 24px 0 8px; }
.row { display: flex; gap: 8px; }
.hint { font-size: 12px; margin-top: 10px; line-height: 1.7; }
.foot-row { display: flex; gap: 8px; margin-top: 28px; }
.status { font-size: 12px; margin-top: 14px; word-break: break-all; min-height: 16px; }
.btn.tiny { font-size: 12px; padding: 4px 10px; }
</style>
