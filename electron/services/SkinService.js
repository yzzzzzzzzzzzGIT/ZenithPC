import path from 'path'
import fs from 'fs/promises'
import fsSync from 'fs'
import { GamePaths } from './GamePaths.js'

/**
 * 皮肤服务
 *  - 在线皮肤库（LittleSkin / Blessing Skin 协议）
 *  - 离线皮肤导入、随机 Steve / Alex
 *  - 本地皮肤库管理
 *
 * LittleSkin 数据链（已实测）：
 *   列表   GET /skinlib/list?filter=skin&sort=time&page=1&perPage=24   -> JSON
 *   元数据 GET /texture/{tid}   (需 Referer: https://littleskin.cn/skinlib) -> JSON（含 hash）
 *   原图   GET /textures/{hash} -> image/png
 */
const HOSTS = ['https://littleskin.cn']

/** 离线皮肤兜底来源（均为直链 PNG） */
const OFFLINE_SOURCES = {
  classic: [
    'https://mc-heads.net/skin/Steve',
    'https://minotar.net/skin/Steve',
    'https://crafatar.com/skins/8667ba71b85a4004af54457a9734eed7'
  ],
  slim: [
    'https://mc-heads.net/skin/Alex',
    'https://minotar.net/skin/Alex',
    'https://crafatar.com/skins/ec561538f3fd461daff5086b22154bce'
  ]
}

export class SkinService {
  /* ================= 目录 ================= */

  static get SkinsDir() {
    return path.join(GamePaths.LauncherRoot, 'skins')
  }

  static get OfflineDir() {
    return path.join(this.SkinsDir, 'offline')
  }

  static get LibraryDir() {
    return path.join(this.SkinsDir, 'library')
  }

  static ensureDirs() {
    for (const dir of [this.SkinsDir, this.OfflineDir, this.LibraryDir]) {
      try {
        fsSync.mkdirSync(dir, { recursive: true })
      } catch {
        /* 忽略 */
      }
    }
  }

  /* ================= HTTP 辅助 ================= */

  static _headers(extra = {}) {
    return {
      'User-Agent': 'ZenithPC/1.0 (+https://littleskin.cn)',
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: 'https://littleskin.cn/skinlib',
      ...extra
    }
  }

  /* ================= 在线皮肤库 ================= */

  /**
   * 皮肤库列表
   * @param {{filter?:string,sort?:string,page?:number,perPage?:number,keyword?:string}} opts
   */
  static async listSkins({ filter = 'skin', sort = 'time', page = 1, perPage = 24, keyword = '' } = {}) {
    const params = new URLSearchParams({
      filter: String(filter || 'skin'),
      sort: String(sort || 'time'),
      page: String(Math.max(1, Number(page) || 1)),
      perPage: String(Math.min(50, Math.max(4, Number(perPage) || 24)))
    })
    // Blessing Skin / LittleSkin 支持 keyword 关键词检索
    const kw = String(keyword || '').trim()
    if (kw) params.set('keyword', kw)

    let lastError = null
    for (const host of HOSTS) {
      try {
        const res = await fetch(`${host}/skinlib/list?${params.toString()}`, {
          headers: this._headers()
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const json = await res.json()
        const items = (json.data || []).map((it) => ({
          tid: it.tid,
          name: it.name || `#${it.tid}`,
          model: it.type === 'alex' ? 'slim' : 'classic',
          type: it.type || 'steve',
          uploader: it.uploader,
          nickname: it.nickname || '',
          likes: it.likes || 0,
          hd: !!it.hd,
          public: it.public !== false
        }))
        const from = Number(json.from) || 0
        const to = Number(json.to) || 0
        return {
          page: Number(json.current_page) || page,
          perPage: Number(json.per_page) || perPage,
          from,
          to,
          total: to || items.length,
          hasNext: !!json.next_page_url,
          hasPrev: !!json.prev_page_url,
          items
        }
      } catch (err) {
        lastError = err
      }
    }
    throw lastError || new Error('皮肤库加载失败')
  }

  /** 纹理元数据（含 hash，用于拼出原图地址） */
  static async getTextureMeta(tid) {
    let lastError = null
    for (const host of HOSTS) {
      try {
        const res = await fetch(`${host}/texture/${encodeURIComponent(tid)}`, {
          headers: this._headers()
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const json = await res.json()
        return {
          tid: json.tid,
          name: json.name,
          model: json.type === 'alex' ? 'slim' : 'classic',
          type: json.type,
          hash: json.hash,
          size: json.size,
          hd: !!json.hd,
          likes: json.likes || 0,
          uploader: json.uploader,
          uploadAt: json.upload_at,
          protected: !!json.protected,
          url: json.hash ? `${host}/textures/${json.hash}` : ''
        }
      } catch (err) {
        lastError = err
      }
    }
    throw lastError || new Error('无法获取皮肤信息')
  }

  /** 解析 tid -> 原图直链 */
  static async resolveSkinUrl(tid) {
    const meta = await this.getTextureMeta(tid)
    if (!meta.url) throw new Error('该皮肤未提供可用的纹理地址')
    return meta.url
  }

  /** 把在线皮肤下载到本地皮肤库 */
  static async downloadSkin(tid, { name = '' } = {}) {
    this.ensureDirs()
    const meta = await this.getTextureMeta(tid)
    if (!meta.url) throw new Error('该皮肤未提供可用的纹理地址')

    const safeName = sanitize(name || meta.name || `skin-${tid}`)
    const dest = path.join(this.LibraryDir, `${safeName}-${tid}.png`)
    await this.fetchToFile(meta.url, dest, this._headers())
    return { path: dest, name: meta.name || safeName, model: meta.model, tid, url: meta.url }
  }

  /* ================= 离线皮肤 ================= */

  /** 随机 Steve / Alex 皮肤（下载到本地） */
  static async randomOfflineSkin(model = 'classic') {
    this.ensureDirs()
    const key = model === 'slim' ? 'slim' : 'classic'
    const sources = OFFLINE_SOURCES[key]

    let lastError = null
    for (const url of sources) {
      try {
        const dest = path.join(this.OfflineDir, `random-${key}.png`)
        await this.fetchToFile(url, dest, { 'User-Agent': 'ZenithPC/1.0' })
        return { path: dest, model: key, url, name: key === 'slim' ? 'Alex' : 'Steve' }
      } catch (err) {
        lastError = err
      }
    }
    throw lastError || new Error('随机皮肤下载失败，请检查网络')
  }

  /** 导入本地皮肤文件 */
  static async importSkin(filePath, model = 'classic') {
    this.ensureDirs()
    const src = String(filePath || '')
    if (!src || !fsSync.existsSync(src)) throw new Error('皮肤文件不存在')

    const ext = path.extname(src).toLowerCase() || '.png'
    if (!['.png', '.jpg', '.jpeg'].includes(ext)) {
      throw new Error('仅支持 PNG / JPG 格式的皮肤文件')
    }

    const base = sanitize(path.basename(src, ext))
    const dest = path.join(this.LibraryDir, `${base}-${Date.now()}${ext}`)
    await fs.copyFile(src, dest)

    return {
      path: dest,
      model: model === 'slim' ? 'slim' : 'classic',
      name: path.basename(src),
      url: ''
    }
  }

  /** 列出本地皮肤库 */
  static async listLocalSkins() {
    this.ensureDirs()
    const result = []
    for (const dir of [this.LibraryDir, this.OfflineDir]) {
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
      for (const entry of entries) {
        if (!entry.isFile()) continue
        if (!/\.(png|jpg|jpeg)$/i.test(entry.name)) continue
        const full = path.join(dir, entry.name)
        const stat = await fs.stat(full).catch(() => null)
        result.push({
          path: full,
          name: entry.name,
          size: stat?.size || 0,
          mtime: stat?.mtimeMs || 0,
          model: /alex|slim/i.test(entry.name) ? 'slim' : 'classic'
        })
      }
    }
    return result.sort((a, b) => b.mtime - a.mtime)
  }

  /** 删除本地皮肤 */
  static async removeLocalSkin(filePath) {
    const full = String(filePath || '')
    if (!full) return false
    if (!full.startsWith(this.SkinsDir)) return false
    await fs.rm(full, { force: true }).catch(() => {})
    return true
  }

  /* ================= 工具 ================= */

  static async fetchToFile(url, dest, headers = {}) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`)
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 64) throw new Error('下载到的皮肤文件无效')
    await fs.mkdir(path.dirname(dest), { recursive: true })
    await fs.writeFile(dest, buf)
    return dest
  }
}

function sanitize(name) {
  return String(name || 'skin')
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 60) || 'skin'
}

export default SkinService
