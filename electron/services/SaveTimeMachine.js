import fs from 'fs/promises'
import fsSync from 'fs'
import path from 'path'
import zlib from 'zlib'
import crypto from 'crypto'
import { GamePaths } from './GamePaths.js'
import { readZip, writeZip } from './Zip.js'

/**
 * 存档时光机（SaveTimeMachine）
 *
 * 目标：为每个存档建立自动时间轴快照，误删 / 崩坏时可回滚。
 *
 * 数据布局：
 *   <LauncherRoot>/timemachine/
 *     index.json                    所有快照的索引
 *     <instanceId>/<worldName>/
 *       <stamp>.zip                 快照文件
 *       <stamp>.meta.json           该快照的元信息（截图、大小、玩家状态）
 *
 * 关键特性：
 *  - 只备份 level.dat / region / playerdata / data 等核心文件，跳过 session.lock
 *  - 自动快照：启动前若当前存档比上次快照更新，则自动建快照
 *  - 保留策略：每个存档最多 20 个快照，超出则删最旧的
 */

const KEEP_MAX = 20
const MIN_INTERVAL_MS = 30 * 60 * 1000 // 同一存档 30 分钟内不重复自动快照
const CORE_ENTRIES = ['level.dat', 'level.dat_old', 'region', 'DIM-1', 'DIM1', 'playerdata', 'data', 'datapacks', 'icon.png']

/* ==================== NBT 解析（读取 level.dat） ==================== */

const TAG = {
  END: 0, BYTE: 1, SHORT: 2, INT: 3, LONG: 4, FLOAT: 5, DOUBLE: 6,
  BYTE_ARRAY: 7, STRING: 8, LIST: 9, COMPOUND: 10, INT_ARRAY: 11, LONG_ARRAY: 12
}

class NbtReader {
  constructor(buf) { this.buf = buf; this.pos = 0 }
  u8() { return this.buf.readUInt8(this.pos++) }
  i8() { return this.buf.readInt8(this.pos++) }
  i16() { const v = this.buf.readInt16BE(this.pos); this.pos += 2; return v }
  u16() { const v = this.buf.readUInt16BE(this.pos); this.pos += 2; return v }
  i32() { const v = this.buf.readInt32BE(this.pos); this.pos += 4; return v }
  i64() { const v = this.buf.readBigInt64BE(this.pos); this.pos += 8; return Number(v) }
  f32() { const v = this.buf.readFloatBE(this.pos); this.pos += 4; return v }
  f64() { const v = this.buf.readDoubleBE(this.pos); this.pos += 8; return v }
  str() { const len = this.u16(); const s = this.buf.toString('utf8', this.pos, this.pos + len); this.pos += len; return s }
  bytes(len) { const b = this.buf.subarray(this.pos, this.pos + len); this.pos += len; return Buffer.from(b) }
}

function readNbtPayload(r, type) {
  switch (type) {
    case TAG.BYTE: return r.i8()
    case TAG.SHORT: return r.i16()
    case TAG.INT: return r.i32()
    case TAG.LONG: return r.i64()
    case TAG.FLOAT: return r.f32()
    case TAG.DOUBLE: return r.f64()
    case TAG.BYTE_ARRAY: return r.bytes(r.i32())
    case TAG.STRING: return r.str()
    case TAG.LIST: {
      const itemType = r.u8()
      const len = r.i32()
      const out = []
      for (let i = 0; i < len; i++) out.push(readNbtPayload(r, itemType))
      return out
    }
    case TAG.COMPOUND: {
      const out = {}
      for (;;) {
        const t = r.u8()
        if (t === TAG.END) break
        const name = r.str()
        out[name] = readNbtPayload(r, t)
      }
      return out
    }
    case TAG.INT_ARRAY: {
      const len = r.i32()
      const out = []
      for (let i = 0; i < len; i++) out.push(r.i32())
      return out
    }
    case TAG.LONG_ARRAY: {
      const len = r.i32()
      const out = []
      for (let i = 0; i < len; i++) out.push(r.i64())
      return out
    }
    default:
      throw new Error('Unknown NBT tag: ' + type)
  }
}

function parseNbt(buf) {
  const r = new NbtReader(buf)
  const type = r.u8()
  if (type !== TAG.COMPOUND) throw new Error('NBT root is not Compound')
  r.str()
  return readNbtPayload(r, TAG.COMPOUND)
}

/* ==================== 存档元信息读取 ==================== */

/**
 * 读取存档基础信息（level.dat），返回玩家名、游戏模式、游戏时长、版本等。
 * 失败时返回 null，不抛错。
 */
async function readSaveMeta(worldDir) {
  try {
    const levelDat = path.join(worldDir, 'level.dat')
    const gz = await fs.readFile(levelDat)
    const raw = zlib.gunzipSync(gz)
    const nbt = parseNbt(raw)
    const data = nbt?.Data || {}
    const player = data?.Player || {}
    return {
      levelName: String(data?.LevelName || ''),
      gameMode: Number(data?.GameType ?? 0),
      hardcore: !!data?.hardcore,
      lastPlayed: Number(data?.LastPlayed || 0),
      version: data?.Version?.Name ? String(data.Version.Name) : '',
      dayTime: Number(data?.DayTime || 0),
      playerName: String(player?.bukkit?.lastKnownName || ''),
      playerHealth: Number(player?.Health ?? 20),
      playerDimension: String(player?.Dimension || '')
    }
  } catch {
    return null
  }
}

/** 读取存档 icon.png 并转为 base64（用于时间轴缩略图） */
async function readSaveIcon(worldDir) {
  try {
    const iconPath = path.join(worldDir, 'icon.png')
    const buf = await fs.readFile(iconPath)
    if (buf.length < 100 || buf.length > 512 * 1024) return ''
    return 'data:image/png;base64,' + buf.toString('base64')
  } catch {
    return ''
  }
}

/* ==================== 快照管理 ==================== */

export class SaveTimeMachine {
  static get Root() {
    return path.join(GamePaths.LauncherRoot, 'timemachine')
  }

  static get IndexPath() {
    return path.join(SaveTimeMachine.Root, 'index.json')
  }

  static worldDirFor(instanceId, worldName) {
    return path.join(GamePaths.GameDirFor(instanceId), 'saves', worldName)
  }

  static snapshotDirFor(instanceId, worldName) {
    const safe = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '_')
    return path.join(SaveTimeMachine.Root, safe(instanceId || 'default'), safe(worldName))
  }

  static async ensureDir(dir) {
    await fs.mkdir(dir, { recursive: true })
  }

  static async readIndex() {
    try {
      const raw = await fs.readFile(SaveTimeMachine.IndexPath, 'utf8')
      const j = JSON.parse(raw)
      return Array.isArray(j) ? j : []
    } catch {
      return []
    }
  }

  static async writeIndex(list) {
    await SaveTimeMachine.ensureDir(SaveTimeMachine.Root)
    await fs.writeFile(SaveTimeMachine.IndexPath, JSON.stringify(list, null, 2), 'utf8')
  }

  /**
   * 列出某实例的全部存档（含最近快照数）。
   */
  static async listWorlds(instanceId = '') {
    const savesDir = path.join(GamePaths.GameDirFor(instanceId), 'saves')
    let names = []
    try {
      const entries = await fs.readdir(savesDir, { withFileTypes: true })
      names = entries.filter((e) => e.isDirectory()).map((e) => e.name)
    } catch {
      return []
    }

    const index = await SaveTimeMachine.readIndex()
    const result = []
    for (const name of names) {
      const worldDir = path.join(savesDir, name)
      const meta = await readSaveMeta(worldDir)
      const icon = await readSaveIcon(worldDir)
      let sizeBytes = 0
      let lastModify = 0
      try {
        const st = await fs.stat(worldDir)
        lastModify = st.mtimeMs
        const walk = async (dir) => {
          const list = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
          for (const e of list) {
            const full = path.join(dir, e.name)
            if (e.isDirectory()) await walk(full)
            else {
              const st2 = await fs.stat(full).catch(() => null)
              if (st2) sizeBytes += st2.size
            }
          }
        }
        await walk(worldDir)
      } catch { /* 忽略 */ }

      const snaps = index.filter((s) => s.instanceId === (instanceId || '') && s.worldName === name)
      result.push({
        name,
        dir: worldDir,
        meta,
        icon,
        size: sizeBytes,
        lastModified: lastModify,
        snapshotCount: snaps.length,
        lastSnapshotAt: snaps.length ? Math.max(...snaps.map((s) => s.created)) : 0
      })
    }
    return result.sort((a, b) => b.lastModified - a.lastModified)
  }

  /**
   * 列出某存档的全部快照（新 → 旧）。
   */
  static async listSnapshots(instanceId, worldName) {
    const index = await SaveTimeMachine.readIndex()
    return index
      .filter((s) => s.instanceId === (instanceId || '') && s.worldName === worldName)
      .sort((a, b) => b.created - a.created)
  }

  /**
   * 创建快照。
   * @param {string} instanceId
   * @param {string} worldName
   * @param {'auto'|'manual'} trigger
   * @param {(msg:string)=>void} [onProgress]
   */
  static async snapshot(instanceId, worldName, trigger = 'manual', onProgress = () => {}) {
    if (!worldName) throw new Error('缺少存档名')
    const worldDir = SaveTimeMachine.worldDirFor(instanceId, worldName)
    const st = await fs.stat(worldDir).catch(() => null)
    if (!st || !st.isDirectory()) throw new Error('存档目录不存在：' + worldName)

    onProgress('正在收集存档文件…')
    const files = []
    for (const entry of CORE_ENTRIES) {
      const full = path.join(worldDir, entry)
      const s = await fs.stat(full).catch(() => null)
      if (!s) continue
      if (s.isDirectory()) {
        await collectFiles(full, entry, files)
      } else {
        const buf = await fs.readFile(full).catch(() => null)
        if (buf) files.push({ name: entry, data: buf })
      }
    }
    if (!files.length) throw new Error('存档目录为空，无法创建快照')

    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const snapDir = SaveTimeMachine.snapshotDirFor(instanceId, worldName)
    await SaveTimeMachine.ensureDir(snapDir)
    const zipPath = path.join(snapDir, stamp + '.zip')

    onProgress('正在打包快照…')
    await writeZip(zipPath, files)
    const zipSize = (await fs.stat(zipPath)).size

    const meta = await readSaveMeta(worldDir)
    const icon = await readSaveIcon(worldDir)

    const entry = {
      id: `${instanceId || 'default'}_${worldName}_${stamp}`,
      instanceId: instanceId || '',
      worldName,
      file: zipPath,
      size: zipSize,
      files: files.length,
      created: Date.now(),
      trigger,
      meta: meta || {},
      icon
    }

    const index = await SaveTimeMachine.readIndex()
    index.push(entry)
    await SaveTimeMachine.writeIndex(index)

    // 保留策略：超过上限删最旧的
    const sameWorld = index
      .filter((s) => s.instanceId === entry.instanceId && s.worldName === entry.worldName)
      .sort((a, b) => b.created - a.created)
    if (sameWorld.length > KEEP_MAX) {
      const toRemove = sameWorld.slice(KEEP_MAX)
      for (const old of toRemove) {
        try { await fs.rm(old.file, { force: true }) } catch { /* 忽略 */ }
      }
      const keepIds = new Set(sameWorld.slice(0, KEEP_MAX).map((s) => s.id))
      const nextIndex = index.filter(
        (s) => s.instanceId !== entry.instanceId || s.worldName !== entry.worldName || keepIds.has(s.id)
      )
      await SaveTimeMachine.writeIndex(nextIndex)
    }

    onProgress('快照已创建')
    return entry
  }

  /**
   * 启动前自动快照：若距离上次快照超过 MIN_INTERVAL_MS 且存档有变化，才创建。
   */
  static async autoSnapshot(instanceId, worldName) {
    const worldDir = SaveTimeMachine.worldDirFor(instanceId, worldName)
    const st = await fs.stat(worldDir).catch(() => null)
    if (!st) return null

    const index = await SaveTimeMachine.readIndex()
    const last = index
      .filter((s) => s.instanceId === (instanceId || '') && s.worldName === worldName)
      .sort((a, b) => b.created - a.created)[0]

    if (last) {
      // 30 分钟内不重复快照
      if (Date.now() - last.created < MIN_INTERVAL_MS) return null
      // 存档修改时间不晚于上次快照 → 无变化
      if (st.mtimeMs <= last.created) return null
    }

    try {
      return await SaveTimeMachine.snapshot(instanceId, worldName, 'auto')
    } catch {
      return null
    }
  }

  /**
   * 回滚到指定快照（先自动给当前存档打一个 safety 快照，防止回滚后又反悔）。
   */
  static async restore(snapshotId, onProgress = () => {}) {
    const index = await SaveTimeMachine.readIndex()
    const snap = index.find((s) => s.id === snapshotId)
    if (!snap) throw new Error('找不到该快照')

    const worldDir = SaveTimeMachine.worldDirFor(snap.instanceId, snap.worldName)

    // 回滚前先给当前存档打个安全快照
    onProgress('正在保护当前存档…')
    try {
      await SaveTimeMachine.snapshot(snap.instanceId, snap.worldName, 'pre-restore')
    } catch { /* 存档可能已损坏，允许继续 */ }

    onProgress('正在解压快照…')
    const entries = await readZip(snap.file)

    // 只替换 core entries，保留其他用户自建文件
    for (const entry of CORE_ENTRIES) {
      const full = path.join(worldDir, entry)
      try {
        await fs.rm(full, { recursive: true, force: true })
      } catch { /* 忽略 */ }
    }

    for (const e of entries) {
      if (e.dir) continue
      const dest = path.join(worldDir, e.name)
      const rel = path.relative(worldDir, dest)
      if (rel.startsWith('..') || path.isAbsolute(rel)) continue
      await fs.mkdir(path.dirname(dest), { recursive: true })
      await fs.writeFile(dest, e.data)
    }

    onProgress('已回滚到该快照')
    return { success: true, worldName: snap.worldName, instanceId: snap.instanceId }
  }

  /** 删除快照 */
  static async remove(snapshotId) {
    const index = await SaveTimeMachine.readIndex()
    const snap = index.find((s) => s.id === snapshotId)
    if (snap) {
      try { await fs.rm(snap.file, { force: true }) } catch { /* 忽略 */ }
    }
    await SaveTimeMachine.writeIndex(index.filter((s) => s.id !== snapshotId))
    return { success: true }
  }
}

async function collectFiles(dir, prefix, out) {
  let entries = []
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    if (e.name === 'session.lock') continue
    const full = path.join(dir, e.name)
    const rel = prefix ? `${prefix}/${e.name}` : e.name
    if (e.isDirectory()) {
      await collectFiles(full, rel, out)
    } else {
      try {
        const data = await fs.readFile(full)
        out.push({ name: rel, data })
      } catch { /* 忽略 */ }
    }
  }
}

export default SaveTimeMachine
