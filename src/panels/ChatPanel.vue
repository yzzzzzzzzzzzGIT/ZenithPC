<template>
  <div class="chat-panel">
    <div class="chat-head">
      <div class="chat-head-left">
        <div class="chat-title">{{ t('chat.title') }}</div>
        <div class="chat-sub">{{ t('chat.subtitle') }}</div>
      </div>
      <div class="chat-head-right">
        <span v-if="state.status === 'online'" class="chat-pill online">
          <i class="dot"></i>{{ t('chat.virtualIp') }} {{ state.virtualIp || '—' }}
        </span>
        <button v-if="state.status === 'online'" class="chat-btn ghost" @click="leave">
          {{ leaving ? t('chat.leaving') : t('chat.leave') }}
        </button>
      </div>
    </div>

    <!-- ==================== 未加入：建立连接 ==================== -->
    <div v-if="state.status !== 'online'" class="chat-setup">
      <div class="setup-card">
        <div class="setup-title">{{ t('chat.setupTitle') }}</div>
        <div class="setup-desc">{{ t('chat.setupDesc') }}</div>

        <!-- 内核 -->
        <div class="tier-box" v-if="!state.tier.installed">
          <div class="tier-info">
            <div class="tier-name">{{ t('chat.tierTitle') }}</div>
            <div class="tier-desc">{{ t('chat.tierDesc') }}</div>
          </div>
          <div class="tier-action">
            <div v-if="downloading" class="tier-progress">
              <div class="tier-bar"><span :style="{ width: Math.round((state.tier.downloadProgress || 0) * 100) + '%' }"></span></div>
              <div class="tier-stage">{{ tierStageText }}</div>
            </div>
            <button v-else class="chat-btn primary" @click="downloadTier">{{ t('chat.tierDownload') }}</button>
          </div>
        </div>
        <div v-else class="tier-ready">
          <span class="ok-dot"></span>{{ t('chat.tierReady') }}
        </div>

        <div class="setup-grid">
          <label class="field">
            <span class="field-label">{{ t('chat.nickname') }}</span>
            <input v-model="form.name" class="field-input" :placeholder="t('chat.nicknamePh')" maxlength="20" spellcheck="false" />
          </label>
          <label class="field">
            <span class="field-label">{{ t('chat.room') }}</span>
            <input v-model="form.room" class="field-input" :placeholder="t('chat.roomPh')" maxlength="32" spellcheck="false" />
          </label>
          <label class="field">
            <span class="field-label">{{ t('chat.secret') }}</span>
            <input v-model="form.secret" class="field-input" type="password" :placeholder="t('chat.secretPh')" maxlength="64" spellcheck="false" />
          </label>
        </div>

        <button class="advanced-toggle" @click="showAdvanced = !showAdvanced">
          <span class="chev" :class="{ open: showAdvanced }">▸</span>{{ t('chat.advanced') }}
        </button>
        <div v-if="showAdvanced" class="advanced-box">
          <label class="field">
            <span class="field-label">{{ t('chat.relay') }}</span>
            <input v-model="form.relay" class="field-input" :placeholder="t('chat.relayPh')" spellcheck="false" />
          </label>
          <div class="field-hint">{{ t('chat.relayHint') }}</div>
        </div>

        <div class="setup-actions">
          <button class="chat-btn primary" :disabled="joining || !state.tier.installed" @click="join">
            {{ joining ? t('chat.joining') : t('chat.join') }}
          </button>
          <button class="chat-btn" @click="pasteInvite">{{ t('chat.invitePaste') }}</button>
        </div>

        <div v-if="notice" class="chat-error">{{ notice }}</div>
        <div v-else-if="state.status === 'error' && state.error" class="chat-error">{{ state.error }}</div>
        <div v-if="state.tier.installed" class="field-hint firewall">{{ t('chat.firewallHint') }}</div>
      </div>
    </div>

    <!-- ==================== 已加入：成员 + 聊天 ==================== -->
    <div v-else class="chat-body">
      <aside class="member-list">
        <div class="member-head">
          <span>{{ t('chat.members') }}</span>
          <span class="member-count">{{ state.peers.length + 1 }}</span>
        </div>
        <div class="member me">
          <span class="avatar me">{{ initial(state.me?.name) }}</span>
          <span class="member-info">
            <span class="member-name">{{ state.me?.name }} <em>{{ t('chat.me') }}</em></span>
            <span class="member-sub">{{ state.virtualIp || '—' }}</span>
          </span>
        </div>
        <div
          v-for="p in state.peers"
          :key="p.nodeId"
          class="member"
          :class="{ active: activePeer === p.nodeId, offline: !p.online }"
          @click="openPeer(p.nodeId)"
        >
          <span class="avatar" :class="{ online: p.online }">{{ initial(p.name) }}</span>
          <span class="member-info">
            <span class="member-name">{{ p.name }}</span>
            <span class="member-sub">
              {{ p.ipv4 || '—' }} · {{ p.online ? t('chat.online') : t('chat.offline') }}
              <template v-if="p.latency"> · {{ p.latency }}ms</template>
            </span>
          </span>
          <span v-if="p.online" class="online-dot"></span>
        </div>
        <div v-if="!state.peers.length" class="member-empty">{{ t('chat.noMembers') }}</div>

        <div class="invite-box">
          <button class="invite-btn" @click="copyInvite">{{ t('chat.inviteCopy') }}</button>
          <div v-if="inviteCopied" class="invite-copied">{{ t('chat.inviteCopied') }}</div>
        </div>
      </aside>

      <section class="chat-main">
        <div v-if="!activePeer" class="chat-empty">{{ t('chat.empty') }}</div>
        <template v-else>
          <div class="chat-peer-head">
            <span class="peer-name">{{ activePeerInfo?.name || '' }}</span>
            <span v-if="activePeerInfo?.safetyCode" class="safety" :title="t('chat.safetyHint')">
              {{ t('chat.safetyCode') }} {{ activePeerInfo.safetyCode }}
            </span>
          </div>
          <div v-if="state.serverError || notice" class="chat-error bar">
            {{ state.serverError || notice }}
          </div>

          <div ref="chatBody" class="msg-list">
            <div v-for="m in messages" :key="m.id" class="msg-row" :class="m.dir">
              <div class="msg-bubble" :class="[m.dir, m.kind]">
                <template v-if="m.kind === 'text'">
                  <div class="msg-text">{{ m.text }}</div>
                </template>
                <template v-else-if="m.kind === 'image'">
                  <img v-if="m.localPath" class="msg-image" :src="toFileUrl(m.localPath)" alt="" />
                  <div v-else class="msg-file">
                    <span class="file-name">{{ m.name }}</span>
                    <span class="file-sub">{{ t('chat.receiving', { pct: m.progress || 0 }) }}</span>
                  </div>
                </template>
                <template v-else-if="m.kind === 'voice'">
                  <div class="msg-voice">
                    <audio v-if="m.localPath" controls preload="metadata" :src="toFileUrl(m.localPath)"></audio>
                    <span v-else class="file-sub">{{ t('chat.receiving', { pct: m.progress || 0 }) }}</span>
                    <span class="file-sub">{{ t('chat.voiceMessage') }}</span>
                  </div>
                </template>
                <template v-else>
                  <div class="msg-file">
                    <span class="file-name">{{ m.name }}</span>
                    <span class="file-sub">
                      {{ formatSize(m.size) }}
                      <template v-if="m.status === 'receiving'"> · {{ t('chat.receiving', { pct: m.progress || 0 }) }}</template>
                    </span>
                  </div>
                </template>
                <button
                  v-if="m.dir === 'in' && m.localPath && m.kind !== 'text'"
                  class="file-save"
                  @click="saveFile(m)"
                >{{ t('chat.save') }}</button>
              </div>
              <div class="msg-meta">
                <span>{{ formatTime(m.ts) }}</span>
                <span v-if="m.dir === 'out'" class="msg-status" :class="m.status">{{ statusText(m) }}</span>
              </div>
            </div>
            <div v-if="peerTyping" class="typing-hint">{{ t('chat.typing') }}</div>
          </div>

          <div class="composer">
            <div class="composer-tools">
              <button class="tool-btn" :title="t('chat.attach')" @click="pickFile('file')">
                <svg viewBox="0 0 24 24" width="16" height="16"><path d="M16.5 7.5 9 15a3 3 0 0 0 4.2 4.2l7.3-7.3a5 5 0 0 0-7.1-7.1L6 12.2a7 7 0 0 0 9.9 9.9l6.4-6.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
              <button class="tool-btn" :title="t('chat.image')" @click="pickFile('image')">
                <svg viewBox="0 0 24 24" width="16" height="16"><rect x="3" y="4.5" width="18" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="8.6" cy="9.4" r="1.6" fill="currentColor"/><path d="m4 17 5.2-5.2L14 16l2.4-2.4L20 17.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
              <button class="tool-btn" :class="{ recording }" :title="recording ? t('chat.recording') : t('chat.voice')" @click="toggleRecord">
                <svg viewBox="0 0 24 24" width="16" height="16"><rect x="9" y="3.5" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
              </button>
              <button class="tool-btn" :title="t('chat.tts')" @click="ttsOpen = !ttsOpen">
                <svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
              </button>
            </div>

            <div v-if="ttsOpen" class="tts-box">
              <div class="tts-head">{{ t('chat.ttsTitle') }}</div>
              <div class="tts-hint">{{ t('chat.ttsHint') }}</div>
              <textarea v-model="ttsText" class="tts-text" rows="3" maxlength="300"></textarea>
              <div class="tts-actions">
                <button class="chat-btn primary" :disabled="ttsBusy || !ttsText.trim()" @click="sendTts">
                  {{ ttsBusy ? t('chat.ttsWorking') : t('chat.ttsSend') }}
                </button>
                <button class="chat-btn" @click="ttsOpen = false">{{ t('common.cancel') }}</button>
              </div>
            </div>

            <div class="composer-input">
              <textarea
                v-model="draft"
                class="composer-text"
                rows="1"
                :placeholder="t('chat.inputPh')"
                @keydown.enter.exact.prevent="sendText"
                @input="onTyping"
              ></textarea>
              <button class="chat-btn primary send" :disabled="!draft.trim()" @click="sendText">{{ t('chat.send') }}</button>
            </div>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>

<script setup>
/**
 * 私人聊天面板
 *  - 与好友使用相同房间名 + 密码，经 EasyTier 组网后点对点通信
 *  - 文本 / 文件 / 图片 / 语音（录音、文字转语音）
 *  - 消息端到端加密，本地历史加密存储
 */
import { ref, reactive, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { t } from '../i18n.js'
import { copyText } from '../utils/clipboard.js'
import { getVoiceSettings } from '../utils/aiSpeech.js'

const FORM_KEY = 'zenithpc.chatForm'

const api = window.electronAPI

const state = ref({
  status: 'offline',
  room: '',
  virtualIp: '',
  me: null,
  peers: [],
  error: '',
  serverError: '',
  tier: {
    installed: false,
    status: 'idle',
    downloadProgress: 0,
    downloadStage: '',
    errorType: '',
    errorMessage: ''
  }
})

const form = reactive({ name: '', room: '', secret: '', relay: '' })
const activePeer = ref('')
const messages = ref([])
const draft = ref('')
const showAdvanced = ref(false)
const joining = ref(false)
const leaving = ref(false)
const downloading = ref(false)
const notice = ref('')
const inviteCopied = ref(false)
const peerTyping = ref(false)
const recording = ref(false)
const ttsOpen = ref(false)
const ttsText = ref('')
const ttsBusy = ref(false)
const chatBody = ref(null)

let typingSentAt = 0
let typingTimer = null
let unsub = null
let recorder = null
let recChunks = []
let recStart = 0
let recStream = null

const activePeerInfo = computed(() => state.value.peers.find((p) => p.nodeId === activePeer.value) || null)

const tierStageText = computed(() => {
  const tier = state.value.tier
  const pct = Math.round((tier.downloadProgress || 0) * 100)
  if (tier.downloadStage === 'extracting') return t('chat.tierExtracting')
  if (tier.downloadStage === 'verifying') return t('chat.tierVerifying')
  if (tier.downloadStage === 'installing') return t('chat.tierExtracting')
  return t('chat.tierDownloading', { pct })
})

/* ---------------- 状态与事件 ---------------- */

function applyState(next) {
  if (!next) return
  state.value = next
  if (next.status === 'online' && !activePeer.value) {
    const first = next.peers.find((p) => p.online) || next.peers[0]
    if (first) openPeer(first.nodeId)
  }
  if (next.status !== 'online') activePeer.value = ''
}

async function refreshState() {
  try {
    const next = await api?.chatGetState?.()
    applyState(next)
  } catch {
    /* 忽略 */
  }
}

function onEvent(payload) {
  if (!payload) return
  switch (payload.type) {
    case 'state':
      applyState(payload.status ? payload : payload.state)
      break
    case 'tier': {
      state.value = {
        ...state.value,
        virtualIp: payload.tier.virtualIp || state.value.virtualIp,
        tier: { ...state.value.tier, ...payload.tier }
      }
      if (payload.tier.errorType === 'admin') notice.value = t('chat.adminError')
      break
    }
    case 'peer':
      refreshState()
      break
    case 'message':
      if (payload.peerId === activePeer.value) {
        if (payload.message?.dir === 'in') {
          messages.value.push(payload.message)
          scrollToBottom()
          api?.chatMarkRead?.(activePeer.value)
        } else {
          const hit = messages.value.find((m) => m.id === payload.message.id)
          if (!hit) messages.value.push(payload.message)
          scrollToBottom()
        }
      }
      break
    case 'message-update': {
      if (payload.peerId !== activePeer.value) return
      const hit = messages.value.find((m) => m.id === payload.message.id)
      if (hit) Object.assign(hit, payload.message)
      break
    }
    case 'file-progress': {
      if (payload.peerId !== activePeer.value) return
      const hit = messages.value.find((m) => m.id === payload.id)
      if (hit) hit.progress = payload.progress
      break
    }
    case 'typing':
      if (payload.peerId !== activePeer.value) return
      peerTyping.value = !!payload.on
      if (typingTimer) clearTimeout(typingTimer)
      if (payload.on) typingTimer = setTimeout(() => (peerTyping.value = false), 4000)
      break
    default:
      break
  }
}

/* ---------------- 生命周期 ---------------- */

onMounted(async () => {
  try {
    const saved = JSON.parse(localStorage.getItem(FORM_KEY) || 'null')
    if (saved && typeof saved === 'object') {
      form.name = saved.name || ''
      form.room = saved.room || ''
      form.secret = saved.secret || ''
      form.relay = saved.relay || ''
    }
  } catch {
    /* 忽略 */
  }
  unsub = api?.onChatEvent?.(onEvent)
  await refreshState()
  if (!form.name && state.value.me?.name) form.name = state.value.me.name
})

onUnmounted(() => {
  if (unsub) unsub()
  stopRecording(true)
})

/* ---------------- 操作 ---------------- */

function saveForm() {
  try {
    localStorage.setItem(FORM_KEY, JSON.stringify({ ...form }))
  } catch {
    /* 忽略 */
  }
}

async function downloadTier() {
  if (downloading.value) return
  downloading.value = true
  notice.value = ''
  try {
    const res = await api?.chatInstallTier?.()
    if (!res?.success) notice.value = res?.message || t('chat.tierFailed')
  } catch (e) {
    notice.value = String(e?.message || e)
  }
  downloading.value = false
  await refreshState()
}

async function join() {
  if (joining.value) return
  notice.value = ''
  if (!form.room.trim() || !form.secret.trim()) return
  if (form.secret.trim().length < 6) {
    notice.value = t('chat.secretPh')
    return
  }
  joining.value = true
  saveForm()
  try {
    const res = await api?.chatJoin?.({
      room: form.room.trim(),
      secret: form.secret.trim(),
      name: form.name.trim(),
      relay: form.relay.trim()
    })
    if (!res?.success) notice.value = res?.message || t('chat.joinFailed')
  } catch (e) {
    notice.value = String(e?.message || e)
  }
  joining.value = false
  await refreshState()
}

async function leave() {
  if (leaving.value) return
  leaving.value = true
  stopRecording(true)
  try {
    await api?.chatLeave?.()
  } catch {
    /* 忽略 */
  }
  leaving.value = false
  activePeer.value = ''
  messages.value = []
  await refreshState()
}

async function openPeer(nodeId) {
  if (!nodeId) return
  activePeer.value = nodeId
  try {
    messages.value = (await api?.chatHistory?.(nodeId)) || []
  } catch {
    messages.value = []
  }
  scrollToBottom()
  api?.chatMarkRead?.(nodeId)
}

function sendText() {
  const text = draft.value.trim()
  if (!text || !activePeer.value) return
  draft.value = ''
  api?.chatTyping?.(activePeer.value, false)
  api?.chatSendText?.(activePeer.value, text)
}

function onTyping() {
  if (!activePeer.value) return
  const now = Date.now()
  if (now - typingSentAt > 1200) {
    typingSentAt = now
    api?.chatTyping?.(activePeer.value, true)
    setTimeout(() => api?.chatTyping?.(activePeer.value, false), 3000)
  }
}

async function pickFile(kind) {
  if (!activePeer.value) return
  const pick = await api?.chatPickFile?.(kind)
  if (!pick?.success) return
  const res = await api?.chatSendFile?.(activePeer.value, { filePath: pick.filePath, kind })
  if (!res?.success && res?.message) notice.value = res.message
}

async function saveFile(msg) {
  await api?.chatSaveFile?.(msg.peerId, msg.id, msg.name)
}

/* ---------------- 语音录制 ---------------- */

async function toggleRecord() {
  if (recording.value) {
    stopRecording(false)
    return
  }
  if (!activePeer.value) return
  try {
    recStream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const mr = new MediaRecorder(recStream)
    recorder = mr
    recChunks = []
    mr.ondataavailable = (e) => {
      if (e.data && e.data.size) recChunks.push(e.data)
    }
    mr.onstop = async () => {
      const blob = new Blob(recChunks, { type: mr.mimeType || 'audio/webm' })
      recChunks = []
      if (recStream) {
        recStream.getTracks().forEach((tr) => tr.stop())
        recStream = null
      }
      recording.value = false
      recorder = null
      if (Date.now() - recStart < 700) {
        notice.value = t('chat.tooShort')
        return
      }
      const b64 = await blobToBase64(blob)
      const peer = activePeer.value
      if (!peer) return
      await api?.chatSendVoice?.(peer, {
        dataBase64: b64,
        mime: blob.type || 'audio/webm',
        name: '语音消息.webm'
      })
    }
    recStart = Date.now()
    mr.start()
    recording.value = true
    notice.value = ''
  } catch {
    notice.value = t('chat.micDenied')
  }
}

function stopRecording(silent) {
  if (!recorder) return
  try {
    if (silent) recorder.onstop = null
    recorder.stop()
  } catch {
    /* 忽略 */
  }
  if (recStream) {
    recStream.getTracks().forEach((tr) => tr.stop())
    recStream = null
  }
  recorder = null
  recording.value = false
}

function blobToBase64(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(String(reader.result || ''))
    reader.readAsDataURL(blob)
  })
}

/* ---------------- 文字转语音 ---------------- */

async function sendTts() {
  const text = ttsText.value.trim()
  if (!text || !activePeer.value || ttsBusy.value) return
  ttsBusy.value = true
  notice.value = ''
  try {
    const s = getVoiceSettings()
    const res = await api?.chatSendTts?.(activePeer.value, {
      text,
      voice: s.voice,
      spd: s.spd,
      pitch: s.pitch
    })
    if (res?.success) {
      ttsText.value = ''
      ttsOpen.value = false
    } else {
      notice.value = res?.message || t('chat.ttsFailed')
    }
  } catch {
    notice.value = t('chat.ttsFailed')
  }
  ttsBusy.value = false
}

/* ---------------- 邀请码 ---------------- */

function buildInvite() {
  const payload = JSON.stringify({ r: form.room.trim(), s: form.secret.trim(), y: form.relay.trim() })
  return 'ZPC1-' + btoa(unescape(encodeURIComponent(payload))).replace(/=+$/, '')
}

async function copyInvite() {
  const ok = await copyText(buildInvite())
  if (!ok) return
  inviteCopied.value = true
  setTimeout(() => (inviteCopied.value = false), 2200)
}

async function pasteInvite() {
  notice.value = ''
  try {
    const text = await navigator.clipboard.readText()
    const code = String(text || '').trim()
    if (!code.startsWith('ZPC1-')) {
      notice.value = t('chat.inviteInvalid')
      return
    }
    const raw = decodeURIComponent(escape(atob(code.slice(5))))
    const obj = JSON.parse(raw)
    if (!obj || !obj.r || !obj.s) throw new Error('bad')
    form.room = obj.r
    form.secret = obj.s
    form.relay = obj.y || ''
    saveForm()
  } catch {
    notice.value = t('chat.inviteInvalid')
  }
}

/* ---------------- 展示工具 ---------------- */

function initial(name) {
  return String(name || '?').trim().slice(0, 1).toUpperCase()
}

function toFileUrl(p) {
  if (!p) return ''
  if (/^(https?|file|data|blob):/i.test(p)) return p
  return 'file:///' + String(p).replace(/\\/g, '/')
}

function formatTime(ts) {
  const d = new Date(ts || Date.now())
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function formatSize(n) {
  const v = Number(n) || 0
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
  return `${(v / 1024 / 1024).toFixed(1)} MB`
}

function statusText(m) {
  if (m.status === 'queued') return t('chat.queued')
  if (m.status === 'sending') return t('chat.sending')
  if (m.status === 'sent') return t('chat.sent')
  if (m.status === 'read') return t('chat.sent')
  if (m.status === 'failed') return t('chat.failed')
  return ''
}

function scrollToBottom() {
  nextTick(() => {
    const el = chatBody.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

defineExpose({})
</script>

<style scoped>
.chat-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
  color: var(--text);
}

/* ---------- 头部 ---------- */
.chat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 2px 14px;
}
.chat-title {
  font-size: 19px;
  font-weight: 750;
  letter-spacing: 0.2px;
}
.chat-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--text-muted);
}
.chat-head-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.chat-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 11.5px;
  color: var(--text-muted);
  border: 1px solid rgba(var(--border-rgb), 0.9);
  background: rgba(var(--surface-rgb), 0.55);
}
.chat-pill .dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #3ecf8e;
  box-shadow: 0 0 8px rgba(62, 207, 142, 0.7);
}

/* ---------- 通用按钮 ---------- */
.chat-btn {
  padding: 8px 16px;
  border-radius: 14px;
  border: 1px solid rgba(var(--border-rgb), 0.95);
  background: rgba(var(--surface-rgb), 0.6);
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}
.chat-btn:hover:not(:disabled) {
  background: rgba(var(--accent-rgb), 0.16);
  border-color: rgba(var(--accent-rgb), 0.4);
}
.chat-btn:active:not(:disabled) {
  transform: scale(0.975);
}
.chat-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.chat-btn.primary {
  background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.95), var(--accent-fill));
  border-color: transparent;
  color: #fff;
  box-shadow: 0 6px 18px -8px rgba(var(--accent-rgb), 0.9);
}
.chat-btn.primary:hover:not(:disabled) {
  filter: brightness(1.05);
}
.chat-btn.ghost {
  background: transparent;
}

/* ---------- 建立连接 ---------- */
.chat-setup {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  justify-content: center;
  padding: 6px 0 24px;
}
.setup-card {
  width: min(720px, 100%);
  height: fit-content;
  padding: 26px 28px 24px;
  border-radius: 24px;
  background:
    radial-gradient(120% 130% at 10% -20%, rgba(var(--accent-rgb), 0.16), transparent 58%),
    rgba(var(--surface-rgb), 0.6);
  border: 1px solid rgba(var(--border-rgb), 0.95);
  backdrop-filter: blur(18px);
}
.setup-title {
  font-size: 20px;
  font-weight: 750;
}
.setup-desc {
  margin: 8px 0 18px;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--text-muted);
}

.tier-box {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 14px 16px;
  border-radius: 18px;
  border: 1px dashed rgba(var(--accent-rgb), 0.45);
  background: rgba(var(--accent-rgb), 0.07);
  margin-bottom: 18px;
}
.tier-info {
  flex: 1;
  min-width: 0;
}
.tier-name {
  font-size: 13px;
  font-weight: 700;
}
.tier-desc {
  margin-top: 4px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text-muted);
}
.tier-action {
  flex: 0 0 220px;
}
.tier-progress {
  width: 100%;
}
.tier-bar {
  height: 6px;
  border-radius: 999px;
  background: rgba(var(--border-rgb), 0.7);
  overflow: hidden;
}
.tier-bar span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, rgba(var(--accent-rgb), 0.8), var(--accent-fill));
  transition: width 0.25s ease;
}
.tier-stage {
  margin-top: 6px;
  font-size: 11px;
  color: var(--text-muted);
}
.tier-ready {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 16px;
}
.ok-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #3ecf8e;
}

.setup-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field:first-child {
  grid-column: 1 / -1;
}
.field-label {
  font-size: 11.5px;
  color: var(--text-muted);
}
.field-input {
  height: 38px;
  padding: 0 12px;
  border-radius: 14px;
  border: 1px solid rgba(var(--border-rgb), 0.95);
  background: rgba(var(--surface-rgb), 0.5);
  color: var(--text);
  font-size: 13px;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}
.field-input:focus {
  border-color: rgba(var(--accent-rgb), 0.65);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.14);
}
.field-hint {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.6;
}
.field-hint.firewall {
  margin-top: 14px;
}
.advanced-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 16px 0 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  cursor: pointer;
}
.advanced-toggle .chev {
  display: inline-block;
  transition: transform 0.18s ease;
}
.advanced-toggle .chev.open {
  transform: rotate(90deg);
}
.advanced-box {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.setup-actions {
  display: flex;
  gap: 12px;
  margin-top: 22px;
}
.chat-error {
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 14px;
  font-size: 12px;
  color: #ff8f8f;
  background: rgba(255, 90, 90, 0.1);
  border: 1px solid rgba(255, 90, 90, 0.3);
}
.chat-error.bar {
  margin: 0;
  border-radius: 0;
  border-left: none;
  border-right: none;
  border-top: none;
}

/* ---------- 聊天主体 ---------- */
.chat-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 236px 1fr;
  gap: 16px;
}
.member-list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 12px;
  border-radius: 22px;
  background: rgba(var(--surface-rgb), 0.55);
  border: 1px solid rgba(var(--border-rgb), 0.95);
  overflow: auto;
}
.member-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 6px 10px;
  font-size: 11.5px;
  color: var(--text-muted);
  letter-spacing: 0.04em;
}
.member-count {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(var(--accent-rgb), 0.16);
  color: var(--text);
}
.member {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 8px;
  border-radius: 16px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: background 0.16s ease, border-color 0.16s ease;
}
.member:hover {
  background: rgba(var(--accent-rgb), 0.1);
}
.member.active {
  background: rgba(var(--accent-rgb), 0.16);
  border-color: rgba(var(--accent-rgb), 0.35);
}
.member.me {
  cursor: default;
  opacity: 0.92;
}
.member.offline {
  opacity: 0.62;
}
.avatar {
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  border-radius: 15px;
  display: grid;
  place-items: center;
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
  background: linear-gradient(140deg, rgba(var(--accent-rgb), 0.5), rgba(var(--border-rgb), 0.6));
  border: 1px solid rgba(var(--border-rgb), 0.8);
}
.avatar.online {
  background: linear-gradient(140deg, rgba(var(--accent-rgb), 0.85), var(--accent-fill));
  color: #fff;
  border-color: transparent;
}
.avatar.me {
  background: rgba(var(--surface-rgb), 0.9);
}
.member-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.member-name {
  font-size: 12.5px;
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.member-name em {
  font-style: normal;
  font-size: 10px;
  padding: 0 5px;
  margin-left: 4px;
  border-radius: 999px;
  background: rgba(var(--border-rgb), 0.7);
  color: var(--text-muted);
}
.member-sub {
  font-size: 10.5px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.online-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #3ecf8e;
  flex: 0 0 7px;
}
.member-empty {
  padding: 18px 8px;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--text-muted);
}
.invite-box {
  margin-top: auto;
  padding-top: 14px;
}
.invite-btn {
  width: 100%;
  padding: 8px;
  border-radius: 14px;
  border: 1px dashed rgba(var(--accent-rgb), 0.45);
  background: rgba(var(--accent-rgb), 0.08);
  color: var(--text);
  font-size: 11.5px;
  cursor: pointer;
}
.invite-btn:hover {
  background: rgba(var(--accent-rgb), 0.16);
}
.invite-copied {
  margin-top: 8px;
  font-size: 10.5px;
  color: var(--text-muted);
  line-height: 1.6;
}

/* ---------- 消息区 ---------- */
.chat-main {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: 22px;
  background: rgba(var(--surface-rgb), 0.55);
  border: 1px solid rgba(var(--border-rgb), 0.95);
  overflow: hidden;
}
.chat-empty {
  flex: 1;
  display: grid;
  place-items: center;
  color: var(--text-muted);
  font-size: 12.5px;
}
.chat-peer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(var(--border-rgb), 0.8);
}
.peer-name {
  font-size: 13.5px;
  font-weight: 700;
}
.safety {
  font-size: 10.5px;
  color: var(--text-muted);
  letter-spacing: 0.06em;
  cursor: help;
}
.msg-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  scrollbar-width: thin;
}
.msg-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-width: 72%;
}
.msg-row.out {
  align-self: flex-end;
  align-items: flex-end;
}
.msg-row.in {
  align-self: flex-start;
  align-items: flex-start;
}
.msg-bubble {
  padding: 9px 13px;
  border-radius: 18px;
  font-size: 13px;
  line-height: 1.6;
  word-break: break-word;
  white-space: pre-wrap;
  background: rgba(var(--surface-rgb), 0.95);
  border: 1px solid rgba(var(--border-rgb), 0.9);
}
.msg-bubble.out {
  background: linear-gradient(135deg, rgba(var(--accent-rgb), 0.92), var(--accent-fill));
  border-color: transparent;
  color: #fff;
}
.msg-bubble.file,
.msg-bubble.image,
.msg-bubble.voice {
  padding: 8px;
  white-space: normal;
}
.msg-meta {
  display: flex;
  gap: 6px;
  font-size: 10px;
  color: var(--text-muted);
}
.msg-status.queued {
  color: #e8b45a;
}
.msg-status.failed {
  color: #ff8f8f;
}
.msg-image {
  display: block;
  max-width: 260px;
  max-height: 220px;
  border-radius: 13px;
  object-fit: cover;
}
.msg-file {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 140px;
}
.file-name {
  font-size: 12.5px;
  font-weight: 600;
  word-break: break-all;
}
.file-sub {
  font-size: 10.5px;
  opacity: 0.75;
}
.file-save {
  margin-top: 7px;
  padding: 4px 10px;
  border-radius: 12px;
  border: 1px solid rgba(var(--border-rgb), 0.9);
  background: rgba(255, 255, 255, 0.12);
  color: inherit;
  font-size: 10.5px;
  cursor: pointer;
}
.msg-voice audio {
  width: 220px;
  height: 34px;
}
.typing-hint {
  align-self: flex-start;
  font-size: 11px;
  color: var(--text-muted);
  padding-left: 4px;
}

/* ---------- 输入区 ---------- */
.composer {
  border-top: 1px solid rgba(var(--border-rgb), 0.8);
  padding: 10px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.composer-tools {
  display: flex;
  gap: 6px;
}
.tool-btn {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 13px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease;
}
.tool-btn:hover {
  background: rgba(var(--accent-rgb), 0.14);
  color: var(--text);
}
.tool-btn.recording {
  color: #ff7b7b;
  background: rgba(255, 90, 90, 0.14);
  animation: rec-pulse 1.1s ease-in-out infinite;
}
@keyframes rec-pulse {
  50% { box-shadow: 0 0 0 4px rgba(255, 90, 90, 0.12); }
}
.tts-box {
  padding: 12px;
  border-radius: 16px;
  border: 1px solid rgba(var(--border-rgb), 0.9);
  background: rgba(var(--surface-rgb), 0.7);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tts-head {
  font-size: 12.5px;
  font-weight: 700;
}
.tts-hint {
  font-size: 11px;
  color: var(--text-muted);
}
.tts-text {
  resize: none;
  padding: 9px 11px;
  border-radius: 14px;
  border: 1px solid rgba(var(--border-rgb), 0.95);
  background: rgba(var(--surface-rgb), 0.6);
  color: var(--text);
  font-size: 12.5px;
  line-height: 1.6;
  outline: none;
  font-family: inherit;
}
.tts-actions {
  display: flex;
  gap: 8px;
}
.composer-input {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
.composer-text {
  flex: 1;
  min-height: 38px;
  max-height: 120px;
  resize: none;
  padding: 9px 12px;
  border-radius: 15px;
  border: 1px solid rgba(var(--border-rgb), 0.95);
  background: rgba(var(--surface-rgb), 0.6);
  color: var(--text);
  font-size: 13px;
  line-height: 1.5;
  outline: none;
  font-family: inherit;
}
.composer-text:focus {
  border-color: rgba(var(--accent-rgb), 0.6);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.12);
}
.chat-btn.send {
  height: 38px;
}
</style>
