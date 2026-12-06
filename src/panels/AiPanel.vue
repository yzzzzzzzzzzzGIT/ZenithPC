<template>
  <div class="panel-ai">
    <!-- 声音按钮的右键菜单（挂到 body，避免被父级毛玻璃/变换影响定位） -->
    <Teleport to="body">
      <div
        v-if="voiceMenu"
        class="voice-menu-mask"
        @click="voiceMenu = null"
        @contextmenu.prevent="voiceMenu = null"
      ></div>
      <div v-if="voiceMenu" class="voice-menu" :style="{ left: voiceMenu.x + 'px', top: voiceMenu.y + 'px' }">
        <button class="voice-menu-item" @click="openVoiceSettings">
          <svg viewBox="0 0 24 24" width="14" height="14">
            <path d="M5,10 L9,10 L13,6 L13,18 L9,14 L5,14 Z" fill="currentColor" />
            <path d="M16,9.2 A4,4 0 0 1 16,14.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
          <span>{{ t('ai.voiceSettings') }}</span>
        </button>
      </div>
    </Teleport>

    <!-- 声音设置页 -->
    <VoiceSettings v-if="voiceSettingsOpen" @close="voiceSettingsOpen = false" />

    <div class="ai-card" v-show="!voiceSettingsOpen">
      <div class="ai-head">
        <div class="ai-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path
              d="M8.6 7.2 H17 L7 16.8 H15.4"
              stroke="currentColor"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </div>
        <div class="ai-titles">
          <div class="title-xl">{{ t('ai.title') }}<span class="ai-badge">{{ t('ai.badge') }}</span></div>
          <div class="muted ai-sub">{{ t('ai.subtitle') }}</div>
        </div>

        <!-- 清空对话 -->
        <button
          v-if="messages.length"
          class="ai-clear-btn"
          :title="t('ai.clearChat')"
          @click="clearChat"
        >
          <svg viewBox="0 0 24 24" width="17" height="17">
            <path d="M5,7 L19,7 M10,7 L10,5 A1,1 0 0 1 11,4 L13,4 A1,1 0 0 1 14,5 L14,7 M7,7 L7.8,19 A1.5,1.5 0 0 0 9.3,20.4 L14.7,20.4 A1.5,1.5 0 0 0 16.2,19 L17,7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>

        <!-- 语音朗读开关：开启后朗读 AI 生成的文字 -->
        <button
          class="ai-voice-toggle"
          :class="{ on: voiceEnabled }"
          :title="voiceEnabled ? t('ai.voiceOff') : t('ai.voiceOn')"
          @click="toggleVoice"
          @contextmenu.prevent.stop="openVoiceMenu"
        >
          <svg viewBox="0 0 24 24" width="19" height="19">
            <!-- 喇叭主体 -->
            <path
              d="M3.5,9.2 A0.9,0.9 0 0 1 4.4,8.3 L7,8.3 L10.6,4.9 A0.8,0.8 0 0 1 12,5.5 L12,18.5 A0.8,0.8 0 0 1 10.6,19.1 L7,15.7 L4.4,15.7 A0.9,0.9 0 0 1 3.5,14.8 Z"
              fill="currentColor"
            />
            <!-- 声波 1 -->
            <path
              class="voice-wave wave-1"
              d="M14.6,9.2 A4,4 0 0 1 14.6,14.8"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
            <!-- 声波 2 -->
            <path
              class="voice-wave wave-2"
              d="M17,6.8 A7.4,7.4 0 0 1 17,17.2"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
            <!-- 静音斜线（关闭时显示） -->
            <path
              class="voice-slash"
              d="M15.5,9.5 L20.5,14.5 M20.5,9.5 L15.5,14.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
            />
          </svg>
        </button>

        <!-- 已引导：右上角引导图标 -->
        <button
          v-if="hasGuided"
          class="ai-guide-fab"
          :title="t('ai.startGuide')"
          @click="startGuide"
        >
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path
              d="M12,2 L14.2,9.8 L22,12 L14.2,14.2 L12,22 L9.8,14.2 L2,12 L9.8,9.8 Z"
              fill="currentColor"
            />
          </svg>
        </button>
      </div>

      <!-- ==================== 对话界面 ==================== -->
      <div v-if="chatReady && !guideOpen" class="ai-chat">
        <div ref="msgArea" class="ai-messages">
          <div v-if="!messages.length" class="ai-chat-empty">
            <div class="ai-empty-orb" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M8.6 7.2 H17 L7 16.8 H15.4"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </div>
            <div class="ai-chat-empty-title">{{ t('ai.chatEmptyTitle') }}</div>
            <div class="muted ai-chat-empty-desc">{{ t('ai.chatEmptyDesc') }}</div>
          </div>
          <div
            v-for="(m, i) in messages"
            :key="i"
            class="ai-msg"
            :class="m.role"
          >
            <div
              v-if="m.image"
              class="ai-msg-image"
            >
              <img :src="m.image" alt="AI 生成图片" @click="openImage(m.image)" />
            </div>
            <div
              v-else
              class="ai-msg-bubble"
              v-html="m.role === 'assistant' ? renderMdShared(m.text) : escapeHtml(m.text)"
              @click="onBubbleClick"
            ></div>
            <div v-if="m.role === 'assistant' && i !== streamingIndex && (m.text || m.image)" class="ai-msg-actions">
              <button
                class="ai-copy-btn"
                :class="{ copied: copiedIdx === i }"
                @click="copyMsg(m, i)"
              >
              <svg v-if="copiedIdx !== i" viewBox="0 0 24 24" width="13" height="13">
                <rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.7" />
                <path d="M6,15 L6,6 A2,2 0 0 1 8,4 L15,4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
              </svg>
                <svg v-else viewBox="0 0 24 24" width="13" height="13">
                  <path d="M4,12 L9,17 L20,6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <span>{{ copiedIdx === i ? t('ai.copied') : t('ai.copy') }}</span>
              </button>
              <button
                class="ai-copy-btn"
                :disabled="thinking"
                @click="regenerate(i)"
              >
                <svg viewBox="0 0 24 24" width="13" height="13">
                  <path d="M20,12 A8,8 0 1 1 17.6,6.4 M18,3 L18,7 L14,7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <span>{{ t('ai.regenerate') }}</span>
              </button>
            </div>
          </div>
          <div v-if="thinking" class="ai-msg assistant">
            <div class="ai-msg-bubble ai-typing">
              <span></span><span></span><span></span>
            </div>
          </div>
        </div>

        <div class="ai-input-bar">
          <button
            class="ai-image-mode-btn"
            :class="{ active: imageMode }"
            :title="t('ai.imageMode')"
            @click="imageMode = !imageMode"
          >
            <svg viewBox="0 0 24 24" width="18" height="18">
              <rect x="3" y="4" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8" />
              <circle cx="8.5" cy="9.5" r="1.6" fill="currentColor" />
              <path d="M4,17 L9,12 L13,16 L16,13 L20,17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <textarea
            v-model="inputText"
            class="ai-input"
            :placeholder="imageMode ? t('ai.imagePlaceholder') : t('ai.inputPlaceholder')"
            rows="1"
            @keydown.enter.exact.prevent="send"
          ></textarea>
          <button class="ai-send-btn" :disabled="!inputText.trim() || busy" @click="send">
            {{ imageMode ? t('ai.generate') : t('ai.send') }}
          </button>
        </div>
      </div>
    </div>

    <!-- 首次进入：居中大按钮 -->
    <transition name="ai-guide-fade">
      <div v-if="!hasGuided && !guideOpen" class="ai-guide-center">
        <button class="ai-start-btn-big" @click="startGuide">
          <span class="ai-start-shine" aria-hidden="true"></span>
          <svg class="ai-start-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              d="M12,2 L14.2,9.8 L22,12 L14.2,14.2 L12,22 L9.8,14.2 L2,12 L9.8,9.8 Z"
              fill="currentColor"
            />
          </svg>
          <span class="ai-start-label">{{ t('ai.startGuide') }}</span>
        </button>
      </div>
    </transition>

    <!-- 引导动画浮层：从页面中间逐行上浮 -->
    <transition name="ai-guide-fade">
      <div v-if="guideOpen" class="ai-guide" @click="skipGuide">
        <transition-group name="ai-line" tag="div" class="ai-guide-lines">
          <div
            v-for="(line, i) in visibleLines"
            :key="i"
            class="ai-guide-line"
          >
            {{ line }}
          </div>
        </transition-group>
        <div class="ai-guide-skip">{{ t('ai.skip') }}</div>
      </div>
    </transition>
  </div>
</template>

<script setup>
/**
 * AiPanel —— AI 助手面板（小Z屿）
 *
 * 首次进入：屏幕中央「开始引导」；播放逐行上浮动画；
 * 引导结束（等 1 秒）后进入对话界面：上方消息区、下方输入框。
 * 已引导过的用户直接进入对话界面。
 */
import { ref, computed, nextTick, watch, onMounted, onBeforeUnmount } from 'vue'
import { t, locale } from '../i18n.js'
import { renderMarkdown as renderMdShared } from '../utils/markdown.js'
import { handleCodeCopyClick } from '../utils/clipboard.js'
import { createSpeaker, stripMarkdown, applyVoiceSettings } from '../utils/aiSpeech.js'
import VoiceSettings from '../components/VoiceSettings.vue'
import { store, persistSettings } from '../store/index.js'

/** 当前语言下 AI 应使用的回答语言指令 */
function langInstruction() {
  return t('ai.langInstruction')
}

const VOICE_KEY = 'zenithpc.aiVoice'
const CHAT_KEY = 'zenithpc.aiChat'

/** 读取已保存的对话记录 */
function loadChat() {
  try {
    const raw = localStorage.getItem(CHAT_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

/** 引导文案（逐行上浮）——随界面语言切换 */
const guideLines = computed(() => {
  locale.value // 依赖语言，切换时重算
  return [t('ai.guideLine1'), t('ai.guideLine2'), t('ai.guideLine3'), t('ai.guideLine4')]
})

// 以主进程持久化的 aiGuided 为唯一权威来源（避免 localStorage 残留导致跳过引导）
const hasGuided = ref(store.settings.aiGuided === true)
const guideOpen = ref(false)
const guideStep = ref(0)
// 语音朗读开关（持久化）
const voiceEnabled = ref(localStorage.getItem(VOICE_KEY) === '1')
/** 声音按钮右键菜单坐标（null = 关闭） */
const voiceMenu = ref(null)
/** 声音设置页是否打开 */
const voiceSettingsOpen = ref(false)

function openVoiceMenu(e) {
  const x = Math.min(e.clientX, window.innerWidth - 190)
  const y = Math.min(e.clientY, window.innerHeight - 60)
  voiceMenu.value = { x: Math.max(8, x), y: Math.max(8, y) }
}

function openVoiceSettings() {
  voiceMenu.value = null
  stopSpeak()
  voiceSettingsOpen.value = true
}

/* ---------- 对话状态 ---------- */
/** 消息列表 [{ role:'user'|'assistant', text, image? }] —— 持久化到 localStorage */
const messages = ref(loadChat())

// 已引导过的用户直接进入对话；首次用户等引导结束后进入
const chatReady = ref(hasGuided.value)

// 如果 settings 晚于面板挂载加载完成（异步 loadSettings），同步更新引导状态
watch(
  () => store.settings.aiGuided,
  (val) => {
    if (val === true && !guideOpen.value) {
      hasGuided.value = true
      chatReady.value = true
    }
  }
)

const inputText = ref('')
const thinking = ref(false)
/**
 * 真正「正在请求 / 正在流式输出」的互斥标记。
 * thinking 只表示「还没收到第一个字符」，收到首块后就会变 false，
 * 拿它做并发保护等于流式期间放行——于是能再发一条，两条回复互相穿插。
 * 互斥统一用 busy。
 */
const busy = ref(false)
/** 生图模式：发送时调用图像生成接口 */
const imageMode = ref(false)
const msgArea = ref(null)
/** 正在流式输出的消息索引（-1 表示无）；用于决定何时显示复制按钮 */
const streamingIndex = ref(-1)
/** 刚复制过的消息索引（用于显示“已复制”） */
const copiedIdx = ref(-1)

/** 当前已显示的行（v-for 不能与 v-if 同用，故用 computed 过滤） */
const visibleLines = computed(() => guideLines.value.slice(0, guideStep.value))
let timers = []

function clearTimers() {
  timers.forEach((id) => clearTimeout(id))
  timers = []
}

// 对话记录持久化：变化时写入 localStorage（关掉再打开不丢失）
watch(
  messages,
  (val) => {
    try {
      localStorage.setItem(CHAT_KEY, JSON.stringify(val))
    } catch {
      /* 忽略 */
    }
  },
  { deep: true }
)

/** 清空全部对话 */
function clearChat() {
  stopSpeak()
  messages.value = []
  // 正在流式输出时清空，后续回调不能再往越界索引写
  streamingIndex.value = -1
  try {
    localStorage.removeItem(CHAT_KEY)
  } catch {
    /* 忽略 */
  }
}

/** HTML 转义（用户消息与代码块内容） */
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 轻量 Markdown → HTML。
 * 支持：**加粗**、*斜体*、`行内代码`、```代码块```、- 列表、换行。
 * 先整体转义，再解析，避免 XSS。
 */
function renderMarkdown(src) {
  let text = escapeHtml(src)

  // 代码块（先抽出占位，避免块内被其它规则处理）
  const codeBlocks = []
  text = text.replace(/```([\s\S]*?)```/g, (_m, code) => {
    const i = codeBlocks.length
    codeBlocks.push('<pre class="md-pre"><code>' + code.replace(/^\n/, '') + '</code></pre>')
    return '\u0000CB' + i + '\u0000'
  })

  // 行内代码
  const inlineCodes = []
  text = text.replace(/`([^`\n]+)`/g, (_m, code) => {
    const i = inlineCodes.length
    inlineCodes.push('<code class="md-code">' + code + '</code>')
    return '\u0000IC' + i + '\u0000'
  })

  // 加粗 / 斜体
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')

  // 逐行处理：列表 / 换行
  const lines = text.split('\n')
  let html = ''
  let inList = false
  for (const line of lines) {
    const li = line.match(/^\s*[-*]\s+(.*)$/)
    if (li) {
      if (!inList) { html += '<ul class="md-ul">'; inList = true }
      html += '<li>' + li[1] + '</li>'
    } else {
      if (inList) { html += '</ul>'; inList = false }
      html += (html && !html.endsWith('</ul>') ? '<br>' : '') + line
    }
  }
  if (inList) html += '</ul>'

  // 还原占位
  html = html.replace(/\u0000CB(\d+)\u0000/g, (_m, i) => codeBlocks[Number(i)])
  html = html.replace(/\u0000IC(\d+)\u0000/g, (_m, i) => inlineCodes[Number(i)])
  return html
}

/** 滚动消息区到底部 */
async function scrollToBottom() {
  await nextTick()
  const el = msgArea.value
  if (el) el.scrollTop = el.scrollHeight
}

/**
 * 发送消息。当前仅本地回显一条占位回复，接入 API 后替换。
 */
/**
 * 流式请求 AI 回复，replyIndex 是应插入助手消息的位置（其之前的消息作为上下文）。
 */
async function streamReply(replyIndex) {
  const api = window.electronAPI
  const requestId = 'panel-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
  let started = false
  let offChunk = null
  if (api?.onAiChatChunk) {
    offChunk = api.onAiChatChunk((payload) => {
      if (!payload || payload.requestId !== requestId) return
      const delta = payload.delta
      if (!delta) return
      if (!started) {
        started = true
        messages.value.push({ role: 'assistant', text: '' })
        streamingIndex.value = replyIndex
        thinking.value = false
      }
      // 清空会话等操作可能已经把这条消息删掉了，越界访问会直接抛错
      const target = messages.value[replyIndex]
      if (!target) return
      target.text += delta
      speaker.feed(delta)
      scrollToBottom()
    })
  }

  try {
    const payload = messages.value
      .slice(0, replyIndex)
      .map((m) => ({ role: m.role, content: m.text }))
      .filter((m) => m.content)
    const ctxWithInstance =
      langInstruction() +
      (store.selectedVersionId
        ? '\n当前选中实例：' + store.selectedVersionId + '。下载时会自动匹配该实例的游戏版本与加载器。'
        : '\n用户尚未选中任何实例。')
    const res = await api?.aiChat?.(payload, requestId, ctxWithInstance)
    if (!started) {
      if (res?.success && res.content) {
        messages.value.push({ role: 'assistant', text: res.content })
      } else {
        messages.value.push({ role: 'assistant', text: res?.error || t('ai.requestFailed') })
      }
    } else if (res && res.success === false) {
      const target = messages.value[replyIndex]
      if (target) target.text += '\n\n（' + (res.error || t('ai.interrupted')) + '）'
    }
  } catch (e) {
    if (!started) messages.value.push({ role: 'assistant', text: String(e?.message || e) })
  } finally {
    if (typeof offChunk === 'function') offChunk()
    if (started) {
      speaker.end()
    } else if (voiceEnabled.value) {
      const last = messages.value[messages.value.length - 1]
      if (last && last.role === 'assistant' && last.text) {
        speaker.feed(last.text)
        speaker.end()
      }
    }
    streamingIndex.value = -1
    thinking.value = false
    scrollToBottom()
  }
}

async function send() {
  const text = inputText.value.trim()
  if (!text || busy.value) return
  if (imageMode.value) return await generateImage(text)

  messages.value.push({ role: 'user', text })
  inputText.value = ''
  scrollToBottom()
  busy.value = true
  thinking.value = true
  try {
    await streamReply(messages.value.length)
  } finally {
    busy.value = false
  }
}

/** 重新生成第 i 条助手回复（删除该条及之后，重发之前的上下文） */
async function regenerate(i) {
  if (busy.value) return
  const m = messages.value[i]
  if (!m || m.role !== 'assistant') return
  // 找到该回复对应的用户提问（往前找最近的 user）
  let askIndex = -1
  for (let k = i - 1; k >= 0; k--) {
    if (messages.value[k].role === 'user') { askIndex = k; break }
  }
  if (askIndex < 0) return
  stopSpeak()
  // 删除从该提问之后的所有消息，再重发
  messages.value = messages.value.slice(0, askIndex + 1)
  busy.value = true
  thinking.value = true
  try {
    await streamReply(messages.value.length)
  } finally {
    busy.value = false
  }
}

/** 生成图片：调用生图接口，把结果作为图片消息插入 */
async function generateImage(prompt) {
  if (busy.value) return
  const api = window.electronAPI
  messages.value.push({ role: 'user', text: prompt })
  inputText.value = ''
  scrollToBottom()
  busy.value = true
  thinking.value = true
  try {
    const res = await api?.aiGenerateImage?.({ prompt })
    if (res?.success && res.url) {
      messages.value.push({ role: 'assistant', text: '', image: res.url })
    } else {
      messages.value.push({ role: 'assistant', text: res?.error || '图片生成失败' })
    }
  } catch (e) {
    messages.value.push({ role: 'assistant', text: String(e?.message || e) })
  } finally {
    busy.value = false
    thinking.value = false
    scrollToBottom()
  }
}

/** 点击图片：用系统浏览器/查看器打开 */
function openImage(url) {
  try {
    window.electronAPI?.openExternal?.(url)
  } catch {
    /* 忽略 */
  }
}

/** 消息气泡点击：处理代码块的「复制」按钮 */
function onBubbleClick(e) {
  handleCodeCopyClick(e)
}

/** 复制一条消息到剪贴板 */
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
    // 回退方案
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

/* ---------- 语音朗读 ---------- */
/** 对话/引导共用的朗读器（并行合成、串行播放、剥离 Markdown） */
const speaker = createSpeaker()
/** 引导动画需要「等这句读完再下一句」，故单独保留一个可 await 的 speak */
let guideAudio = null
let guideSeq = 0

function toggleVoice() {
  voiceEnabled.value = !voiceEnabled.value
  try {
    localStorage.setItem(VOICE_KEY, voiceEnabled.value ? '1' : '0')
  } catch {
    /* 忽略 */
  }
  if (!voiceEnabled.value) {
    stopSpeak()
  } else {
    // 预热自然女声（晓晓），首次朗读几乎即时
    try { window.electronAPI?.warmupTts?.() } catch { /* 忽略 */ }
  }
}

function stopSpeak() {
  speaker.stop()
  guideSeq++
  if (guideAudio) {
    try { guideAudio.pause() } catch { /* 忽略 */ }
    guideAudio = null
  }
}

/**
 * 朗读一句话并等待读完（供引导动画按顺序推进）。
 * 会剥离 Markdown。
 */
async function speak(text) {
  if (!voiceEnabled.value || !text) return
  const api = window.electronAPI
  if (!api?.ttsSpeak) return
  const mySeq = guideSeq
  try {
    const clean = stripMarkdown(text)
    if (!clean) return
    const res = await api.ttsSpeak({ text: clean })
    if (mySeq !== guideSeq || !voiceEnabled.value) return
    if (!res?.success) return
    // edge 模式：主进程已用隐藏 Edge 直接播放完毕，无需本地音频
    if (res.mode === 'edge') return
    if (!res.dataUrl) return
    if (guideAudio) {
      try { guideAudio.pause() } catch { /* 忽略 */ }
    }
    const el = new Audio(res.dataUrl)
    applyVoiceSettings(el)
    guideAudio = el
    await el.play().catch(() => {})
    await new Promise((resolve) => {
      el.onended = () => resolve()
      el.onerror = () => resolve()
    })
    if (guideAudio === el) guideAudio = null
  } catch {
    /* 忽略 */
  }
}

/** 可中断的延时（跳过时 guideSeq 变化，调用方检查后 return） */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 标记引导已完成（缩为右上角图标） */
async function markGuided() {
  hasGuided.value = true
  try {
    // 必须 await 确保在进入聊天界面或切走前，数据已经写入主进程
    await persistSettings({ aiGuided: true })
  } catch {
    /* 忽略 */
  }
}

/**
 * 预合成全部台词（缓存后播放几乎无延迟）。
 * 注意：edge 模式下主进程会直接朗读，无法预合成（否则会在引导开始前
 * 就把所有台词读出来），因此这里不再预合成。
 */
function prewarmVoice() {
  /* edge 模式：不预合成，直接逐句朗读 */
}

/**
 * 开始引导：逐行依次上浮。
 * 开启语音——每句「浮入 → 朗读」，等这句读完再浮入并朗读下一句；
 * 关闭语音——固定 2 秒间隔。
 * 结束后等 1 秒进入对话界面。
 */
async function startGuide() {
  clearTimers()
  const mySeq = ++guideSeq // 作废上一轮残留
  chatReady.value = false
  prewarmVoice()
  guideOpen.value = true
  guideStep.value = 0

  for (let i = 0; i < guideLines.value.length; i++) {
    if (mySeq !== guideSeq) return
    if (i === 0) await delay(350) // 首行等浮层淡入
    if (mySeq !== guideSeq) return
    guideStep.value = i + 1

    // 语音并行播放，不阻塞；文字间隔固定 2 秒
    if (voiceEnabled.value) {
      speak(guideLines.value[i])
    }
    await delay(2000)
    if (mySeq !== guideSeq) return
  }

  if (mySeq !== guideSeq) return
  await delay(2600)
  if (mySeq !== guideSeq) return
  guideOpen.value = false
  guideStep.value = 0
  await markGuided()
  // 引导完毕，等 1 秒进入对话界面
  await delay(1000)
  if (mySeq !== guideSeq) return
  chatReady.value = true
}

/** 点击跳过 / 关闭：跳过引导后同样进入对话界面 */
async function skipGuide() {
  clearTimers()
  guideOpen.value = false
  guideStep.value = 0
  stopSpeak()
  await markGuided()
  chatReady.value = true
}

onMounted(() => {
  // 此前已开启朗读：提前预热自然语音，避免首次朗读等待
  if (voiceEnabled.value) {
    try { window.electronAPI?.warmupTts?.() } catch { /* 忽略 */ }
  }
})

onBeforeUnmount(() => {
  clearTimers()
  stopSpeak()
})
</script>

<style scoped>
.panel-ai {
  position: relative;
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.voice-menu-mask {
  position: fixed;
  inset: 0;
  z-index: 45;
}
.voice-menu {
  position: fixed;
  z-index: 46;
  min-width: 168px;
  padding: 6px;
  border-radius: 15px;
  border: 1px solid rgba(var(--border-rgb, 58, 59, 71), 0.75);
  background: rgba(var(--surface-rgb, 37, 38, 46), 0.97);
  backdrop-filter: blur(18px) saturate(1.4);
  -webkit-backdrop-filter: blur(18px) saturate(1.4);
  box-shadow: var(--card-shadow, 0 0 24px rgba(0, 0, 0, 0.32));
  animation: voice-menu-in 0.14s ease-out;
}
@keyframes voice-menu-in {
  from { opacity: 0; transform: translateY(-4px) scale(0.98); }
  to { opacity: 1; transform: none; }
}
.voice-menu-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: var(--text, #e8ebf2);
  font-size: 12px;
  cursor: pointer;
  text-align: left;
}
.voice-menu-item:hover {
  background: var(--hover, rgba(52, 53, 63, 1));
}
.ai-card {
  max-width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.ai-head {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: 0 0 auto;
}
.ai-logo {
  position: relative;
  width: 52px;
  height: 52px;
  flex: 0 0 52px;
  border-radius: 20px;
  background:
    radial-gradient(90% 90% at 30% 18%, rgba(255, 255, 255, .5), transparent 55%),
    linear-gradient(150deg, rgba(var(--accent-rgb), .95), var(--accent-fill));
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow:
    0 8px 22px -8px rgba(var(--accent-rgb), .9),
    0 0 24px -10px rgba(var(--accent-rgb), .8),
    inset 0 1px 1px rgba(255, 255, 255, .45),
    inset 0 -2px 6px rgba(0, 0, 0, .22);
}
.ai-logo svg {
  width: 56%;
  height: 56%;
  display: block;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, .28));
}
.ai-titles { min-width: 0; flex: 1; }
.ai-titles .title-xl { letter-spacing: .2px; }
.ai-sub { font-size: 12px; margin-top: 4px; }
.ai-badge {
  display: inline-block;
  margin-left: 10px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: .4px;
  vertical-align: middle;
  color: var(--accent);
  background: rgba(var(--accent-rgb), .14);
  border: 1px solid rgba(var(--accent-rgb), .35);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .14);
}

/* 清空对话按钮 */
.ai-clear-btn {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid rgba(var(--border-rgb), .9);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, .08), transparent 60%),
    var(--surface-alt);
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .12);
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease,
    transform 0.15s ease, box-shadow 0.15s ease;
}
.ai-clear-btn:hover {
  color: #e06c75;
  border-color: rgba(224, 108, 117, .6);
  transform: translateY(-1px);
  box-shadow: 0 6px 16px -6px rgba(224, 108, 117, .8), inset 0 1px 0 rgba(255, 255, 255, .16);
}
.ai-clear-btn:active { transform: translateY(0) scale(.95); }

/* 语音朗读开关 */
.ai-voice-toggle {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease,
    box-shadow 0.18s ease, transform 0.18s ease;
}
.ai-voice-toggle:hover {
  color: var(--text);
  transform: translateY(-1px);
  box-shadow: 0 3px 12px rgba(0, 0, 0, .28);
}
.ai-voice-toggle:active { transform: translateY(0); }

/* 关闭态：静音斜线显示、声波隐藏 */
.ai-voice-toggle .voice-slash { opacity: 1; transition: opacity 0.18s ease; }
.ai-voice-toggle .voice-wave { opacity: 0; transition: opacity 0.18s ease; }

/* 开启态：强调色高亮 + 柔光 + 声波脉动 */
.ai-voice-toggle.on {
  color: #fff;
  background: var(--accent-fill);
  border-color: transparent;
  box-shadow: 0 0 16px var(--accent-glow);
}
.ai-voice-toggle.on .voice-slash { opacity: 0; }
.ai-voice-toggle.on .voice-wave { opacity: 1; }
.ai-voice-toggle.on .wave-1 { animation: voice-pulse 1.4s ease-in-out infinite; }
.ai-voice-toggle.on .wave-2 { animation: voice-pulse 1.4s ease-in-out infinite 0.2s; }

@keyframes voice-pulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}

/* 右上角引导图标（已引导后） */
.ai-guide-fab {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid rgba(var(--accent-rgb), .45);
  background:
    radial-gradient(80% 80% at 30% 20%, rgba(255, 255, 255, .3), transparent 60%),
    rgba(var(--accent-rgb), .16);
  color: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .18);
  transition: background 0.18s ease, color 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease;
}
.ai-guide-fab:hover {
  background: var(--accent-fill);
  color: #fff;
  transform: translateY(-1px);
  box-shadow: 0 8px 20px -8px rgba(var(--accent-rgb), 1), inset 0 1px 0 rgba(255, 255, 255, .3);
}
.ai-guide-fab:active { transform: translateY(0) scale(.95); }

/* ==================== 对话界面 ==================== */
.ai-chat {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ai-messages {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 2px;
}
.ai-chat-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
}
.ai-empty-orb {
  width: 64px;
  height: 64px;
  margin-bottom: 6px;
  border-radius: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background:
    radial-gradient(90% 90% at 30% 18%, rgba(255, 255, 255, .5), transparent 55%),
    linear-gradient(150deg, rgba(var(--accent-rgb), .95), var(--accent-fill));
  box-shadow:
    0 14px 34px -14px rgba(var(--accent-rgb), .95),
    0 0 0 1px rgba(255, 255, 255, .1),
    inset 0 1px 1px rgba(255, 255, 255, .45);
  animation: ai-orb-float 4.6s ease-in-out infinite;
}
.ai-empty-orb svg { width: 54%; height: 54%; display: block; }
@keyframes ai-orb-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}
.ai-chat-empty-title { font-size: 18px; font-weight: 600; }
.ai-chat-empty-desc { font-size: 13px; max-width: 340px; line-height: 1.7; }

.ai-msg { display: flex; }
.ai-msg.user { justify-content: flex-end; }
.ai-msg.assistant {
  justify-content: flex-start;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
/* 消息下方操作按钮组 */
.ai-msg-actions {
  display: flex;
  gap: 6px;
  margin-top: 4px;
  margin-left: 4px;
}

/* 复制 / 重新生成按钮（DeepSeek 风格） */
.ai-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 4px;
  padding: 3px 9px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: transparent;
  color: var(--text-muted);
  font-size: 11px;
  cursor: pointer;
  opacity: 0.7;
  transition: opacity 0.15s ease, color 0.15s ease, background 0.15s ease, border-color 0.15s ease;
}
.ai-copy-btn:hover { opacity: 1; color: var(--accent); border-color: var(--accent-line); background: var(--accent-soft); }
.ai-copy-btn.copied { opacity: 1; color: #57b36b; border-color: rgba(87, 179, 107, .6); }
.ai-msg-bubble {
  max-width: 76%;
  min-width: 0;
  padding: 10px 14px;
  border-radius: 20px;
  font-size: 14px;
  line-height: 1.62;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.ai-msg.user .ai-msg-bubble {
  background:
    linear-gradient(160deg, rgba(255, 255, 255, .18), transparent 55%),
    var(--accent-fill);
  color: #fff;
  border-bottom-right-radius: 5px;
  box-shadow: 0 8px 22px -12px rgba(var(--accent-rgb), 1), inset 0 1px 0 rgba(255, 255, 255, .22);
}
.ai-msg.assistant .ai-msg-bubble {
  background: rgba(var(--surface-rgb), .74);
  color: var(--text);
  border: 1px solid rgba(var(--border-rgb), .9);
  border-bottom-left-radius: 5px;
  box-shadow: 0 8px 24px -16px rgba(0, 0, 0, .55);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}
/* Markdown 元素样式 */
.ai-msg-bubble :deep(strong) { font-weight: 700; }
.ai-msg-bubble :deep(em) { font-style: italic; }
.ai-msg-bubble :deep(.md-code) {
  font-family: Consolas, "Courier New", monospace;
  font-size: 12.5px;
  background: rgba(var(--border-rgb), 0.5);
  padding: 1px 5px;
  border-radius: 7px;
}
.ai-msg-bubble :deep(.md-code-wrap) {
  position: relative;
  margin: 6px 0;
}
.ai-msg-bubble :deep(.md-pre) {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(var(--bg-rgb), 0.7);
  overflow-x: auto;
}
.ai-msg-bubble :deep(.md-code-copy) {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 2;
  padding: 3px 9px;
  font-size: 11px;
  border-radius: 9px;
  border: 1px solid rgba(var(--border-rgb), 0.9);
  background: rgba(var(--surface-rgb), 0.9);
  color: var(--text-muted);
  cursor: pointer;
  transition: color .15s, background .15s;
}
.ai-msg-bubble :deep(.md-code-copy:hover) { color: var(--text); background: rgba(var(--surface-alt-rgb), 1); }
.ai-msg-bubble :deep(.md-code-copy.copied) { color: var(--accent); border-color: rgba(var(--accent-rgb), 0.7); }
.ai-msg-bubble :deep(.md-pre code) {
  font-family: Consolas, "Courier New", monospace;
  font-size: 12.5px;
  white-space: pre;
}
/* 代码高亮：背景透明，跟随气泡主题（避免 github-dark 的固定底色冲突） */
.ai-msg-bubble :deep(.md-pre code.hljs) {
  background: transparent;
  padding: 0;
}
.ai-msg-bubble :deep(.md-ul) { margin: 4px 0; padding-left: 18px; }
.ai-msg-bubble :deep(.md-ol) { margin: 4px 0; padding-left: 20px; }
.ai-msg-bubble :deep(.md-h) { margin: 10px 0 6px; font-weight: 700; line-height: 1.35; }
.ai-msg-bubble :deep(.md-h1) { font-size: 18px; }
.ai-msg-bubble :deep(.md-h2) { font-size: 16px; }
.ai-msg-bubble :deep(.md-h3) { font-size: 15px; }
.ai-msg-bubble :deep(.md-h4), .ai-msg-bubble :deep(.md-h5), .ai-msg-bubble :deep(.md-h6) { font-size: 14px; }
.ai-msg-bubble :deep(.md-p) { margin: 2px 0; }
/* KaTeX 公式适配：块级过长可横向滚动，行内不撑破气泡 */
.ai-msg-bubble :deep(.katex-display) {
  overflow-x: auto;
  overflow-y: hidden;
  padding: 4px 0;
  margin: 6px 0;
}
.ai-msg-bubble :deep(.katex) { font-size: 1.04em; }
.ai-msg-bubble :deep(.md-gap) { height: 8px; }
.ai-msg-bubble :deep(.md-quote) {
  margin: 6px 0; padding: 4px 10px;
  border-left: 3px solid var(--accent-line);
  color: var(--text-muted); background: rgba(var(--border-rgb), .3);
  border-radius: 0 9px 9px 0;
}
.ai-msg-bubble :deep(.md-hr) { border: none; border-top: 1px solid var(--border); margin: 10px 0; }
.ai-msg-bubble :deep(.md-a) { color: var(--accent); text-decoration: underline; word-break: break-all; }
.ai-msg-bubble :deep(.md-img) { max-width: 100%; height: auto; border-radius: 12px; margin: 4px 0; display: block; }
.ai-msg-bubble :deep(del) { opacity: .6; }
.ai-msg-bubble :deep(.md-table) {
  border-collapse: collapse; margin: 8px 0; font-size: 12.5px;
  display: block; overflow-x: auto; max-width: 100%;
}
.ai-msg-bubble :deep(.md-table th),
.ai-msg-bubble :deep(.md-table td) {
  border: 1px solid var(--border); padding: 5px 10px; white-space: nowrap;
}
.ai-msg-bubble :deep(.md-table th) { background: rgba(var(--border-rgb), .4); font-weight: 600; }

/* 打字动画 */
.ai-typing { display: flex; gap: 4px; align-items: center; }
.ai-typing span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-muted);
  animation: ai-blink 1.2s infinite ease-in-out;
}
.ai-typing span:nth-child(2) { animation-delay: 0.2s; }
.ai-typing span:nth-child(3) { animation-delay: 0.4s; }
@keyframes ai-blink {
  0%, 80%, 100% { opacity: 0.25; transform: translateY(0); }
  40% { opacity: 1; transform: translateY(-3px); }
}

/* 输入栏 */
.ai-input-bar {
  flex: 0 0 auto;
  display: flex;
  gap: 10px;
  align-items: flex-end;
  background:
    radial-gradient(120% 160% at 50% 0%, rgba(var(--accent-rgb), .1), transparent 60%),
    rgba(var(--surface-rgb), .78);
  border: 1px solid rgba(var(--border-rgb), .9);
  border-radius: 20px;
  padding: 10px;
  box-shadow: 0 10px 28px -20px rgba(0, 0, 0, .8), inset 0 1px 0 rgba(255, 255, 255, .1);
  backdrop-filter: blur(14px) saturate(1.4);
  -webkit-backdrop-filter: blur(14px) saturate(1.4);
  transition: border-color .18s ease, box-shadow .18s ease;
}
.ai-input-bar:focus-within {
  border-color: rgba(var(--accent-rgb), .55);
  box-shadow: 0 10px 30px -20px rgba(0, 0, 0, .8), 0 0 0 3px rgba(var(--accent-rgb), .14),
    inset 0 1px 0 rgba(255, 255, 255, .12);
}
.ai-input {
  flex: 1;
  min-width: 0;
  max-height: 140px;
  resize: none;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
  padding: 6px 4px;
}
.ai-image-mode-btn {
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  border-radius: 15px;
  border: 1px solid rgba(var(--border-rgb), .9);
  background: transparent;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease,
    transform 0.15s ease, box-shadow 0.15s ease;
}
.ai-image-mode-btn:hover { color: var(--text); border-color: rgba(var(--accent-rgb), .4); }
.ai-image-mode-btn.active {
  color: #fff;
  background: var(--accent-fill);
  border-color: transparent;
  box-shadow: 0 6px 16px -8px rgba(var(--accent-rgb), 1), inset 0 1px 0 rgba(255, 255, 255, .22);
}

/* 生成图片消息 */
.ai-msg-image { max-width: 76%; }
.ai-msg-image img {
  max-width: 100%;
  border-radius: 16px;
  border: 1px solid var(--border);
  cursor: pointer;
  display: block;
}

.ai-send-btn {
  flex: 0 0 auto;
  padding: 9px 22px;
  border: none;
  border-radius: 15px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: .3px;
  color: #fff;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, .22), transparent 60%),
    var(--accent-fill);
  cursor: pointer;
  box-shadow: 0 10px 24px -12px rgba(var(--accent-rgb), 1), inset 0 1px 0 rgba(255, 255, 255, .26);
  transition: transform 0.18s cubic-bezier(.22, .61, .36, 1), box-shadow 0.18s ease, opacity 0.15s ease;
}
.ai-send-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 14px 30px -12px rgba(var(--accent-rgb), 1), inset 0 1px 0 rgba(255, 255, 255, .32);
}
.ai-send-btn:active:not(:disabled) { transform: translateY(0) scale(.97); }
.ai-send-btn:disabled { opacity: 0.4; cursor: not-allowed; box-shadow: none; }

/* 首次进入：居中大按钮 */
.ai-guide-center {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.ai-guide-center::before {
  content: '';
  position: absolute;
  width: 420px;
  height: 420px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(var(--accent-rgb), .22), transparent 65%);
  pointer-events: none;
  animation: ai-cta-glow 4.2s ease-in-out infinite;
}
.ai-start-btn-big {
  position: relative;
  z-index: 1;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 16px 40px;
  border: none;
  border-radius: 999px;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 1px;
  color: #fff;
  background:
    linear-gradient(160deg, rgba(255, 255, 255, .3), transparent 55%),
    var(--accent-fill);
  box-shadow:
    0 18px 42px -16px rgba(var(--accent-rgb), 1),
    0 0 0 1px rgba(255, 255, 255, .1),
    inset 0 1px 0 rgba(255, 255, 255, .35);
  cursor: pointer;
  overflow: hidden;
  transition: transform .2s cubic-bezier(.22, .61, .36, 1), box-shadow .2s ease;
}
.ai-start-btn-big::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: radial-gradient(120% 120% at 50% -30%, rgba(255, 255, 255, .28), transparent 60%);
  pointer-events: none;
}
.ai-start-shine {
  position: absolute;
  top: -40%;
  bottom: -40%;
  left: -60%;
  width: 40%;
  background: linear-gradient(100deg, transparent, rgba(255, 255, 255, .38), transparent);
  transform: skewX(-18deg);
  animation: ai-shine 3.4s ease-in-out infinite;
}
.ai-start-icon {
  position: relative;
  z-index: 1;
  display: block;
  animation: ai-star-pulse 2.4s ease-in-out infinite;
}
.ai-start-label { position: relative; z-index: 1; }
.ai-start-btn-big:hover {
  transform: translateY(-2px) scale(1.02);
  box-shadow:
    0 24px 56px -18px rgba(var(--accent-rgb), 1),
    0 0 0 1px rgba(255, 255, 255, .16),
    inset 0 1px 0 rgba(255, 255, 255, .42);
}
.ai-start-btn-big:active { transform: translateY(0) scale(.99); }

@keyframes ai-cta-glow {
  0%, 100% { opacity: .7; transform: scale(1); }
  50% { opacity: 1; transform: scale(1.06); }
}
@keyframes ai-shine {
  0%, 45% { left: -60%; }
  100% { left: 130%; }
}
@keyframes ai-star-pulse {
  0%, 100% { transform: scale(1); opacity: .9; }
  50% { transform: scale(1.15); opacity: 1; }
}

/* ---------- 引导浮层 ---------- */
.ai-guide {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  background:
    radial-gradient(120% 90% at 50% 42%, rgba(var(--accent-rgb), .18), transparent 62%),
    rgba(var(--bg-rgb), 0.88);
  backdrop-filter: blur(18px) saturate(1.3);
  -webkit-backdrop-filter: blur(18px) saturate(1.3);
  border-radius: 18px;
  cursor: pointer;
  user-select: none;
}
.ai-guide-lines {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 22px;
  text-align: center;
  padding: 0 24px;
}
.ai-guide-line {
  font-size: clamp(26px, 3.4vw, 40px);
  font-weight: 800;
  letter-spacing: 2px;
  color: var(--text);
  line-height: 1.3;
  text-shadow: 0 6px 24px rgba(0, 0, 0, .35);
}
/* 首行用强调色渐变，作为开场标题 */
.ai-guide-line:first-child {
  background: linear-gradient(120deg, var(--accent), rgba(var(--accent-rgb), .55));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  text-shadow: none;
}
.ai-line-enter-active {
  transition: opacity 1s cubic-bezier(0.22, 1, 0.36, 1),
    transform 1s cubic-bezier(0.22, 1, 0.36, 1);
}
.ai-line-enter-from {
  opacity: 0;
  transform: translateY(48px);
}
.ai-line-move {
  transition: transform 1s cubic-bezier(0.22, 1, 0.36, 1);
}
.ai-guide-skip {
  position: absolute;
  bottom: 22px;
  padding: 6px 16px;
  border: 1px solid rgba(var(--border-rgb), .9);
  border-radius: 999px;
  background: rgba(var(--surface-rgb), .5);
  font-size: 12px;
  color: var(--text-muted);
  opacity: 0.65;
  transition: opacity .15s ease, color .15s ease, border-color .15s ease;
}
.ai-guide-skip:hover {
  opacity: 1;
  color: var(--text);
  border-color: rgba(var(--accent-rgb), .45);
}

/* 浮层淡入淡出 */
.ai-guide-fade-enter-active,
.ai-guide-fade-leave-active {
  transition: opacity 0.4s ease;
}
.ai-guide-fade-enter-from,
.ai-guide-fade-leave-to {
  opacity: 0;
}
</style>
