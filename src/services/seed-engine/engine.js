import createModule from './cubiomes.js'
import wasmB64 from './cubiomes-b64.js'

function b64ToBytes(b64) {
  const bin = atob(b64)
  const len = bin.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

let _modulePromise = null

/** 初始化 cubiomes wasm 引擎（单例） */
export function loadEngine() {
  if (!_modulePromise) {
    const bytes = b64ToBytes(wasmB64)
    _modulePromise = createModule({
      instantiateWasm(imports, successCallback) {
        WebAssembly.instantiate(bytes, imports).then((result) => {
          successCallback(result.instance)
        })
        return {}
      }
    })
  }
  return _modulePromise
}

export const DIM_CODE = { overworld: 0, nether: -1, end: 1 }

/** 版本字符串 -> MCVersion */
export function versionCode(m, ver) {
  return m.ccall('cube_version', 'number', ['string'], [String(ver)])
}

/** 维度 -> 内部句柄（cubiomes 单例，句柄即维度码） */
export function createContext(m, mc, dimension = 'overworld') {
  return DIM_CODE[dimension] != null ? DIM_CODE[dimension] : 0
}

/** 设置种子：ctx 为维度码，mc 为版本码 */
export function setSeed(m, ctx, seed, mc) {
  let v
  if (typeof seed === 'bigint') v = seed
  else if (typeof seed === 'number') v = BigInt(Math.trunc(seed))
  else {
    const s = String(seed == null ? '' : seed).trim()
    v = /^-?\d+$/.test(s) ? BigInt(s) : BigInt(javaStringHash(s))
  }
  const lo = Number(BigInt.asUintN(32, v))
  const hi = Number(BigInt.asUintN(32, v >> 32n))
  const dim = typeof ctx === 'number' ? ctx : 0
  const version = Number(mc) || m._cube_version_newest()
  m.ccall('cube_init', 'number', ['number', 'number', 'number', 'number'], [hi, lo, version, dim])
  return { hi, lo }
}

function javaStringHash(str) {
  const s = String(str == null ? '' : str)
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return h
}

/** 群系 id */
export function biomeAt(m, ctx, x, y, z) {
  return m.ccall('cube_biome', 'number', ['number', 'number', 'number'], [Math.round(x), Math.round(y), Math.round(z)])
}

/** 出生点 */
export function spawnAt(m) {
  const p = m._malloc(16)
  try {
    m.ccall('cube_spawn', 'number', ['number'], [p])
    return { ok: true, x: m.getValue(p, 'i32'), z: m.getValue(p + 4, 'i32') }
  } finally {
    m._free(p)
  }
}

/** 结构类型名 -> id */
export function structureTypeId(m, name) {
  return m.ccall('cube_structure_id', 'number', ['string'], [String(name)])
}

/** 结构区域大小（区块） */
export function structureRegionSize(m, typeId) {
  const n = m.ccall('cube_region_size', 'number', ['number'], [typeId])
  return n > 0 ? n : 32
}

/** 结构定位（带合法性校验） */
export function structurePos(m, typeId, mc, hi, lo, regionX, regionZ) {
  const out = m._malloc(16)
  try {
    const n = m.ccall('cube_structure_pos', 'number', ['number', 'number', 'number', 'number'], [typeId, regionX, regionZ, out])
    if (!n) return null
    return { x: m.getValue(out, 'i32'), z: m.getValue(out + 4, 'i32') }
  } finally {
    m._free(out)
  }
}

/** 史莱姆区块（Java Random 公式，与游戏一致） */
export function isSlimeChunk(m, hi, lo, chunkX, chunkZ) {
  const seed = (BigInt(hi) << 32n) | (BigInt(lo) & 0xffffffffn)
  const x = BigInt(Math.trunc(chunkX))
  const z = BigInt(Math.trunc(chunkZ))
  let l = seed
  l += x * x * 4987142n + x * 5947611n
  l += z * z * 4392871n + z * 78271111n
  // java.util.Random 48 位 LCG，nextInt(10)===0
  let s = (l ^ 0x5DEECE66Dn) & ((1n << 48n) - 1n)
  s = (s * 0x5DEECE66Dn + 0xBn) & ((1n << 48n) - 1n)
  const bits = Number(s >> 17n) // next(31)
  let val
  let b = bits
  val = b % 10
  return val === 0
}

export function destroyContext() { /* cubiomes 单例，无操作 */ }
