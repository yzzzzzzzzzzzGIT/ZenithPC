<template>
  <transition name="polish-toast">
    <div v-if="msg" class="polish-toast" :class="kind">{{ msg }}</div>
  </transition>
</template>

<script setup>
/**
 * AI 句级润色：Alt+P 把输入框里选中的文字（未选中则整段）交给小Z屿改写。
 * 不接管键盘输入，系统输入法保持原生行为。
 */
import { ref, onMounted, onUnmounted } from 'vue'
import { t } from '../i18n.js'

const msg = ref('')
const kind = ref('')
let timer = null
let undo = null

function show(text, k = '', ms = 2600) {
  msg.value = text
  kind.value = k
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => (msg.value = ''), ms)
}

/** 当前焦点所在的文本输入框（排除密码/数字等） */
function currentInput() {
  const el = document.activeElement
  if (!el) return null
  const tag = el.tagName
  if (tag !== 'INPUT' && tag !== 'TEXTAREA') return null
  if (el.disabled || el.readOnly) return null
  if (
    tag === 'INPUT' &&
    ['password', 'number', 'checkbox', 'radio', 'range', 'file', 'color', 'submit', 'button', 'hidden'].includes(el.type)
  ) {
    return null
  }
  return el
}

/** 用原生 setter 写值，保证 Vue 的 v-model 能收到更新 */
function setNativeValue(el, v) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
  setter.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

async function run() {
  const el = currentInput()
  if (!el) {
    show(t('polish.hint'))
    return
  }
  const start = el.selectionStart ?? 0
  const end = el.selectionEnd ?? 0
  const hasSel = end > start
  const src = (hasSel ? el.value.slice(start, end) : el.value).trim()
  if (!src) {
    show(t('polish.hint'))
    return
  }

  show(t('polish.working'), 'busy', 20000)
  let res = null
  try {
    res = await window.electronAPI?.aiPolish?.({ text: src })
  } catch {
    res = null
  }
  if (!res || res.success === false) {
    show(t('polish.fail'), 'fail')
    return
  }
  const out = String(res.text || '').trim()
  if (!out || out === src) {
    show(t('polish.same'))
    return
  }

  const prev = el.value
  const from = hasSel ? start : 0
  const to = hasSel ? end : el.value.length
  const next = prev.slice(0, from) + out + prev.slice(to)
  undo = { el, prev, next }
  setNativeValue(el, next)
  try {
    el.setSelectionRange(from + out.length, from + out.length)
  } catch {
    /* 忽略 */
  }
  show(t('polish.done'), 'ok')
}

function onKey(e) {
  if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'p' || e.key === 'P')) {
    e.preventDefault()
    e.stopPropagation()
    run()
    return
  }
  // 程序化改值不会进浏览器撤销栈，这里自己接住 Ctrl+Z
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && undo) {
    if (undo.el === document.activeElement && undo.el.value === undo.next) {
      e.preventDefault()
      setNativeValue(undo.el, undo.prev)
      undo = null
      show(t('polish.undone'))
    }
  }
}

onMounted(() => window.addEventListener('keydown', onKey, true))
onUnmounted(() => window.removeEventListener('keydown', onKey, true))
</script>

<style scoped>
.polish-toast {
  position: fixed;
  left: 50%;
  bottom: 30px;
  transform: translateX(-50%);
  z-index: 90;
  padding: 8px 16px;
  border-radius: 10px;
  font-size: 12.5px;
  color: rgba(238, 242, 255, 0.92);
  background: rgba(24, 30, 44, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.36);
  pointer-events: none;
}
.polish-toast.ok {
  border-color: rgba(255, 196, 84, 0.45);
  color: #ffe4ad;
}
.polish-toast.fail {
  border-color: rgba(224, 108, 117, 0.5);
  color: #ff9a9a;
}
.polish-toast-enter-active,
.polish-toast-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}
.polish-toast-enter-from,
.polish-toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}
</style>
