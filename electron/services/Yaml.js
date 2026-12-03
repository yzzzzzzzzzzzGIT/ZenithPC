/**
 * 极简 YAML 解析器
 *
 * 只覆盖主题文件所需的子集：
 *  - 嵌套映射（按缩进）
 *  - 标量：字符串（单/双引号）、布尔、null、数字
 *  - 行内数组 [a, b, c]
 *  - 块序列 - item
 *  - 注释 #
 *
 * 之所以不引入 js-yaml，是为了让便携版打包零额外依赖、体积更小。
 * 特别注意：YAML 规范里 `#` 前必须有空白才算注释，因此 `accent: #4C8BF5`
 * 按规范会被当成注释；这里对「纯十六进制颜色」做了特例兼容，方便手写主题。
 */

/** 去掉行尾注释（保留引号内以及纯色值里的 #） */
function stripComment(line) {
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '\\' && inDouble) {
      i++
      continue
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble
    } else if (ch === '#' && !inSingle && !inDouble) {
      const atStart = i === 0
      const afterSpace = i > 0 && /\s/.test(line[i - 1])
      if (atStart || afterSpace) {
        const rest = line.slice(i).trim()
        // 特例：#RRGGBB / #RGB / #RRGGBBAA 视为颜色值而非注释
        if (/^#[0-9A-Fa-f]{3,8}$/.test(rest)) continue
        return line.slice(0, i)
      }
    }
  }
  return line
}

function unescapeDouble(s) {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
}

function splitInline(inner) {
  const parts = []
  let cur = ''
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    if (ch === ',' && !inSingle && !inDouble) {
      parts.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  if (cur.trim() !== '') parts.push(cur)
  return parts
}

export function parseScalar(raw) {
  const s = String(raw == null ? '' : raw).trim()
  if (s === '') return ''
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') return unescapeDouble(s.slice(1, -1))
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") return s.slice(1, -1).replace(/''/g, "'")
  const low = s.toLowerCase()
  if (low === 'true' || low === 'yes' || low === 'on') return true
  if (low === 'false' || low === 'no' || low === 'off') return false
  if (low === 'null' || low === '~') return null
  if (/^[+-]?\d+$/.test(s)) return parseInt(s, 10)
  if (/^[+-]?(\d+\.\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return parseFloat(s)
  if (s[0] === '[' && s[s.length - 1] === ']') {
    const inner = s.slice(1, -1).trim()
    if (!inner) return []
    return splitInline(inner).map((x) => parseScalar(x))
  }
  return s
}

/**
 * 解析 YAML 文本为普通对象
 * @param {string} text
 * @returns {object}
 */
export function parseYaml(text) {
  const rawLines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n')
  const lines = []
  for (const raw of rawLines) {
    const cleaned = stripComment(raw)
    if (!cleaned.trim()) continue
    if (cleaned.trim() === '---' || cleaned.trim() === '...') continue
    const indent = cleaned.match(/^ */)[0].length
    lines.push({ indent, content: cleaned.trim() })
  }

  let index = 0

  function parseBlock(minIndent) {
    if (index >= lines.length) return null
    const first = lines[index]
    if (first.indent < minIndent) return null
    if (first.content.startsWith('- ') || first.content === '-') return parseList(first.indent)
    return parseMap(first.indent)
  }

  function parseMap(indent) {
    const obj = {}
    while (index < lines.length) {
      const line = lines[index]
      if (line.indent < indent) break
      if (line.indent > indent) {
        // 孤立的更深缩进（无父键），跳过
        index++
        continue
      }
      if (line.content.startsWith('- ') || line.content === '-') break
      const colon = line.content.indexOf(':')
      if (colon === -1) {
        index++
        continue
      }
      const key = line.content.slice(0, colon).trim()
      const rest = line.content.slice(colon + 1).trim()
      index++
      if (rest === '') {
        if (index < lines.length && lines[index].indent > indent) {
          obj[key] = parseBlock(indent + 1)
        } else {
          obj[key] = null
        }
      } else {
        obj[key] = parseScalar(rest)
      }
    }
    return obj
  }

  function parseList(indent) {
    const arr = []
    while (index < lines.length) {
      const line = lines[index]
      if (line.indent < indent) break
      if (!(line.content.startsWith('- ') || line.content === '-')) break
      const rest = line.content === '-' ? '' : line.content.slice(2).trim()
      index++
      if (rest === '') {
        arr.push(index < lines.length && lines[index].indent > indent ? parseBlock(indent + 1) : null)
        continue
      }
      const colon = rest.indexOf(':')
      const looksLikeMap = colon > 0 && !/^["'].*["']$/.test(rest)
      if (looksLikeMap) {
        const item = {}
        item[rest.slice(0, colon).trim()] = parseScalar(rest.slice(colon + 1).trim())
        if (index < lines.length && lines[index].indent > indent) {
          Object.assign(item, parseMap(lines[index].indent))
        }
        arr.push(item)
      } else {
        arr.push(parseScalar(rest))
      }
    }
    return arr
  }

  const result = parseBlock(0)
  return result && typeof result === 'object' ? result : {}
}

export default parseYaml
