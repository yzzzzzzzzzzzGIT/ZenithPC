<template>
  <div class="panel-more">
    <div class="more-card">
      <div class="title-xl">{{ t('nav.more') }}</div>

      <!-- 测试区域：实验性功能入口 -->
      <div class="group-head">
        <div class="title-md">{{ tt('more.test') }}</div>
        <div class="line"></div>
      </div>

      <button class="test-entry" type="button" @click="emit('navigate', 'chat')" style="margin-bottom:4px">
        <span class="entry-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4.5 6.2A2.2 2.2 0 0 1 6.7 4h10.6a2.2 2.2 0 0 1 2.2 2.2v7.4a2.2 2.2 0 0 1-2.2 2.2H10l-4.2 3.6v-3.6h-.1a1.2 1.2 0 0 1-1.2-1.2Z" />
          </svg>
        </span>
        <span class="entry-body">
          <span class="entry-title">{{ tt('more.chat') }}</span>
          <span class="entry-desc">{{ tt('more.chatDesc') }}</span>
        </span>
        <span class="entry-arrow">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </span>
      </button>

      <!-- ================= 启动器更新（由工具箱移入） ================= -->
      <div class="group-head">
        <div class="title-md">{{ tt('more.launcherUpdate') }}</div>
        <div class="line"></div>
      </div>

      <div class="update-card">
        <div class="about-row" style="border:none;background:none;padding:0 0 8px">
          <span class="muted">{{ t('update.current') }}</span>
          <span class="about-val">{{ appVersion || '—' }}</span>
        </div>

        <div class="muted label">{{ t('update.feedUrl') }}</div>
        <div class="update-row">
          <input
            v-model="feedUrl"
            class="textbox"
            placeholder="owner/repo 或 https://.../latest.json"
            data-ime="off"
            @change="saveFeed"
          />
          <button class="btn ghost tiny" @click="openUpdateFolder">{{ t('toolbox.openFolder') }}</button>
        </div>
        <div class="muted hint">{{ t('update.feedHint') }}</div>

        <label class="checkbox" style="margin-top:10px">
          <input v-model="autoCheckUpdate" type="checkbox" @change="saveAutoCheck" />
          <span class="box">
            <svg width="13" height="11" viewBox="0 0 14 12" fill="none">
              <path d="M2 6 L6 10 L12 2" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </span>
          {{ t('update.autoCheck') }}
        </label>

        <div class="update-row" style="margin-top:12px">
          <button class="btn accent" :disabled="busy" @click="checkUpdate">
            {{ busy ? t('update.checking') : t('update.check') }}
          </button>
          <button class="btn" :disabled="busy || !updateInfo || !updateInfo.hasUpdate" @click="downloadUpdate">
            {{ t('update.download') }}
          </button>
          <button class="btn" :disabled="busy || !updateFile" @click="installUpdate">{{ t('update.install') }}</button>
        </div>

        <div v-if="updateInfo" class="notice" :class="{ accent: updateInfo.hasUpdate }" style="margin-top:12px">
          <span class="dot"></span>
          <span v-if="!updateInfo.configured">{{ t('update.notConfigured') }}</span>
          <span v-else-if="!updateInfo.success">{{ updateInfo.error }}</span>
          <span v-else-if="updateInfo.hasUpdate">{{ t('update.available', { v: updateInfo.latest }) }}</span>
          <span v-else>{{ t('update.upToDate') }}</span>
        </div>
        <div v-if="updateInfo && updateInfo.notes" class="pre-wrap muted notes">{{ updateInfo.notes }}</div>
        <div v-if="progressText" class="muted hint">{{ progressText }}</div>
      </div>

      <!-- 关于信息 -->
      <div class="group-head">
        <div class="title-md">{{ tt('more.about') }}</div>
        <div class="line"></div>
      </div>

      <div class="about-list">
        <div class="about-row">
          <span class="muted">{{ tt('more.name') }}</span>
          <span class="about-val">ZenithPC</span>
        </div>
        <div class="about-row">
          <span class="muted">{{ tt('more.version') }}</span>
          <span class="about-val">v{{ APP_VERSION }}</span>
        </div>
        <div class="about-row">
          <span class="muted">{{ tt('more.created') }}</span>
          <span class="about-val">2026/9/22</span>
        </div>
        <div class="about-row">
          <span class="muted">{{ tt('more.owner') }}</span>
          <span class="about-val">Echo</span>
        </div>
      </div>

      <!-- 更新日志：全部版本与日期 -->
      <div class="group-head">
        <div class="title-md">{{ tt('more.changelog') }}</div>
        <div class="line"></div>
      </div>

      <div class="log-list">
        <div v-for="(entry, i) in CHANGELOG" :key="entry.version" class="log-entry">
          <div class="log-head">
            <span class="log-ver">v{{ entry.version }}</span>
            <span v-if="i === 0" class="log-latest">{{ tt('more.latest') }}</span>
            <span class="log-date">{{ entry.date }}</span>
          </div>
          <ul class="log-items">
            <li v-for="(line, j) in entryItems(entry)" :key="j">{{ line }}</li>
          </ul>
        </div>
      </div>

      <!-- 致谢名单 -->
      <div class="group-head">
        <div class="title-md">{{ tt('more.thanks') }}</div>
        <div class="line"></div>
      </div>

      <div class="thanks-text">
        <div class="thanks-special">{{ tt('more.thanks.special') }}</div>
        <div class="thanks-streamer">
          <span class="streamer-label">{{ tt('more.thanks.streamer') }}</span>
          <span class="streamer-name">鱼某人bz</span>
        </div>
        <div class="thanks-names">{{ THANKS.join('　') }}</div>
      </div>

      <!-- 下载源合作方 -->
      <div class="thanks-partner">
        <span class="partner-avatar">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 3 L20 7.2 V16.8 L12 21 L4 16.8 V7.2 Z" />
            <path d="M4 7.2 L12 11.4 L20 7.2" />
            <path d="M12 11.4 V21" />
          </svg>
        </span>
        <span class="partner-body">
          <span class="partner-name">BMCLAPI</span>
          <span class="partner-desc">{{ tt('more.partner.desc') }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * MorePanel —— 「更多」页
 *
 * 原先位于左侧栏底部的版本/作者信息，现移入此页，保持侧栏整洁。
 */
import { ref, onMounted, onActivated } from 'vue'
import { t, locale } from '../i18n.js'
import { store, persistSettings } from '../store/index.js'
import { zh, en } from '../locales/more.js'
import { CHANGELOG } from '../data/changelog.js'
import { APP_VERSION } from '../version.js'

// 子页面入口：由 App.vue 的 goPanel 处理跳转
const emit = defineEmits(['navigate'])

/* ================= 启动器更新（从工具箱移入「更多」） ================= */
const api = () => (typeof window !== 'undefined' ? window.electronAPI : null)
const busy = ref(false)
const appVersion = ref(APP_VERSION || '')
const feedUrl = ref(store.settings.updateFeedUrl || '')
const autoCheckUpdate = ref(store.settings.autoCheckUpdate !== false)
const updateInfo = ref(null)
const updateFile = ref('')
const progressText = ref('')

async function refreshVersion() {
  try {
    // package.json 的 version 必须保持合法 semver（1.1.0），实际发布号
    // （1.1.0.2）在 build.buildVersion 里，所以这里优先用 APP_VERSION，
    // 保证界面显示的版本号和发布包一致。
    const fromNative = await api()?.getAppVersion?.()
    appVersion.value = APP_VERSION || fromNative || ''
  } catch {
    /* 忽略 */
  }
}

async function saveFeed() {
  const url = String(feedUrl.value || '').trim()
  store.settings.updateFeedUrl = url
  await persistSettings({ updateFeedUrl: url })
}
async function saveAutoCheck() {
  store.settings.autoCheckUpdate = autoCheckUpdate.value
  await persistSettings({ autoCheckUpdate: autoCheckUpdate.value })
}
async function checkUpdate() {
  busy.value = true
  try {
    updateInfo.value = await api()?.checkUpdate?.()
  } catch (e) {
    updateInfo.value = { success: false, error: e?.message || String(e) }
  } finally {
    busy.value = false
  }
}
async function downloadUpdate() {
  const r = updateInfo.value
  if (!r || !r.hasUpdate) return
  busy.value = true
  progressText.value = t('update.downloading')
  try {
    const res = await api()?.downloadUpdate?.({ url: r.url, sha1: r.sha1, size: r.size, version: r.latest })
    if (res && res.success === false) progressText.value = res.error || ''
    else updateFile.value = res?.file || ''
  } catch (e) {
    progressText.value = e?.message || String(e)
  } finally {
    busy.value = false
  }
}
async function installUpdate() {
  if (!updateFile.value) return
  try {
    const res = await api()?.installUpdate?.(updateFile.value)
    if (res && res.success === false) {
      progressText.value = res.error || t('update.installFailed')
      return
    }
    // 关闭窗口，由替换脚本完成覆盖并自动重启
    setTimeout(() => api()?.closeWindow?.(), 800)
  } catch (e) {
    progressText.value = e?.message || String(e)
  }
}
async function openUpdateFolder() {
  try {
    await api()?.openUpdateFolder?.()
  } catch { /* 忽略 */ }
}
async function refreshUpdateState() {
  await refreshVersion()
  if (store.settings.updateFeedUrl && store.settings.autoCheckUpdate !== false) {
    try {
      const res = await api()?.checkUpdate?.()
      if (res?.success && res.hasUpdate) updateInfo.value = res
    } catch { /* 静默 */ }
  }
}

/** 按当前语言取某一版本的更新条目 */
function entryItems(entry) {
  return locale.value === 'en-US' ? entry.en : entry.zh
}

function tt(key) {
  const dict = locale.value === 'en-US' ? en : zh
  return dict[key] ?? t(key)
}

/** 致谢名单（除「特别感谢」外） */
const THANKS = [
  'AAA.',
  '倒闭の馒头工坊',
  'command_block',
  'ouo.instance',
  '七夜渡暑',
  'survive-live',
  '攸',
  '୧⍢⃝୨',
  '114514'
]

onMounted(refreshUpdateState)
onActivated(refreshUpdateState)
</script>

<style scoped>
.panel-more {
  height: 100%;
  overflow-y: auto;
}
.more-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.group-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}
.group-head .line {
  flex: 1;
  height: 1px;
  background: rgba(var(--border-rgb), 0.7);
}
.about-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 460px;
}
.about-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 14px;
  background: rgba(var(--surface-alt-rgb), 0.5);
}
.about-val {
  font-weight: 600;
}

/* ---------- 更新日志 ---------- */
.log-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 620px;
}
.log-entry {
  padding: 14px 16px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 16px;
  background: rgba(var(--surface-alt-rgb), 0.45);
}
.log-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.log-ver {
  font-size: 13.5px;
  font-weight: 700;
}
.log-latest {
  padding: 1px 7px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--accent);
  border-radius: 9px;
  background: rgba(var(--accent-rgb, 96, 140, 255), 0.14);
  border: 1px solid rgba(var(--accent-rgb, 96, 140, 255), 0.3);
}
.log-date {
  margin-left: auto;
  font-size: 11.5px;
  opacity: 0.5;
}
.log-items {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0;
  padding-left: 16px;
  font-size: 12.5px;
  line-height: 1.6;
}
.log-items li::marker {
  color: rgba(var(--accent-rgb, 96, 140, 255), 0.8);
}

/* ---------- 测试区域入口 ---------- */
.test-entry {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  max-width: 620px;
  padding: 14px 16px;
  text-align: left;
  color: inherit;
  cursor: pointer;
  overflow: hidden;
  border: 1px solid rgba(var(--border-rgb), 0.85);
  border-radius: 18px;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0) 58%),
    rgba(var(--surface-alt-rgb), 0.5);
  transition:
    transform 0.24s cubic-bezier(0.22, 0.8, 0.26, 1),
    border-color 0.24s ease,
    box-shadow 0.28s ease,
    background-color 0.24s ease;
  animation: entry-in 0.42s cubic-bezier(0.22, 0.8, 0.26, 1) both;
}
/* hover 时的斜向扫光 */
.test-entry::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(110deg, transparent 30%, rgba(255, 255, 255, 0.1) 48%, transparent 62%);
  transform: translateX(-120%);
  transition: transform 0.7s ease;
}
.test-entry:hover {
  transform: translateY(-2px);
  border-color: rgba(var(--accent-rgb, 96, 140, 255), 0.55);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.26);
}
.test-entry:hover::after {
  transform: translateX(120%);
}
.test-entry:active {
  transform: translateY(0) scale(0.988);
}
.test-entry:focus-visible {
  outline: 2px solid rgba(var(--accent-rgb, 96, 140, 255), 0.6);
  outline-offset: 2px;
}

.entry-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 16px;
  color: var(--accent);
  background: rgba(var(--accent-rgb, 96, 140, 255), 0.12);
  border: 1px solid rgba(var(--accent-rgb, 96, 140, 255), 0.25);
  transition: transform 0.28s cubic-bezier(0.22, 0.8, 0.26, 1), box-shadow 0.28s ease;
}
.entry-icon svg {
  width: 21px;
  height: 21px;
}
.test-entry:hover .entry-icon {
  transform: translateY(-1px) scale(1.06);
  box-shadow: 0 6px 16px rgba(var(--accent-rgb, 96, 140, 255), 0.32);
}

.entry-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}
.entry-title {
  font-size: 14px;
  font-weight: 600;
}
.entry-desc {
  font-size: 12px;
  color: inherit;
  opacity: 0.62;
}
.entry-arrow {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: var(--accent);
  background: rgba(var(--accent-rgb, 96, 140, 255), 0.1);
  transition: transform 0.24s ease, background-color 0.24s ease;
}
.entry-arrow svg {
  width: 16px;
  height: 16px;
  display: block;
}
.test-entry:hover .entry-arrow {
  transform: translateX(3px);
  background: rgba(var(--accent-rgb, 96, 140, 255), 0.2);
}

@keyframes entry-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .test-entry,
  .test-entry::after,
  .entry-icon,
  .entry-arrow {
    animation: none;
    transition: none;
  }
}

/* ---------- 启动器更新卡片 ---------- */
.update-card {
  display: flex;
  flex-direction: column;
  max-width: 620px;
  padding: 14px 16px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 16px;
  background: rgba(var(--surface-alt-rgb), 0.45);
}
.update-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.update-row .textbox { flex: 1; min-width: 140px; }
.update-card .label { margin: 4px 0 6px; font-size: 12px; }
.update-card .hint { font-size: 11px; opacity: .78; }
.update-card .notes { margin-top: 10px; font-size: 12px; line-height: 1.7; opacity: .85; }

/* ---------- 致谢 ---------- */
.thanks-text {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 620px;
  line-height: 1.9;
}
.thanks-special {
  font-weight: 600;
  color: var(--accent);
}
/* 大主播致谢：暖粉到金色，与蓝色的特别感谢区分开 */
.thanks-streamer {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  padding: 6px 12px;
  font-size: 12.5px;
  border-radius: 14px;
  border: 1px solid rgba(240, 120, 175, 0.32);
  background: linear-gradient(135deg, rgba(240, 120, 175, 0.14), rgba(230, 160, 80, 0.12));
}
.streamer-label {
  color: rgba(235, 110, 165, 0.9);
}
.streamer-name {
  font-weight: 700;
  background: linear-gradient(90deg, #e8498f, #d98a2b);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.thanks-names {
  word-break: break-word;
}

/* ---------- 下载源合作方卡片 ---------- */
.thanks-partner {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 620px;
  padding: 12px 14px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 16px;
  background: rgba(var(--surface-alt-rgb), 0.45);
  transition: transform 0.24s cubic-bezier(0.22, 0.8, 0.26, 1), border-color 0.24s ease, box-shadow 0.24s ease;
}
.thanks-partner:hover {
  transform: translateY(-1px);
  border-color: rgba(62, 198, 160, 0.45);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.16);
}
.partner-avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 16px;
  color: #eafff7;
  background: linear-gradient(145deg, #3ec6a0, #3d8ee8);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.32),
    0 4px 12px rgba(61, 142, 232, 0.28);
}
.partner-avatar svg {
  width: 24px;
  height: 24px;
}
.partner-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.partner-name {
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: 0.2px;
}
.partner-desc {
  font-size: 12px;
  opacity: 0.62;
}
</style>
