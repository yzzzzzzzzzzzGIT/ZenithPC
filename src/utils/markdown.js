/**
 * 轻量 Markdown → HTML 渲染器（零依赖）。
 *
 * 支持：标题、加粗、斜体、删除线、行内代码、代码块、表格、
 *      有序/无序列表、引用、分割线、链接、段落换行，
 *      以及 LaTeX 数学公式（$...$ / $...$ / \(...\) / \[...\]）。
 *
 * 安全：先整体 HTML 转义再解析，链接仅允许 http/https，杜绝 XSS。
 */
import katex from 'katex'
import hljs from 'highlight.js/lib/common'

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** HTML 反转义（用于还原代码块原文再做语法高亮） */
function unescapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
}

/**
 * 从原文中抽出 LaTeX 公式，替换为占位符。
 * 必须在 HTML 转义与 Markdown 解析之前执行，否则公式里的
 * \ _ ^ $ 等字符会被 Markdown 规则破坏。
 * @returns {{ text: string, math: Array<{tex:string, display:boolean}> }}
 */
function extractMath(src) {
  const math = []
  let text = String(src == null ? '' : src)

  // 1) 块级 $...$
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex) => {
    const i = math.length
    math.push({ tex: tex.trim(), display: true })
    return '\u0000MATH' + i + '\u0000'
  })

  // 2) 行内 \(...\)
  text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_m, tex) => {
    const i = math.length
    math.push({ tex: tex.trim(), display: false })
    return '\u0000MATH' + i + '\u0000'
  })

  // 3) 块级 \[...\]
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_m, tex) => {
    const i = math.length
    math.push({ tex: tex.trim(), display: true })
    return '\u0000MATH' + i + '\u0000'
  })

  // 4) 行内 $...$（要求 $ 后有非空白内容、中间不含 $，避免误伤价格等）
  text = text.replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\$)/g, (_m, pre, tex) => {
    const i = math.length
    math.push({ tex: tex.trim(), display: false })
    return pre + '\u0000MATH' + i + '\u0000'
  })

  return { text, math }
}

/** 把占位符还原为 KaTeX 渲染后的 HTML */
function restoreMath(html, math) {
  return html.replace(/\u0000MATH(\d+)\u0000/g, (_m, i) => {
    const item = math[Number(i)]
    if (!item) return ''
    try {
      return katex.renderToString(item.tex, {
        displayMode: item.display,
        throwOnError: false,
        output: 'html'
      })
    } catch {
      return '<code class="md-code">' + escapeHtml(item.tex) + '</code>'
    }
  })
}

/** 行内语法（作用在已转义的文本上） */
function inline(s) {
  let t = s
  // 图片（先于链接处理，避免 ![]() 被链接规则吞掉）
  t = t.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, '<img src="$2" alt="$1" class="md-img" />')
  // 链接（仅 http/https）
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer" class="md-a">$1</a>')
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  t = t.replace(/__([^_]+)__/g, '<strong>$1</strong>')
  t = t.replace(/~~([^~]+)~~/g, '<del>$1</del>')
  t = t.replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
  t = t.replace(/(^|[^a-zA-Z0-9_])_([^_\n]+)_(?![a-zA-Z0-9_])/g, '$1<em>$2</em>')
  return t
}

/** 拆分表格行单元格 */
function splitCells(line) {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  return s.split('|').map((c) => c.trim())
}

/** 是否为表格分隔行（如 | --- | :--: |） */
function isTableSep(line) {
  const t = line.trim()
  if (!t.includes('-')) return false
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(t)
}

/** 由分隔行解析对齐方式数组 */
function parseAligns(sep) {
  return splitCells(sep).map((c) => {
    const l = c.startsWith(':')
    const r = c.endsWith(':')
    if (l && r) return 'center'
    if (r) return 'right'
    return 'left'
  })
}

export function renderMarkdown(src) {
  // 先抽出 LaTeX，避免公式被 Markdown 语法破坏
  const { text: withoutMath, math } = extractMath(src)
  let text = escapeHtml(withoutMath)

  // 1) 抽出代码块（带语言标记，做语法高亮）
  // 注意：此时 text 已被 HTML 转义，需先反转义再交给 highlight.js，
  // 否则 hljs 收到的是 &lt; 等实体，高亮会错乱。
  const codeBlocks = []
  text = text.replace(/```([^\n]*)\n?([\s\S]*?)```/g, (_m, lang, code) => {
    const i = codeBlocks.length
    const raw = unescapeHtml(code).replace(/\n$/, '')
    let inner
    try {
      const l = lang ? lang.trim() : ''
      if (l && hljs.getLanguage(l)) {
        inner = hljs.highlight(raw, { language: l }).value
      } else {
        inner = hljs.highlightAuto(raw).value
      }
    } catch {
      inner = escapeHtml(raw)
    }
    // 包一层容器：右上角复制按钮 + 代码块。
    // 复制时由点击处理函数从同容器内的 <pre> 读取纯文本（textContent）。
    codeBlocks.push(
      '<div class="md-code-wrap">' +
        '<button class="md-code-copy" type="button">复制</button>' +
        '<pre class="md-pre"><code class="hljs">' + inner + '</code></pre>' +
      '</div>'
    )
    return '\u0000CB' + i + '\u0000'
  })

  // 2) 抽出行内代码
  const inlineCodes = []
  text = text.replace(/`([^`\n]+)`/g, (_m, code) => {
    const i = inlineCodes.length
    inlineCodes.push('<code class="md-code">' + code + '</code>')
    return '\u0000IC' + i + '\u0000'
  })

  // 3) 逐行解析块级元素
  const lines = text.split('\n')
  let html = ''
  let listType = null
  const closeList = () => {
    if (listType) { html += '</' + listType + '>'; listType = null }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()

    // 代码块占位
    if (/^\u0000CB\d+\u0000$/.test(trimmed)) {
      closeList()
      html += trimmed
      continue
    }

    // 表格：当前行像表格行，且下一行是分隔行
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      closeList()
      const headers = splitCells(line)
      const aligns = parseAligns(lines[i + 1])
      i += 2 // 跳过表头与分隔行
      const rows = []
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitCells(lines[i]))
        i++
      }
      i-- // 回退一行（外层 i++ 会再前进）
      let th = ''
      headers.forEach((c, k) => {
        const al = aligns[k] || 'left'
        th += '<th style="text-align:' + al + '">' + inline(c) + '</th>'
      })
      let tb = ''
      for (const row of rows) {
        let tr = ''
        headers.forEach((_c, k) => {
          const al = aligns[k] || 'left'
          tr += '<td style="text-align:' + al + '">' + inline(row[k] || '') + '</td>'
        })
        tb += '<tr>' + tr + '</tr>'
      }
      html += '<table class="md-table"><thead><tr>' + th + '</tr></thead><tbody>' + tb + '</tbody></table>'
      continue
    }

    // 分割线
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      closeList()
      html += '<hr class="md-hr" />'
      continue
    }

    // 标题
    const h = line.match(/^(#{1,6})\s+(.*)$/)
    if (h) {
      closeList()
      const lv = h[1].length
      html += '<h' + lv + ' class="md-h md-h' + lv + '">' + inline(h[2]) + '</h' + lv + '>'
      continue
    }

    // 引用（支持多层嵌套：>> 表示二级，>>> 三级…）
    const bq = line.match(/^(\s*(?:>\s?)+)(.*)$/)
    if (bq) {
      closeList()
      // 统计 ">" 的个数确定层级
      const level = (bq[1].match(/>/g) || []).length
      let inner = inline(bq[2])
      // 从内到外包裹 blockquote，实现视觉缩进的嵌套
      for (let d = 0; d < level; d++) {
        inner = '<blockquote class="md-quote">' + inner + '</blockquote>'
      }
      html += inner
      continue
    }

    // 无序列表
    const ul = line.match(/^\s*[-*+]\s+(.*)$/)
    if (ul) {
      if (listType !== 'ul') { closeList(); html += '<ul class="md-ul">'; listType = 'ul' }
      html += '<li>' + inline(ul[1]) + '</li>'
      continue
    }

    // 有序列表
    const ol = line.match(/^\s*\d+\.\s+(.*)$/)
    if (ol) {
      if (listType !== 'ol') { closeList(); html += '<ol class="md-ol">'; listType = 'ol' }
      html += '<li>' + inline(ol[1]) + '</li>'
      continue
    }

    // 空行
    if (!trimmed) {
      closeList()
      html += '<div class="md-gap"></div>'
      continue
    }

    // 普通段落
    closeList()
    html += '<p class="md-p">' + inline(line) + '</p>'
  }
  closeList()

  // 4) 还原占位
  html = html.replace(/\u0000CB(\d+)\u0000/g, (_m, i) => codeBlocks[Number(i)])
  html = html.replace(/\u0000IC(\d+)\u0000/g, (_m, i) => inlineCodes[Number(i)])
  // 5) 还原 LaTeX（KaTeX 渲染）
  html = restoreMath(html, math)
  return html
}

export default renderMarkdown