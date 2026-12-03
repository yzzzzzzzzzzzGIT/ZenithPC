/**
 * 剪贴板复制工具（AI 助手与灵动岛共用）。
 */

/** 复制文本到剪贴板（带回退方案），返回是否成功 */
export async function copyText(text) {
  const s = String(text == null ? '' : text)
  if (!s) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(s)
      return true
    }
  } catch {
    /* 回退 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = s
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
    return true
  } catch {
    return false
  }
}

/**
 * 代码块复制按钮的点击处理（事件委托）。
 * 在消息气泡容器上调用：若点击目标是 .md-code-copy，则复制同容器内 <pre> 的文本。
 * @param {MouseEvent} e
 * @returns {boolean} 是否处理了本次点击
 */
export function handleCodeCopyClick(e) {
  const btn = e.target && e.target.closest ? e.target.closest('.md-code-copy') : null
  if (!btn) return false
  e.preventDefault()
  e.stopPropagation()
  const wrap = btn.closest('.md-code-wrap')
  const pre = wrap ? wrap.querySelector('pre') : null
  const code = pre ? pre.textContent : ''
  copyText(code).then((ok) => {
    if (!ok) return
    const prev = btn.textContent
    btn.textContent = '已复制'
    btn.classList.add('copied')
    setTimeout(() => {
      btn.textContent = prev === '已复制' ? '复制' : prev
      btn.classList.remove('copied')
    }, 1500)
  })
  return true
}
