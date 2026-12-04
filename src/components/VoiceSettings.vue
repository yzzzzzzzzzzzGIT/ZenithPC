<template>
  <div class="vs-page">
    <div class="vs-head">
      <button class="vs-back" :title="t('ai.voiceBack')" @click="$emit('close')">
        <svg viewBox="0 0 24 24" width="16" height="16">
          <path d="M14.5,6 L8.5,12 L14.5,18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="vs-title">{{ t('ai.voiceSettings') }}</div>
      <transition name="fade">
        <span v-if="saved" class="vs-saved">✓ {{ t('ai.voiceSaved') }}</span>
      </transition>
    </div>

    <div class="vs-body">
      <!-- 音色 -->
      <div class="vs-group">
        <div class="vs-label">{{ t('ai.voiceTimbre') }}</div>
        <input
          v-model="q"
          class="vs-search"
          type="text"
          :placeholder="t('ai.voiceSearch')"
          spellcheck="false"
        />
        <div class="vs-filters">
          <button class="vs-filter" :class="{ active: lang === 'zh' }" @click="lang = 'zh'">
            {{ t('ai.voiceChinese') }}
          </button>
          <button class="vs-filter" :class="{ active: lang === 'all' }" @click="lang = 'all'">
            {{ t('ai.voiceAllLangs') }}
          </button>
          <span class="vs-count">{{ shownCount }}</span>
        </div>
        <div class="vs-voices-wrap">
          <section v-for="g in voiceGroups" :key="g.locale" class="vs-lang-group">
            <div class="vs-lang-head">
              <span class="vs-lang-name">{{ g.label }}</span>
              <span class="vs-lang-code">{{ g.locale }}</span>
              <span class="vs-lang-count">{{ g.items.length }}</span>
            </div>
            <div class="vs-voices">
              <button
                v-for="v in g.items"
                :key="v.ShortName"
                class="vs-voice available"
                :class="{ active: settings.voice === v.ShortName }"
                @click="pickVoice(v.ShortName)"
              >
                <span class="vs-voice-name">
                  <b class="vs-vname">{{ v.Name }}</b>
                  <em class="vs-locale">{{ v.EnName }}</em>
                </span>
                <span class="vs-badge ok">{{ v.Gender === 'Female' ? t('ai.voiceFemale') : t('ai.voiceMale') }}</span>
              </button>
            </div>
          </section>
        </div>
        <div class="vs-hint muted">{{ t('ai.voiceLockedHint') }}</div>
        <div class="vs-fallback">
          <button
            class="vs-voice available"
            :class="{ active: settings.voice === 'baidu-female' }"
            @click="pickVoice('baidu-female')"
          >
            <span class="vs-voice-name">{{ t('ai.voiceBaidu') }}</span>
            <span class="vs-badge">{{ t('ai.voiceFallback') }}</span>
          </button>
        </div>
      </div>

      <!-- 语速 -->
      <div class="vs-group">
        <div class="vs-label-row">
          <span class="vs-label">{{ t('ai.voiceSpeed') }}</span>
          <span class="vs-value">{{ settings.spd }} / 5</span>
        </div>
        <input
          v-model.number="settings.spd"
          class="vs-range"
          type="range"
          min="1"
          max="5"
          step="1"
          @input="persist"
        />
      </div>

      <!-- 音调 -->
      <div class="vs-group">
        <div class="vs-label-row">
          <span class="vs-label">{{ t('ai.voicePitch') }}</span>
          <span class="vs-value">{{ settings.pitch > 0 ? '+' : '' }}{{ settings.pitch }}%</span>
        </div>
        <input
          v-model.number="settings.pitch"
          class="vs-range"
          type="range"
          min="-20"
          max="20"
          step="1"
          @input="persist"
        />
        <div class="vs-hint muted">{{ t('ai.voicePitchHint') }}</div>
      </div>

      <!-- 音量 -->
      <div class="vs-group">
        <div class="vs-label-row">
          <span class="vs-label">{{ t('ai.voiceVolume') }}</span>
          <span class="vs-value">{{ settings.volume }}%</span>
        </div>
        <input
          v-model.number="settings.volume"
          class="vs-range"
          type="range"
          min="0"
          max="100"
          step="5"
          @input="persist"
        />
      </div>

      <div class="vs-actions">
        <button class="vs-preview" :disabled="previewing" @click="preview">
          {{ previewing ? t('ai.voicePreviewing') : t('ai.voicePreview') }}
        </button>
        <button class="vs-reset" @click="reset">{{ t('ai.voiceReset') }}</button>
      </div>
      <div v-if="failed" class="vs-error">{{ t(failKey) }}</div>
    </div>
  </div>
</template>

<script setup>
/**
 * 声音设置页：语速 / 音调 / 音量 / 音色列表。
 * 设置保存在 localStorage，朗读器每次播放前读取。
 */
import { ref, reactive, computed, onMounted } from 'vue'
import { t } from '../i18n.js'
import {
  getVoiceSettings,
  saveVoiceSettings,
  applyVoiceSettings,
  DEFAULT_VOICE_SETTINGS
} from '../utils/aiSpeech.js'

defineEmits(['close'])

const settings = reactive(getVoiceSettings())
const saved = ref(false)
const previewing = ref(false)
const failed = ref(false)
const failKey = ref('ai.voiceNeedNetwork')
let savedTimer = null
let audio = null

/** 内置兜底：微软 Edge 中文音色（IPC 不可用时使用） */
const FALLBACK_VOICES = [
  { ShortName: 'zh-CN-XiaoxiaoNeural', Name: '晓晓', EnName: 'Xiaoxiao', Gender: 'Female', Locale: 'zh-CN', LocaleLabel: '普通话' },
  { ShortName: 'zh-CN-XiaoyiNeural', Name: '晓伊', EnName: 'Xiaoyi', Gender: 'Female', Locale: 'zh-CN', LocaleLabel: '普通话' },
  { ShortName: 'zh-CN-YunxiNeural', Name: '云希', EnName: 'Yunxi', Gender: 'Male', Locale: 'zh-CN', LocaleLabel: '普通话' },
  { ShortName: 'zh-CN-YunjianNeural', Name: '云健', EnName: 'Yunjian', Gender: 'Male', Locale: 'zh-CN', LocaleLabel: '普通话' },
  { ShortName: 'zh-CN-YunxiaNeural', Name: '云夏', EnName: 'Yunxia', Gender: 'Male', Locale: 'zh-CN', LocaleLabel: '普通话' },
  { ShortName: 'zh-CN-YunyangNeural', Name: '云扬', EnName: 'Yunyang', Gender: 'Male', Locale: 'zh-CN', LocaleLabel: '普通话' },
  { ShortName: 'zh-CN-XiaoxuanNeural', Name: '晓萱', EnName: 'Xiaoxuan', Gender: 'Female', Locale: 'zh-CN', LocaleLabel: '普通话' },
  { ShortName: 'zh-CN-liaoning-XiaobeiNeural', Name: '晓北', EnName: 'Xiaobei', Gender: 'Female', Locale: 'zh-CN-liaoning', LocaleLabel: '东北官话' },
  { ShortName: 'zh-CN-shaanxi-XiaoniNeural', Name: '晓妮', EnName: 'Xiaoni', Gender: 'Female', Locale: 'zh-CN-shaanxi', LocaleLabel: '中原官话' },
  { ShortName: 'zh-TW-HsiaoChenNeural', Name: '曉臻', EnName: 'HsiaoChen', Gender: 'Female', Locale: 'zh-TW', LocaleLabel: '台湾' },
  { ShortName: 'zh-TW-HsiaoYuNeural', Name: '曉雨', EnName: 'HsiaoYu', Gender: 'Female', Locale: 'zh-TW', LocaleLabel: '台湾' },
  { ShortName: 'zh-TW-YunJheNeural', Name: '雲哲', EnName: 'YunJhe', Gender: 'Male', Locale: 'zh-TW', LocaleLabel: '台湾' },
  { ShortName: 'zh-HK-HiuGaaiNeural', Name: '曉佳', EnName: 'HiuGaai', Gender: 'Female', Locale: 'zh-HK', LocaleLabel: '粤语' },
  { ShortName: 'zh-HK-HiuMaanNeural', Name: '曉曼', EnName: 'HiuMaan', Gender: 'Female', Locale: 'zh-HK', LocaleLabel: '粤语' },
  { ShortName: 'zh-HK-WanLungNeural', Name: '雲龍', EnName: 'WanLung', Gender: 'Male', Locale: 'zh-HK', LocaleLabel: '粤语' }
]

/** 全部可用音色（来自主进程的微软 Edge 音色清单，约 318 个） */
const allVoices = ref([])
const q = ref('')
const lang = ref('all')

/** 中文地区的显示名；其他语言交给 Intl.DisplayNames */
const ZH_LABELS = {
  'zh-CN': '普通话',
  'zh-CN-liaoning': '东北官话',
  'zh-CN-shaanxi': '中原官话',
  'zh-TW': '台湾',
  'zh-HK': '粤语'
}
const ZH_RANK = { 'zh-CN': 0, 'zh-CN-liaoning': 1, 'zh-CN-shaanxi': 2, 'zh-TW': 3, 'zh-HK': 4 }
let displayNames = null
try {
  displayNames = new Intl.DisplayNames(['zh-CN'], { type: 'language' })
} catch {
  displayNames = null
}

function localeLabel(locale) {
  if (ZH_LABELS[locale]) return ZH_LABELS[locale]
  if (/^zh/i.test(locale)) return '中文 · ' + locale
  try {
    return displayNames?.of(locale) || locale
  } catch {
    return locale
  }
}

/** 按语言分组：中文置顶，其余按地区代码排序 */
const voiceGroups = computed(() => {
  const kw = q.value.trim().toLowerCase()
  const list = allVoices.value.filter((v) => {
    if (lang.value === 'zh' && !/^zh/i.test(v.Locale || '')) return false
    if (!kw) return true
    return (
      String(v.Name || '').toLowerCase().includes(kw) ||
      String(v.EnName || '').toLowerCase().includes(kw) ||
      String(v.ShortName || '').toLowerCase().includes(kw) ||
      String(v.Locale || '').toLowerCase().includes(kw)
    )
  })
  const map = new Map()
  for (const v of list) {
    const key = v.Locale || 'other'
    if (!map.has(key)) map.set(key, { locale: key, label: localeLabel(key), items: [] })
    map.get(key).items.push(v)
  }
  const groups = [...map.values()]
  groups.sort((a, b) => {
    const az = /^zh/i.test(a.locale) ? 0 : 1
    const bz = /^zh/i.test(b.locale) ? 0 : 1
    if (az !== bz) return az - bz
    if (az === 0) return (ZH_RANK[a.locale] ?? 9) - (ZH_RANK[b.locale] ?? 9)
    return a.locale.localeCompare(b.locale)
  })
  return groups
})

const shownCount = computed(() => voiceGroups.value.reduce((n, g) => n + g.items.length, 0))

onMounted(async () => {
  try {
    const list = await window.electronAPI?.ttsVoices?.()
    allVoices.value = Array.isArray(list) && list.length ? list : FALLBACK_VOICES
  } catch {
    allVoices.value = FALLBACK_VOICES
  }
})

function persist() {
  saveVoiceSettings({ ...settings })
  saved.value = true
  if (savedTimer) clearTimeout(savedTimer)
  savedTimer = setTimeout(() => (saved.value = false), 1500)
}

/** 选择音色（单选） */
function pickVoice(id) {
  settings.voice = id
  persist()
}

function reset() {
  Object.assign(settings, { ...DEFAULT_VOICE_SETTINGS })
  persist()
}

async function preview() {
  const api = window.electronAPI
  if (!api?.ttsSpeak) return
  failed.value = false
  previewing.value = true
  try {
    const res = await api
      .ttsSpeak({
        text: t('ai.voiceSample'),
        spd: settings.spd,
        pitch: settings.pitch,
        voice: settings.voice
      })
      .catch(() => null)
    if (!res?.success || !res.dataUrl) {
      failKey.value = 'ai.voiceNeedNetwork'
      failed.value = true
      previewing.value = false
      return
    }
    if (audio) {
      try { audio.pause() } catch { /* 忽略 */ }
    }
    const el = new Audio(res.dataUrl)
    applyVoiceSettings(el)
    audio = el
    el.onended = () => (previewing.value = false)
    el.onerror = () => (previewing.value = false)
    await el.play().catch(() => {
      previewing.value = false
    })
  } catch {
    failed.value = true
    previewing.value = false
  }
}
</script>

<style scoped>
.vs-page {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  background: transparent;
  animation: vs-in 0.22s cubic-bezier(0.22, 0.8, 0.3, 1);
}
@keyframes vs-in {
  from { opacity: 0; transform: translateY(6px) scale(0.995); }
  to { opacity: 1; transform: none; }
}
.vs-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 18px 12px;
}
.vs-back {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: 13px;
  border: 1px solid var(--border-rgb, rgba(255, 255, 255, 0.12));
  background: rgba(255, 255, 255, 0.05);
  color: var(--text, #e8ebf2);
  cursor: pointer;
  transition: background 0.18s ease, transform 0.18s ease;
}
.vs-back:hover {
  background: rgba(var(--accent-rgb, 76, 139, 245), 0.2);
  transform: translateX(-1px);
}
.vs-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text, #e8ebf2);
  letter-spacing: 0.02em;
}
.vs-saved {
  margin-left: auto;
  font-size: 11px;
  color: rgb(var(--accent-rgb, 76, 139, 245));
}
.vs-body {
  flex: 1;
  overflow-y: auto;
  padding: 4px 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.vs-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.vs-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text, #e8ebf2);
  opacity: 0.9;
}
.vs-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.vs-value {
  font-size: 11px;
  color: var(--muted, #98a0b3);
  font-variant-numeric: tabular-nums;
}
.vs-search {
  width: 100%;
  padding: 8px 11px;
  border-radius: 14px;
  border: 1px solid var(--border-rgb, rgba(255, 255, 255, 0.12));
  background: rgba(255, 255, 255, 0.05);
  color: var(--text, #e8ebf2);
  font-size: 12px;
  outline: none;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.vs-search:focus {
  border-color: rgba(var(--accent-rgb, 76, 139, 245), 0.6);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb, 76, 139, 245), 0.12);
}
.vs-filters {
  display: flex;
  align-items: center;
  gap: 6px;
}
.vs-filter {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--border-rgb, rgba(255, 255, 255, 0.12));
  background: transparent;
  color: var(--muted, #98a0b3);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.16s ease;
}
.vs-filter.active {
  color: rgb(var(--accent-rgb, 76, 139, 245));
  border-color: rgba(var(--accent-rgb, 76, 139, 245), 0.5);
  background: rgba(var(--accent-rgb, 76, 139, 245), 0.12);
}
.vs-count {
  margin-left: auto;
  font-size: 10px;
  color: var(--muted, #98a0b3);
  font-variant-numeric: tabular-nums;
}
.vs-fallback {
  margin-top: 2px;
}
.vs-voices {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.vs-lang-group + .vs-lang-group {
  margin-top: 14px;
}
.vs-lang-head {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: 6px;
}
.vs-lang-name {
  font-size: 11px;
  font-weight: 600;
  color: var(--text, #e8ebf2);
}
.vs-lang-code {
  font-size: 10px;
  color: var(--muted, #98a0b3);
  opacity: 0.75;
}
.vs-lang-count {
  margin-left: auto;
  font-size: 10px;
  color: var(--muted, #98a0b3);
  font-variant-numeric: tabular-nums;
}
.vs-voice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 9px 11px;
  border-radius: 14px;
  border: 1px solid var(--border-rgb, rgba(255, 255, 255, 0.1));
  background: rgba(255, 255, 255, 0.04);
  font-size: 12px;
  color: var(--text, #e8ebf2);
  text-align: left;
}
.vs-voice.available {
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease, transform 0.18s ease;
}
.vs-voice.available:hover {
  transform: translateY(-1px);
  border-color: rgba(var(--accent-rgb, 76, 139, 245), 0.5);
}
.vs-voice.available.active {
  border-color: rgb(var(--accent-rgb, 76, 139, 245));
  background: rgba(var(--accent-rgb, 76, 139, 245), 0.14);
  box-shadow: 0 0 0 1px rgba(var(--accent-rgb, 76, 139, 245), 0.25) inset;
}
.vs-voice.locked {
  opacity: 0.42;
  cursor: not-allowed;
}
.vs-voice-name {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.vs-vname {
  font-weight: 700;
  font-size: 12.5px;
}
.vs-locale {
  display: block;
  margin-top: 1px;
  font-style: normal;
  font-size: 9.5px;
  opacity: 0.65;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.vs-badge {
  flex: 0 0 auto;
  font-size: 9px;
  padding: 2px 6px;
  border-radius: 999px;
  border: 1px solid var(--border-rgb, rgba(255, 255, 255, 0.12));
  color: var(--muted, #98a0b3);
}
.vs-badge.ok {
  color: rgb(var(--accent-rgb, 76, 139, 245));
  border-color: rgba(var(--accent-rgb, 76, 139, 245), 0.4);
  background: rgba(var(--accent-rgb, 76, 139, 245), 0.12);
}
.vs-hint {
  font-size: 11px;
  line-height: 1.5;
}
.vs-range {
  width: 100%;
  height: 4px;
  appearance: none;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    rgba(var(--accent-rgb, 76, 139, 245), 0.75),
    rgba(var(--accent-rgb, 76, 139, 245), 0.18)
  );
  outline: none;
}
.vs-range::-webkit-slider-thumb {
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  border: 1px solid rgba(var(--accent-rgb, 76, 139, 245), 0.6);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
  cursor: pointer;
}
.vs-actions {
  display: flex;
  gap: 10px;
  margin-top: 4px;
}
.vs-preview {
  flex: 1;
  padding: 9px 14px;
  border-radius: 14px;
  border: none;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  background: linear-gradient(
    135deg,
    rgb(var(--accent-rgb, 76, 139, 245)),
    rgba(var(--accent-rgb, 76, 139, 245), 0.72)
  );
  box-shadow: 0 6px 16px rgba(var(--accent-rgb, 76, 139, 245), 0.28);
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}
.vs-preview:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 9px 22px rgba(var(--accent-rgb, 76, 139, 245), 0.36);
}
.vs-preview:disabled {
  opacity: 0.6;
  cursor: default;
}
.vs-reset {
  padding: 9px 14px;
  border-radius: 14px;
  border: 1px solid var(--border-rgb, rgba(255, 255, 255, 0.12));
  background: rgba(255, 255, 255, 0.04);
  color: var(--text, #e8ebf2);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.18s ease;
}
.vs-reset:hover {
  background: rgba(255, 255, 255, 0.09);
}
.vs-error {
  font-size: 11px;
  color: #ff8f8f;
}
</style>
