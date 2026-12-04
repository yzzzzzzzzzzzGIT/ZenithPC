<template>
  <div ref="rootEl" class="ai-island" :class="{ expanded: open }">
    <transition name="isl-swap" mode="out-in">
    <!-- 收起态：胶囊（闲置后缩成小圆点，悬停恢复） -->
    <div
      v-if="!open"
      class="island-pill"
      :class="{ 'island-dot': dot }"
      @mouseenter="wake"
      @mouseleave="scheduleIdle"
      @click="onPillClick"
    >
      <span class="island-logo" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path
            d="M8.6 7.2 H17 L7 16.8 H15.4"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </span>
      <span class="island-name" :class="{ hidden: dot }">小Z屿</span>
    </div>

    <!-- 展开态：小对话窗 -->
      <div v-else class="island-panel">
        <div class="island-head">
        <span class="island-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path
              d="M8.6 7.2 H17 L7 16.8 H15.4"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </span>
        <span class="island-title">小Z屿</span>
        <span class="island-page">{{ pageName }}</span>
        <button class="island-btn" :title="t('ai.clearChat')" @mousedown.stop @click="clearChat">
          <svg viewBox="0 0 24 24" width="13" height="13">
            <path d="M4,7 L20,7 M9,7 V5 a1,1 0 0 1 1,-1 h4 a1,1 0 0 1 1,1 v2 M6,7 l1,12 a2,2 0 0 0 2,2 h6 a2,2 0 0 0 2,-2 l1,-12"
              fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <button class="island-btn" :title="t('ai.collapse')" @mousedown.stop @click="collapse">—</button>
      </div>

      <div ref="bodyEl" class="island-body">
        <div v-if="!msgs.length" class="island-tip">
          {{ t('ai.islandTip', { page: pageName }) }}<br />{{ t('ai.islandTipDesc') }}
          <div class="island-kbd">{{ t('ai.shortcutHint') }}</div>
        </div>
        <div v-for="(m, i) in msgs" :key="i" class="island-msg" :class="m.role">
          <div class="island-bubble" v-html="m.role === 'assistant' ? renderMdShared(m.text) : esc(m.text)" @click="onBubbleClick"></div>
          <button
            v-if="m.role === 'assistant' && i !== streamingIndex && m.text"
            class="island-copy"
            :class="{ copied: copiedIdx === i }"
            @mousedown.stop
            @click="copyMsg(m, i)"
          >
            <svg v-if="copiedIdx !== i" viewBox="0 0 24 24" width="12" height="12">
              <rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
              <path d="M6,15 L6,6 A2,2 0 0 1 8,4 L15,4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            </svg>
            <svg v-else viewBox="0 0 24 24" width="12" height="12">
              <path d="M4,12 L9,17 L20,6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>{{ copiedIdx === i ? t('ai.copied') : t('ai.copy') }}</span>
          </button>
          <button
            class="island-copy"
            :disabled="thinking"
            @mousedown.stop
            @click="regenerate(i)"
          >
            <svg viewBox="0 0 24 24" width="12" height="12">
              <path d="M20,12 A8,8 0 1 1 17.6,6.4 M18,3 L18,7 L14,7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>{{ t('ai.regenerate') }}</span>
          </button>
        </div>
        <div v-if="thinking" class="island-msg assistant">
          <div class="island-bubble island-typing"><span></span><span></span><span></span></div>
        </div>
      </div>

      <div class="island-input">
        <textarea
          ref="inputEl"
          v-model="input"
          class="island-field"
          rows="1"
          :placeholder="t('ai.islandPlaceholder', { page: pageName })"
          @input="autoGrow"
          @keydown.enter.exact.prevent="send"
        ></textarea>
        <button class="island-send" :disabled="!input.trim() || thinking" @mousedown.stop @click="send">{{ t('ai.send') }}</button>
      </div>
    </div>
    </transition>
  </div>
</template>

<script setup>
/**
 * AiIsland —— 标题栏中的“灵动岛”AI 助手浮窗
 *
 * 收起时为胶囊，展开为小对话窗；固定在标题栏正中。
 * 感知当前所在页面，回答“这是干啥的 / 怎么用”。
 */
import { ref, nextTick, onMounted, onBeforeUnmount, watch } from 'vue'
import { store } from '../store/index.js'
import { t, locale } from '../i18n.js'
import { renderMarkdown as renderMdShared } from '../utils/markdown.js'
import { handleCodeCopyClick } from '../utils/clipboard.js'
import { createSpeaker } from '../utils/aiSpeech.js'

const props = defineProps({
  pageId: { type: String, default: '' },
  pageName: { type: String, default: '' }
})

/** 各页面用途说明（供 AI 参考）——随语言切换 */
function pageInfo(id) {
  locale.value // 依赖语言，切换时重算
  return t('ai.pageInfo.' + id)
}

const open = ref(false)
const input = ref('')
const msgs = ref([])
/** 正在流式输出的消息索引（-1 表示无），用于控制复制按钮显隐 */
const streamingIndex = ref(-1)
/** 刚复制过的消息索引 */
const copiedIdx = ref(-1)
/** 上一次对话所属的“页面签名”（页面 id + 页面文字摘要）；变化则开启新对话 */
const lastSig = ref('')
const thinking = ref(false)
const bodyEl = ref(null)
/** 闲置后收成小圆点 */
const dot = ref(false)
/** 根节点（用于判断鼠标是否停在胶囊上） */
const rootEl = ref(null)
/** 输入框（自增高 textarea） */
const inputEl = ref(null)
/** 流式回答的世代号：清空对话 / 切页时自增，旧请求的增量即被丢弃 */
let streamToken = 0

/* ---------- 闲置 → 收成小圆点 ---------- */
let idleTimer = null
const IDLE_MS = 5000

function clearIdle() {
  if (idleTimer) {
    clearTimeout(idleTimer)
    idleTimer = null
  }
}

function scheduleIdle() {
  clearIdle()
  if (open.value || dot.value) return
  idleTimer = setTimeout(() => {
    idleTimer = null
    shrinkToDot()
  }, IDLE_MS)
}

/** 胶囊收成小圆点 */
function shrinkToDot() {
  if (open.value || dot.value) return
  // 鼠标正停在胶囊上时不收，等下一次离开
  if (rootEl.value?.matches(':hover')) {
    scheduleIdle()
    return
  }
  dot.value = true
}

/** 悬停时恢复成完整胶囊 */
function wake() {
  clearIdle()
  dot.value = false
}

/** 收起：回到标题栏中央的胶囊 */
function collapse() {
  open.value = false
  dot.value = false
  scheduleIdle()
}

/** 展开成面板 */
function openPanel() {
  if (open.value) return
  clearIdle()
  dot.value = false
  open.value = true
  nextTick(() => {
    autoGrow()
    inputEl.value?.focus()
    scrollBottom()
  })
}

function onPillClick() {
  openPanel()
}

/* ---------- 对话 ---------- */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
function renderMd(src) {
  let t = esc(src)
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  t = t.replace(/`([^`\n]+)`/g, '<code class="md-code">$1</code>')
  return t.split('\n').join('<br>')
}

/** 当前页面签名：页面 id + 页面文字摘要（用于判断“是否换页/换子标签”） */
function pageSignature() {
  return String(props.pageId || '') + '|' + capturePageText().slice(0, 160)
}

/** 每个页面各自保留一份对话 */
const sessions = new Map()

// 切换顶层页面：保存旧页面会话，恢复目标页面会话
watch(
  () => props.pageId,
  (id, prev) => {
    if (prev) sessions.set(prev, { msgs: msgs.value, sig: lastSig.value, text: input.value })
    // 切页时中断仍在流式输出的回答，避免写进已隐藏的会话
    streamToken++
    thinking.value = false
    streamingIndex.value = -1
    const s = sessions.get(id)
    msgs.value = s ? s.msgs : []
    lastSig.value = s ? s.sig : ''
    input.value = s ? s.text : ''
    nextTick(() => {
      autoGrow()
      scrollBottom()
    })
  }
)

/** 抓取当前内容区（.content）的可见文字，作为回答依据 */
function capturePageText() {
  try {
    const el = document.querySelector('.content')
    if (!el) return ''
    let text = el.innerText || ''
    // 压缩多余空白
    text = text.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim()
    if (text.length > 1600) text = text.slice(0, 1600) + ' …（已截断）'
    return text
  } catch {
    return ''
  }
}

async function scrollBottom() {
  await nextTick()
  if (bodyEl.value) bodyEl.value.scrollTop = bodyEl.value.scrollHeight
}

/* ---------- 语音朗读（复用全局开关，与 AI 助手面板一致） ---------- */
/** 朗读器：并行合成、串行播放、剥离 Markdown */
const speaker = createSpeaker()

function stopSpeak() {
  speaker.stop()
}

/** 流式请求 AI 回复，replyIndex 为助手消息插入位置 */
async function streamReply(replyIndex) {
  const api = window.electronAPI
  const requestId = 'island-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
  const token = streamToken
  let started = false
  let offChunk = null
  if (api?.onAiChatChunk) {
    offChunk = api.onAiChatChunk((payload) => {
      if (token !== streamToken) return
      if (!payload || payload.requestId !== requestId) return
      const delta = payload.delta
      if (!delta) return
      if (!started) {
        started = true
        msgs.value.push({ role: 'assistant', text: '' })
        streamingIndex.value = replyIndex
        thinking.value = false
      }
      if (!msgs.value[replyIndex]) return
      msgs.value[replyIndex].text += delta
      speaker.feed(delta)
      scrollBottom()
    })
  }

  const info = props.pageId ? pageInfo(props.pageId) : ''
  const pageText = capturePageText()
  const liveCtx =
    t('ai.ctxPage', { page: props.pageName, id: props.pageId }) +
    (info ? t('ai.ctxUsage', { info }) : '') +
    (pageText ? t('ai.ctxContent', { text: pageText }) : '') +
    t('ai.ctxRule') +
    '\n' +
    t('ai.langInstruction') +
    (store.selectedVersionId
      ? '\n当前选中实例：' + store.selectedVersionId + '。下载时会自动匹配该实例的游戏版本与加载器。'
      : '\n用户尚未选中任何实例。')
  const payload = msgs.value
    .slice(0, replyIndex)
    .map((m) => ({ role: m.role, content: m.text }))
    .filter((m) => m.content)
  try {
    const res = await api?.aiChat?.(payload, requestId, liveCtx)
    if (token !== streamToken) return
    if (!started) {
      if (res?.success && res.content) msgs.value.push({ role: 'assistant', text: res.content })
      else msgs.value.push({ role: 'assistant', text: res?.error || t('ai.requestFailed') })
    } else if (res && res.success === false && msgs.value[replyIndex]) {
      msgs.value[replyIndex].text += '\n\n（' + (res.error || t('ai.interrupted')) + '）'
    }
  } catch (e) {
    if (token !== streamToken) return
    if (!started) msgs.value.push({ role: 'assistant', text: String(e?.message || e) })
  } finally {
    if (typeof offChunk === 'function') offChunk()
    if (token !== streamToken) return
    if (started) {
      speaker.end()
    } else if (speaker.isVoiceOn()) {
      const last = msgs.value[msgs.value.length - 1]
      if (last && last.role === 'assistant' && last.text) {
        speaker.feed(last.text)
        speaker.end()
      }
    }
    streamingIndex.value = -1
    thinking.value = false
    scrollBottom()
  }
}

async function send() {
  const text = input.value.trim()
  if (!text || thinking.value) return

  // 同一页面内保留上下文（子标签切换也不清空），只更新页面签名
  lastSig.value = pageSignature()

  msgs.value.push({ role: 'user', text })
  input.value = ''
  nextTick(autoGrow)
  scrollBottom()
  thinking.value = true
  await streamReply(msgs.value.length)
}

/** 输入框随内容自增高（最多 88px，之后内部滚动） */
function autoGrow() {
  const el = inputEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 88) + 'px'
}

/** 清空当前页面的对话 */
function clearChat() {
  streamToken++
  stopSpeak()
  msgs.value = []
  lastSig.value = ''
  copiedIdx.value = -1
  streamingIndex.value = -1
  thinking.value = false
  sessions.delete(props.pageId)
  nextTick(() => {
    autoGrow()
    inputEl.value?.focus()
  })
}

/** 全局快捷键：Alt+Z 唤出/收起，Esc 收起 */
function onKeydown(e) {
  if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'z' || e.key === 'Z')) {
    e.preventDefault()
    if (open.value) collapse()
    else openPanel()
    return
  }
  if (e.key === 'Escape' && open.value) collapse()
}

/** 重新生成第 i 条助手回复 */
async function regenerate(i) {
  if (thinking.value) return
  const m = msgs.value[i]
  if (!m || m.role !== 'assistant') return
  let askIndex = -1
  for (let k = i - 1; k >= 0; k--) {
    if (msgs.value[k].role === 'user') { askIndex = k; break }
  }
  if (askIndex < 0) return
  stopSpeak()
  msgs.value = msgs.value.slice(0, askIndex + 1)
  thinking.value = true
  await streamReply(msgs.value.length)
}

/** 复制一条消息到剪贴板 */
/** 消息气泡点击：处理代码块的「复制」按钮 */
function onBubbleClick(e) {
  handleCodeCopyClick(e)
}

async function copyMsg(m, i) {
  const text = String(m?.text || '')
  if (!text) return
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      throw new Error('no clipboard')
    }
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    } catch {
      /* 忽略 */
    }
  }
  copiedIdx.value = i
  setTimeout(() => {
    if (copiedIdx.value === i) copiedIdx.value = -1
  }, 1500)
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  scheduleIdle()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  clearIdle()
  stopSpeak()
})
</script>

<style scoped>
.ai-island {
  position: fixed;
  top: 2px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 900;
  user-select: none;
  -webkit-app-region: no-drag;
}
/* 胶囊 */
.island-pill {
  position: relative;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 108px;
  height: 40px;
  padding: 0 11px;
  border-radius: 999px;
  overflow: hidden;
  white-space: nowrap;
  background:
    radial-gradient(130% 160% at 16% -30%, rgba(var(--accent-rgb), .32), transparent 62%),
    linear-gradient(180deg, rgba(255, 255, 255, .16), rgba(255, 255, 255, .02)),
    var(--surface-alt);
  border: 1px solid rgba(var(--border-rgb), .9);
  box-shadow:
    0 8px 22px rgba(0, 0, 0, .38),
    0 0 22px -10px rgba(var(--accent-rgb), .7),
    inset 0 1px 0 rgba(255, 255, 255, .22),
    inset 0 -1px 0 rgba(0, 0, 0, .18);
  backdrop-filter: blur(18px) saturate(1.6);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  cursor: pointer;
  transition:
    width .28s cubic-bezier(.22, .61, .36, 1),
    height .28s cubic-bezier(.22, .61, .36, 1),
    padding .28s cubic-bezier(.22, .61, .36, 1),
    gap .28s cubic-bezier(.22, .61, .36, 1),
    border-color .18s ease,
    box-shadow .18s ease,
    transform .18s ease;
}
/* 顶部内高光弧 */
.island-pill::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: radial-gradient(120% 90% at 22% 0%, rgba(255, 255, 255, .22), transparent 58%);
  pointer-events: none;
}
/* 悬停流光 */
.island-pill::after {
  content: '';
  position: absolute;
  top: -40%;
  bottom: -40%;
  left: -70%;
  width: 45%;
  background: linear-gradient(100deg, transparent, rgba(255, 255, 255, .3), transparent);
  transform: skewX(-18deg);
  pointer-events: none;
  transition: left .55s cubic-bezier(.3, .7, .3, 1);
}
.island-pill:hover::after { left: 130%; }
.island-pill:hover {
  transform: translateY(-1px);
  border-color: rgba(var(--accent-rgb), .45);
  box-shadow:
    0 12px 30px rgba(0, 0, 0, .46),
    0 0 26px -6px rgba(var(--accent-rgb), .8),
    inset 0 1px 0 rgba(255, 255, 255, .28);
}
.island-pill:active { transform: translateY(0) scale(.98); }

/* 闲置小圆点：只留 Z
 * 标题栏 44px 高，圆点 34px —— margin-top 3px 让圆心落在 22px 中线上
 * （否则顶到 2px 处，视觉上偏上）。 */
.island-pill.island-dot {
  width: 34px;
  height: 34px;
  padding: 0;
  gap: 0;
  margin-top: 3px;
  border-color: rgba(var(--accent-rgb), .28);
  animation: isl-breathe 3.6s ease-in-out infinite;
  /* 圆点态内容必须严格居中：胶囊里 Z 标 + 文字是横向排列的，
     收成圆点后文字被 max-width:0 压掉，若还按 flex 排会留下残留间隙，
     表现为「小 Z 偏左、偏上」。这里改成绝对居中。 */
  display: flex;
  align-items: center;
  justify-content: center;
}
@keyframes isl-breathe {
  0%, 100% {
    box-shadow:
      0 6px 18px rgba(0, 0, 0, .36),
      0 0 16px -8px rgba(var(--accent-rgb), .65),
      inset 0 1px 0 rgba(255, 255, 255, .2);
  }
  50% {
    box-shadow:
      0 6px 18px rgba(0, 0, 0, .36),
      0 0 26px -3px rgba(var(--accent-rgb), .95),
      inset 0 1px 0 rgba(255, 255, 255, .26);
  }
}
/* 圆点态与胶囊态用同一尺寸的 Z 标，只缩小外框：
 * 字标相对外框的内缩比例不变，不会出现「向左偏」的观感。 */
.island-dot .island-logo {
  width: 26px;
  height: 26px;
  /* 绝对定位 + margin:auto 让字标严格居中，不再受隐藏的「小Z屿」文字影响 */
  position: absolute;
  inset: 0;
  margin: auto;
}
.island-logo {
  position: relative;
  z-index: 1;
  width: 26px; height: 26px; flex: 0 0 auto;
  border-radius: 50%;
  background:
    radial-gradient(80% 80% at 30% 22%, rgba(255, 255, 255, .55), transparent 55%),
    linear-gradient(150deg, rgba(var(--accent-rgb), .95), var(--accent-fill));
  color: #fff;
  display: flex; align-items: center; justify-content: center;
  box-shadow:
    0 2px 10px rgba(var(--accent-rgb), .55),
    inset 0 1px 1px rgba(255, 255, 255, .42),
    inset 0 -2px 5px rgba(0, 0, 0, .22),
    inset 0 0 0 1px rgba(255, 255, 255, .26);
  transition: width .28s cubic-bezier(.22, .61, .36, 1), height .28s cubic-bezier(.22, .61, .36, 1);
}
/* 手绘风 Z 字标：随容器等比缩放 */
.island-logo svg {
  width: 62%;
  height: 62%;
  display: block;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, .25));
}
.island-name {
  position: relative;
  z-index: 1;
  display: inline-block;
  max-width: 64px;
  overflow: hidden;
  white-space: nowrap;
  font-size: 13px; font-weight: 650; color: var(--text);
  letter-spacing: .2px;
  opacity: 1;
  transition: max-width .28s cubic-bezier(.22, .61, .36, 1), opacity .18s ease;
}
.island-name.hidden { max-width: 0; opacity: 0; }

/* 展开/收起切换 */
.isl-swap-enter-active,
.isl-swap-leave-active {
  transition: opacity .16s ease, transform .2s cubic-bezier(.22, .61, .36, 1);
}
.isl-swap-enter-from,
.isl-swap-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(.94);
}

/* 展开面板 */
.island-panel {
  width: 320px;
  max-height: 62vh;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(120% 90% at 50% -20%, rgba(var(--accent-rgb), .16), transparent 62%),
    linear-gradient(180deg, rgba(255, 255, 255, .05), transparent 26%),
    var(--surface);
  border: 1px solid rgba(var(--border-rgb), .9);
  border-radius: 22px;
  box-shadow:
    0 24px 60px rgba(0, 0, 0, .55),
    0 4px 14px rgba(0, 0, 0, .3),
    inset 0 1px 0 rgba(var(--border-rgb), .9);
  overflow: hidden;
  transform-origin: top center;
  backdrop-filter: blur(24px) saturate(1.5);
  -webkit-backdrop-filter: blur(24px) saturate(1.5);
}
.island-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 10px 10px 12px;
  border-bottom: 1px solid rgba(var(--border-rgb), .7);
  background: linear-gradient(180deg, rgba(255, 255, 255, .05), transparent);
}
.island-head .island-logo { width: 22px; height: 22px; }
.island-title { font-size: 13px; font-weight: 700; color: var(--text); letter-spacing: .2px; }
.island-page {
  margin-left: auto;
  max-width: 46%;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid rgba(var(--accent-rgb), .28);
  background: rgba(var(--accent-rgb), .12);
  font-size: 10px; line-height: 1.6;
  color: var(--text-muted);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.island-btn {
  width: 24px; height: 24px; flex: 0 0 24px;
  display: inline-flex; align-items: center; justify-content: center;
  border: none; border-radius: 12px;
  background: transparent; color: var(--text-muted);
  cursor: pointer; font-size: 14px; line-height: 1;
  transition: background .15s ease, color .15s ease, transform .15s ease;
}
.island-btn:hover { background: rgba(var(--accent-rgb), .16); color: var(--text); }
.island-btn:active { transform: scale(.92); }

.island-body {
  flex: 1; min-height: 120px; max-height: 320px;
  overflow-y: auto;
  padding: 12px 12px 10px;
  display: flex; flex-direction: column; gap: 10px;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--border-rgb), .9) transparent;
}
.island-body::-webkit-scrollbar { width: 6px; }
.island-body::-webkit-scrollbar-track { background: transparent; }
.island-body::-webkit-scrollbar-thumb { background: rgba(var(--border-rgb), .9); border-radius: 6px; }
.island-tip { font-size: 12px; color: var(--text-muted); line-height: 1.7; }
.island-kbd {
  display: inline-block;
  margin-top: 10px;
  padding: 2px 8px;
  border: 1px solid rgba(var(--border-rgb), .9);
  border-radius: 11px;
  background: rgba(255, 255, 255, .04);
  font-size: 11px;
  color: var(--text-muted);
  opacity: .85;
}
.island-msg { display: flex; }
.island-msg.user { justify-content: flex-end; }
.island-bubble {
  max-width: 84%; min-width: 0; padding: 8px 11px;
  border-radius: 16px; font-size: 13px; line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.island-msg.user .island-bubble {
  background:
    linear-gradient(160deg, rgba(255, 255, 255, .18), transparent 55%),
    var(--accent-fill);
  color: #fff;
  border-radius: 18px 18px 7px 18px;
  box-shadow: 0 4px 14px -4px rgba(var(--accent-rgb), .6);
}
.island-msg.assistant .island-bubble {
  background: rgba(var(--surface-rgb), .72);
  color: var(--text);
  border: 1px solid rgba(var(--border-rgb), .8);
  border-radius: 18px 18px 18px 7px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, .16);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}
.island-msg.assistant { flex-direction: column; align-items: flex-start; gap: 3px; }
/* 复制按钮 */
.island-copy {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 2px;
  padding: 2px 7px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: transparent;
  color: var(--text-muted);
  font-size: 10px;
  cursor: pointer;
  opacity: 0.7;
  transition: opacity 0.15s ease, color 0.15s ease, background 0.15s ease, border-color 0.15s ease;
}
.island-copy:hover { opacity: 1; color: var(--accent); border-color: var(--accent-line); background: var(--accent-soft); }
.island-copy.copied { opacity: 1; color: #57b36b; border-color: rgba(87, 179, 107, .6); }
.island-bubble :deep(strong) { font-weight: 700; }
.island-bubble :deep(em) { font-style: italic; }
.island-bubble :deep(del) { opacity: .6; }
.island-bubble :deep(.md-h) { margin: 8px 0 4px; font-weight: 700; line-height: 1.35; }
.island-bubble :deep(.md-h1) { font-size: 16px; }
.island-bubble :deep(.md-h2) { font-size: 15px; }
.island-bubble :deep(.md-h3) { font-size: 14px; }
.island-bubble :deep(.md-h4), .island-bubble :deep(.md-h5), .island-bubble :deep(.md-h6) { font-size: 13px; }
.island-bubble :deep(.md-p) { margin: 2px 0; }
/* KaTeX 公式适配 */
.island-bubble :deep(.katex-display) {
  overflow-x: auto;
  overflow-y: hidden;
  padding: 2px 0;
  margin: 4px 0;
}
.island-bubble :deep(.katex) { font-size: 1em; }
.island-bubble :deep(.md-gap) { height: 6px; }
.island-bubble :deep(.md-ul) { margin: 4px 0; padding-left: 18px; }
.island-bubble :deep(.md-ol) { margin: 4px 0; padding-left: 20px; }
.island-bubble :deep(.md-quote) {
  margin: 6px 0; padding: 4px 9px;
  border-left: 3px solid var(--accent-line);
  color: var(--text-muted); background: rgba(var(--border-rgb), .3);
  border-radius: 0 9px 9px 0;
}
.island-bubble :deep(.md-hr) { border: none; border-top: 1px solid var(--border); margin: 8px 0; }
.island-bubble :deep(.md-a) { color: var(--accent); text-decoration: underline; word-break: break-all; }
.island-bubble :deep(.md-img) { max-width: 100%; height: auto; border-radius: 12px; margin: 4px 0; display: block; }
.island-bubble :deep(.md-table) {
  border-collapse: collapse; margin: 6px 0; font-size: 12px;
  display: block; overflow-x: auto; max-width: 100%;
}
.island-bubble :deep(.md-table th),
.island-bubble :deep(.md-table td) {
  border: 1px solid var(--border); padding: 4px 8px; white-space: nowrap;
}
.island-bubble :deep(.md-table th) { background: rgba(var(--border-rgb), .4); font-weight: 600; }
.island-bubble :deep(.md-code) {
  font-family: Consolas, monospace; font-size: 12px;
  background: rgba(var(--border-rgb), .5); padding: 1px 4px; border-radius: 7px;
}
.island-bubble :deep(.md-code-wrap) { position: relative; margin: 6px 0; }
.island-bubble :deep(.md-pre) {
  margin: 0; padding: 8px 10px; border-radius: 12px;
  background: rgba(var(--bg-rgb), 0.7); overflow-x: auto;
}
.island-bubble :deep(.md-code-copy) {
  position: absolute; top: 4px; right: 4px; z-index: 2;
  padding: 2px 7px; font-size: 10px; border-radius: 8px;
  border: 1px solid rgba(var(--border-rgb), 0.9);
  background: rgba(var(--surface-rgb), 0.9);
  color: var(--text-muted); cursor: pointer;
  transition: color .15s;
}
.island-bubble :deep(.md-code-copy:hover) { color: var(--text); }
.island-bubble :deep(.md-code-copy.copied) { color: var(--accent); }
.island-bubble :deep(.md-pre code) {
  font-family: Consolas, "Courier New", monospace; font-size: 12px;
  white-space: pre;
}
/* 代码高亮：背景透明，跟随气泡主题 */
.island-bubble :deep(.md-pre code.hljs) { background: transparent; padding: 0; }
.island-typing { display: flex; gap: 4px; }
.island-typing span {
  width: 5px; height: 5px; border-radius: 50%; background: var(--text-muted);
  animation: isl-blink 1.2s infinite ease-in-out;
}
.island-typing span:nth-child(2) { animation-delay: .2s; }
.island-typing span:nth-child(3) { animation-delay: .4s; }
@keyframes isl-blink { 0%,80%,100% { opacity: .25; } 40% { opacity: 1; } }

.island-input {
  display: flex; gap: 7px;
  align-items: flex-end;
  padding: 9px 10px;
  border-top: 1px solid rgba(var(--border-rgb), .7);
  background: linear-gradient(180deg, transparent, rgba(0, 0, 0, .14));
}
.island-field {
  flex: 1; min-width: 0;
  border: 1px solid rgba(var(--border-rgb), .9);
  border-radius: 14px;
  background: rgba(var(--bg-rgb), .35); color: var(--text);
  font-family: inherit;
  font-size: 13px; line-height: 1.55;
  padding: 7px 10px; outline: none;
  resize: none;
  min-height: 34px;
  max-height: 88px;
  overflow-y: auto;
  transition: border-color .15s ease, box-shadow .15s ease, background .15s ease;
}
.island-field::placeholder { color: var(--text-muted); opacity: .8; }
.island-field:focus {
  border-color: rgba(var(--accent-rgb), .6);
  background: rgba(var(--bg-rgb), .5);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), .16);
}
.island-send {
  flex: 0 0 auto; padding: 8px 15px;
  border: none; border-radius: 14px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, .22), transparent 60%),
    var(--accent-fill);
  color: #fff;
  font-size: 13px; font-weight: 700; letter-spacing: .2px;
  cursor: pointer;
  box-shadow: 0 6px 16px -6px rgba(var(--accent-rgb), .8), inset 0 1px 0 rgba(255, 255, 255, .25);
  transition: transform .15s ease, box-shadow .15s ease, opacity .15s ease;
}
.island-send:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 10px 22px -6px rgba(var(--accent-rgb), .9), inset 0 1px 0 rgba(255, 255, 255, .3);
}
.island-send:active:not(:disabled) { transform: translateY(0) scale(.97); }
.island-send:disabled { opacity: .4; cursor: not-allowed; box-shadow: none; }
</style>
