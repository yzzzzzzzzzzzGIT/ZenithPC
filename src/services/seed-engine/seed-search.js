import {
  loadEngine,
  versionCode,
  createContext,
  setSeed,
  biomeAt,
  spawnAt,
  structurePos,
  structureRegionSize,
  structureTypeId
} from './engine.js'

/**
 * 智能种子搜索（Seed Search）
 *
 * 给定「想要的群系 / 结构 / 搜索半径 / 命中数量」，从起始种子开始
 * 遍历并逐个用 cubiomes 判定，返回满足条件的种子列表。
 *
 * 与种子地图（正查：种子→地图）相反，这是「反查：条件→种子」。
 */

/** 采样群系的环形坐标（中心 + 若干圈，避免只查出生点） */
function samplePoints(radius, rings = 2, perRing = 8) {
  const pts = [{ x: 0, z: 0 }]
  for (let r = 1; r <= rings; r++) {
    const rr = Math.round((radius / (rings + 1)) * r)
    for (let i = 0; i < perRing; i++) {
      const a = (Math.PI * 2 * i) / perRing
      pts.push({ x: Math.round(Math.cos(a) * rr), z: Math.round(Math.sin(a) * rr) })
    }
  }
  return pts
}

/** 检查一个种子是否满足所有条件 */
function checkSeed(m, ctx, mc, hi, lo, cond) {
  const { biomes = [], structures = [], radius = 2000 } = cond

  // 1) 群系：在采样点中找出所有目标群系
  if (biomes.length) {
    const wanted = new Set(biomes)
    const found = new Set()
    for (const p of samplePoints(radius, 2, 8)) {
      const id = biomeAt(m, ctx, p.x, 64, p.z)
      if (wanted.has(id)) found.add(id)
    }
    // 所有目标群系都要出现
    for (const b of wanted) if (!found.has(b)) return null
  }

  // 2) 结构：在半径内的区域里查找每个目标结构
  const structureHits = {}
  if (structures.length) {
    for (const engName of structures) {
      const typeId = structureTypeId(m, engName)
      if (typeId < 0) continue
      const spacing = structureRegionSize(m, typeId, mc) || 32
      const regR = Math.ceil(radius / 16 / spacing) + 1
      let hit = null
      for (let rz = -regR; rz <= regR && !hit; rz++) {
        for (let rx = -regR; rx <= regR && !hit; rx++) {
          const p = structurePos(m, typeId, mc, hi, lo, rx, rz)
          if (p) {
            const dist = Math.hypot(p.x, p.z)
            if (dist <= radius) hit = { x: p.x, z: p.z, dist: Math.round(dist) }
          }
        }
      }
      if (!hit) return null // 缺任一结构即淘汰
      structureHits[engName] = hit
    }
  }

  // 3) 出生点
  let spawn = { x: 0, z: 0 }
  const sp = spawnAt(m)
  if (sp && sp.ok) spawn = { x: sp.x, z: sp.z }

  return { spawn, structures: structureHits }
}

/**
 * 搜索种子。
 *
 * @param {object} options
 * @param {number} options.startSeed   起始种子（默认 0）
 * @param {number} options.gameVersion MC 版本字符串
 * @param {string[]} options.biomes    目标群系 id（数字）数组
 * @param {string[]} options.structures 目标结构引擎名数组（如 'village'）
 * @param {number} options.radius      搜索半径（方块）
 * @param {number} options.count       命中数量上限
 * @param {number} options.maxScan     最多扫描多少种子（防止无限跑）
 * @param {function} options.onProgress 进度回调 ({ scanned, found, total })
 * @param {function} options.onResult   每命中一个回调
 * @param {{aborted:boolean}} options.control 中断控制
 */
export async function searchSeeds(options = {}) {
  const {
    startSeed = 0,
    gameVersion = '',
    biomes = [],
    structures = [],
    radius = 2000,
    count = 5,
    maxScan = 200000,
    onProgress = () => {},
    onResult = () => {},
    control = { aborted: false }
  } = options

  const m = await loadEngine()
  const mc = versionCode(m, gameVersion)
  const ctx = createContext(m, mc, 'overworld')

  const results = []
  let scanned = 0
  const BATCH = 200

  for (let base = startSeed; scanned < maxScan && results.length < count; base += BATCH) {
    for (let i = 0; i < BATCH; i++) {
      if (control.aborted) return { results, scanned, aborted: true }
      if (results.length >= count) break
      if (scanned >= maxScan) break
      const seed = base + i
      scanned++
      try {
        const { hi, lo } = setSeed(m, ctx, seed, mc)
        const hit = checkSeed(m, ctx, mc, hi, lo, { biomes, structures, radius })
        if (hit) {
          const item = { seed, ...hit }
          results.push(item)
          onResult(item)
        }
      } catch {
        /* 单种子失败忽略 */
      }
    }
    // 每批让出主线程，避免界面卡死
    await new Promise((r) => setTimeout(r, 0))
    onProgress({ scanned, found: results.length, total: count })
  }

  return { results, scanned, aborted: false }
}
