import { readZip } from './Zip.js'

/**
 * 模组 jar 元数据解析（纯函数，不依赖 electron，便于单测）。
 *
 * 支持三种主流格式：
 *   - Fabric:   fabric.mod.json
 *   - Forge/NeoForge: META-INF/mods.toml
 *   - 旧版 Forge: mcmod.info
 */

/** 从 entry 列表中按名字（忽略大小写、统一分隔符）查找 */
export function findEntry(entries, target) {
  const t = target.toLowerCase()
  return entries.find(
    (e) => !e.dir && e.name.replace(/\\/g, '/').toLowerCase() === t
  )
}

/** 简单 TOML 解析：提取 [[mods]] 与 [[dependencies.*]] */
export function parseModsToml(text) {
  const result = { modId: '', version: '', name: '', deps: [] }
  const lines = String(text).split(/\r?\n/)
  let section = ''
  let curDep = null
  const flushDep = () => {
    if (curDep && curDep.modId) result.deps.push(curDep)
    curDep = null
  }
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const sec = line.match(/^\[\[(.+?)\]\]$/)
    if (sec) {
      const name = sec[1]
      if (name === 'mods') {
        flushDep()
        section = 'mods'
      } else if (name.startsWith('dependencies')) {
        flushDep()
        section = 'dependencies'
        curDep = { modId: '', versionRange: '', mandatory: true }
      } else {
        flushDep()
        section = 'other'
      }
      continue
    }
    const kv = line.match(/^([A-Za-z0-9_.\-]+)\s*=\s*(.+?)\s*$/)
    if (!kv) continue
    const key = kv[1]
    const val = kv[2].replace(/^["']|["']$/g, '')
    if (section === 'mods') {
      if (key === 'modId') result.modId = val
      else if (key === 'version') result.version = val
      else if (key === 'displayName') result.name = val
    } else if (section === 'dependencies' && curDep) {
      if (key === 'modId') curDep.modId = val
      else if (key === 'versionRange') curDep.versionRange = val
      else if (key === 'mandatory') curDep.mandatory = val === 'true'
    }
  }
  flushDep()
  result.deps = result.deps.filter((d) => d.modId)
  return result
}

/** 解析单个 jar，返回元数据（或 null 表示无元数据） */
export async function readModMeta(filePath) {
  const entries = await readZip(filePath)

  // 1) Fabric
  const fabric = findEntry(entries, 'fabric.mod.json')
  if (fabric) {
    try {
      const j = JSON.parse(fabric.data.toString('utf8'))
      const deps = Object.entries(j.depends || {}).map(([modId, range]) => ({
        modId,
        versionRange: String(range || ''),
        mandatory: true
      }))
      return {
        loader: 'fabric',
        modId: String(j.id || ''),
        version: String(j.version || ''),
        name: String(j.name || j.id || ''),
        deps
      }
    } catch {
      /* 继续尝试其它格式 */
    }
  }

  // 2) Forge / NeoForge
  const toml = findEntry(entries, 'META-INF/mods.toml')
  if (toml) {
    const parsed = parseModsToml(toml.data.toString('utf8'))
    if (parsed.modId) {
      return {
        loader: 'forge',
        modId: parsed.modId,
        version: parsed.version,
        name: parsed.name || parsed.modId,
        deps: parsed.deps.map((d) => ({
          modId: d.modId,
          versionRange: d.versionRange,
          mandatory: d.mandatory !== false
        }))
      }
    }
  }

  // 3) 旧版 mcmod.info
  const mcmod = findEntry(entries, 'mcmod.info')
  if (mcmod) {
    try {
      let arr = JSON.parse(mcmod.data.toString('utf8'))
      if (arr && arr.modList) arr = arr.modList
      const first = Array.isArray(arr) ? arr[0] : arr
      if (first && first.modid) {
        const deps = (first.requiredMods || []).map((s) => {
          const [modId, range] = String(s).split('@')
          return { modId, versionRange: range || '', mandatory: true }
        })
        return {
          loader: 'forge',
          modId: String(first.modid),
          version: String(first.version || ''),
          name: String(first.name || first.modid),
          deps
        }
      }
    } catch {
      /* 忽略 */
    }
  }

  return null
}

export default { findEntry, parseModsToml, readModMeta }
