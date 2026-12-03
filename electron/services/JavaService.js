import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs/promises'
import fsSync from 'fs'
import { GamePaths } from './GamePaths.js'
import DownloadService from './DownloadService.js'

const IS_WINDOWS = process.platform === 'win32'

/** 从版本字符串中解析主版本号（兼容 1.8.0_401 与 17.0.8） */
export function parseMajorVersion(versionText) {
  const text = String(versionText || '')
  const modern = text.match(/\b(?:version\s+)?["']?(\d+)(?:\.(\d+))?/)
  if (!modern) return 0
  let major = parseInt(modern[1], 10) || 0
  // 1.8 / 1.7 这种老格式
  if (major === 1 && modern[2]) major = parseInt(modern[2], 10) || 0
  return major
}

/** 比较两个版本号文本（17.0.9 > 17.0.8 > 1.8.0_401），返回 -1 / 0 / 1 */
export function compareVersionText(a, b) {
  const norm = (v) =>
    String(v || '')
      .replace(/^[^\d]*/, '')
      .split(/[._+-]/)
      .map((x) => parseInt(x, 10) || 0)
  const pa = norm(a)
  const pb = norm(b)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  return 0
}

/**
 * 根据版本 JSON 与版本 id 推断所需的 Java 主版本。
 *
 * 规则：
 *  - 版本 JSON 明确给出 javaVersion.majorVersion 时直接用（新版本都有）。
 *  - 老版本（1.0~1.16.5）没有该字段，必须用 Java 8：
 *    launchwrapper / URLClassLoader 在 Java 9+ 会直接崩
 *    （ClassCastException: AppClassLoader cannot be cast to URLClassLoader）。
 *  - 1.17~1.20.4 用 Java 17；1.20.5+ 用 Java 21。
 */
export function requiredJavaFor(vjson, versionId = '') {
  const explicit = Number(vjson?.javaVersion?.majorVersion)
  if (Number.isFinite(explicit) && explicit > 0) return explicit

  // 从 id 解析游戏版本号（去掉加载器前缀/后缀）
  let ver = String(vjson?.inheritsFrom || versionId || '')
  const m = ver.match(/(\d+)\.(\d+)(?:\.(\d+))?/)
  if (!m) return 8
  const major = Number(m[1])
  const minor = Number(m[2])
  const patch = Number(m[3] || 0)

  // 1.x 系列
  if (major === 1) {
    if (minor <= 16) return 8
    if (minor === 17) return 16
    if (minor <= 20 && !(minor === 20 && patch >= 5)) return 17
    return 21
  }
  // 26.x 及以后（新命名）
  return 21
}

/**
 * 探测 Java 运行时，并在缺失时自动下载安装（PCL 风格）
 */
export class JavaService {
  static downloader = null

  static _dl() {
    if (!this.downloader) this.downloader = new DownloadService(null, GamePaths.DownloadThreads)
    return this.downloader
  }

  /** 候选 Java 可执行文件名（Windows 上 java.exe / javaw.exe） */
  static isJavaExeName(name) {
    return /^javaw?\.exe$/i.test(String(name || ''))
  }

  static async detectAll() {
    const candidates = new Set()

    // JAVA_HOME
    const javaHome = process.env.JAVA_HOME
    if (javaHome) {
      candidates.add(path.join(javaHome, 'bin', 'java.exe'))
      candidates.add(path.join(javaHome, 'bin', 'javaw.exe'))
    }

    // PATH（包含各启动器 / SDKMAN / Scoop 的 shim 目录）
    const pathVar = process.env.PATH || ''
    for (const dir of pathVar.split(path.delimiter)) {
      if (!dir) continue
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
        for (const e of entries) {
          if (e.isFile() && this.isJavaExeName(e.name)) candidates.add(path.join(dir, e.name))
        }
      } catch {
        /* 忽略非法路径 */
      }
    }

    // 常见安装目录 + 启动器自带运行时 + 各启动器缓存目录 + 官方启动器运行时
    const commonPaths = [
      'C:\\Program Files\\Java',
      'C:\\Program Files (x86)\\Java',
      'C:\\Program Files\\Eclipse Adoptium',
      'C:\\Program Files (x86)\\Eclipse Adoptium',
      'C:\\Program Files\\Microsoft',
      'C:\\Program Files\\Zulu',
      'C:\\Program Files\\BellSoft',
      'C:\\Program Files\\Amazon Corretto',
      'C:\\Program Files\\Semeru',
      'C:\\Program Files\\GraalVM',
      'C:\\Java',
      'D:\\Java',
      // 启动器自己下载的运行时
      GamePaths.RuntimeRoot,
      // 官方启动器（%APPDATA%\.minecraft\runtime）
      path.join(process.env.APPDATA || '', '.minecraft', 'runtime'),
      // 第三方启动器常见缓存（HMCL / PCL / BMCLAPI）
      path.join(process.env.APPDATA || '', 'HMCL', 'java'),
      path.join(process.env.APPDATA || '', 'PCL', 'Java'),
      path.join(process.env.USERPROFILE || '', '.jdks'),
      path.join(process.env.USERPROFILE || '', 'scoop', 'apps', 'openjdk'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Eclipse Adoptium'),
      path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'jdk')
    ]
    for (const root of commonPaths) {
      if (!root) continue
      try {
        if (!fsSync.existsSync(root)) continue
        const entries = await fs.readdir(root, { recursive: true, withFileTypes: true }).catch(() => [])
        for (const entry of entries) {
          if (!entry.isFile()) continue
          if (!this.isJavaExeName(entry.name)) continue
          const base = entry.parentPath || entry.path || ''
          candidates.add(path.join(base, entry.name))
        }
      } catch {
        /* 忽略 */
      }
    }

    // 验证每个候选（javaw.exe 与 java.exe 指向同一运行时，只保留 java.exe 优先）
    const results = []
    const seenMajor = new Set()
    for (const javaPath of candidates) {
      try {
        const version = await this.getJavaVersion(javaPath)
        const major = parseMajorVersion(version)
        const sig = `${major}|${version}`
        if (seenMajor.has(sig)) continue
        seenMajor.add(sig)
        results.push({ javaPath, version, major })
      } catch {
        /* 无效 Java */
      }
    }
    // 主版本从大到小排序，优先使用新版本
    results.sort((a, b) => b.major - a.major)
    return results
  }

  /** 只在启动器自带的 runtime/java-{major} 目录中查找该主版本的 java.exe */
  static async _findOwnRuntime(major) {
    const dir = path.join(GamePaths.RuntimeRoot, `java-${major}`)
    try {
      const stat = await fs.stat(dir).catch(() => null)
      if (!stat?.isDirectory()) return null
    } catch {
      return null
    }
    const exe = await this._locateJavaExe(dir)
    if (!exe) return null
    try {
      const version = await this.getJavaVersion(exe)
      if (parseMajorVersion(version) === Number(major)) return exe
    } catch {
      /* 无效 */
    }
    return null
  }

  static async getJavaVersion(javaPath) {
    return new Promise((resolve, reject) => {
      const proc = spawn(javaPath, ['-XshowSettings:properties', '-version'], { windowsHide: true })
      let output = ''
      proc.stdout?.on('data', (data) => {
        output += data.toString()
      })
      proc.stderr.on('data', (data) => {
        output += data.toString()
      })
      proc.on('close', (code) => {
        if (code === 0) {
          // openjdk version "17.0.8" / java version "1.8.0_401"
          const match =
            output.match(/openjdk version "([^"]+)"/) || output.match(/java version "([^"]+)"/)
          resolve(match ? match[1] : 'unknown')
        } else {
          reject(new Error(`Java version check failed: ${javaPath}`))
        }
      })
      proc.on('error', reject)
    })
  }

  /**
   * 找到主版本号精确等于要求的 Java；找不到返回 null。
   *
   * 为什么不用 >=：老版本（1.0~1.16.5）必须用 Java 8，
   * 用 Java 17/25 会因 launchwrapper 不兼容直接崩
   * （ClassCastException: AppClassLoader cannot be cast to URLClassLoader）。
   */
  static async findSuitableJava(requiredVersion) {
    const required = parseMajorVersion(requiredVersion) || 17
    const all = await this.detectAll()
    // 首先严格匹配主版本；同类里优先 64 位、再优先较新的次版本
    const exact = all.filter((j) => j.major === required)
    if (exact.length) {
      exact.sort((a, b) => compareVersionText(b.version, a.version))
      return exact[0]
    }
    return null
  }

  /**
   * 自动挑选「最合适」的 Java（供设置页 / 实例页展示）：
   *  - 所有已检测到的 Java 按主版本分组
   *  - 每组取最新的一个
   *  - 再按主版本升序返回（Java 8 / 17 / 21 …）
   */
  static async detectSuitableMap() {
    const all = await this.detectAll()
    const byMajor = new Map()
    for (const j of all) {
      const prev = byMajor.get(j.major)
      if (!prev || compareVersionText(j.version, prev.version) > 0) byMajor.set(j.major, j)
    }
    const majors = [...byMajor.keys()].sort((a, b) => a - b)
    return majors.map((m) => ({ required: m, ...byMajor.get(m) }))
  }

  /** 精确按主版本号查找（用于判断是否需要补装） */
  static async hasJavaFor(requiredVersion) {
    return (await this.findSuitableJava(requiredVersion)) !== null
  }

  /**
   * 确保存在满足要求的 Java；缺失时自动下载安装。
   * @param {number} majorVersion 需要的 Java 主版本（8 / 17 / 21）
   * @param {(p:{percent:number,message:string,stage?:string,stageIndex?:number})=>void} report
   * @returns {Promise<string>} java.exe 绝对路径
   */
  static async ensureJava(majorVersion, report = () => {}, force = false) {
    const required = Number(majorVersion) || 17

    // 手动安装：只认启动器自己下载的运行时目录（runtime/java-{major}），
    // 系统里已装的高版本 Java 不算数，必须下载用户所选版本。
    if (force) {
      const own = await this._findOwnRuntime(required)
      if (own) {
        report({ percent: 100, message: `已存在 Java ${required}（启动器目录）`, stageIndex: 1, stage: 'files' })
        return own
      }
    } else {
      const existing = await this.findSuitableJava(required)
      if (existing) {
        report({ percent: 100, message: `已找到 Java ${existing.version}`, stageIndex: 1, stage: 'files' })
        return existing.javaPath
      }
    }

    report({ percent: 2, message: `准备安装 Java ${required}`, stageIndex: 1, stage: 'files' })

    const targetDir = path.join(GamePaths.RuntimeRoot, `java-${required}`)
    await fs.mkdir(targetDir, { recursive: true })

    const archive = await this._resolveDownloadUrl(required)
    const zipPath = path.join(GamePaths.RuntimeRoot, archive.name)

    report({ percent: 6, message: `开始下载 Java ${required}（${((archive.size || 0) / 1048576).toFixed(0)} MB）`, stageIndex: 1, stage: 'files' })

    // 依次尝试候选地址（清华镜像优先，官方兜底）
    const urls = archive.urls && archive.urls.length ? archive.urls : [archive.url]
    let lastError = null
    let downloaded = false
    for (const u of urls) {
      if (!u) continue
      try {
        await this._dl().downloadAsync(
          u,
          zipPath,
          null,
          archive.size || 0,
          (p) => {
            const pct = p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0
            report({
              percent: 6 + Math.round(pct * 0.62),
              message: `下载 Java ${required} ${pct}%`,
              stageIndex: 1,
              stage: 'files'
            })
          },
          null
        )
        downloaded = true
        break
      } catch (err) {
        lastError = err
        report({ percent: 6, message: `该源失败，尝试下一个下载源…`, stageIndex: 1, stage: 'files' })
      }
    }
    if (!downloaded) throw lastError || new Error(`Java ${required} 下载失败`)

    report({ percent: 70, message: '解压 Java 运行时', stageIndex: 2, stage: 'extract' })
    await this._extractZip(zipPath, targetDir)

    report({ percent: 92, message: '校验 Java 可执行文件', stageIndex: 2, stage: 'extract' })
    const javaExe = await this._locateJavaExe(targetDir)
    if (!javaExe) throw new Error('Java 安装失败：未找到 java.exe')

    // 校验可运行
    await this.getJavaVersion(javaExe).catch(() => {
      throw new Error('Java 安装后无法运行，请手动在设置中指定 Java 路径')
    })

    await fs.rm(zipPath, { force: true }).catch(() => {})
    report({ percent: 100, message: 'Java 安装完成', stageIndex: 2, stage: 'extract' })
    return javaExe
  }

  /**
   * 通过 Adoptium API 解析下载地址。
   * 返回候选地址列表：清华镜像优先（国内极快），官方 GitHub 兜底。
   */
  static async _resolveDownloadUrl(majorVersion) {
    const arch = process.arch === 'arm64' ? 'aarch64' : 'x64'
    const osName = IS_WINDOWS ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux'
    const api =
      `https://api.adoptium.net/v3/assets/latest/${majorVersion}/hotspot` +
      `?architecture=${arch}&image_type=jre&os=${osName}&vendor=eclipse`

    try {
      const res = await fetch(api, { headers: { Accept: 'application/json' } })
      if (res.ok) {
        const list = await res.json()
        const pkg = list?.[0]?.binary?.package
        if (pkg?.link) {
          const name = pkg.name || `java-${majorVersion}.zip`
          const urls = this._mirrorUrls(majorVersion, arch, osName, name)
          urls.push(pkg.link) // 官方 GitHub 兜底
          return { urls, url: urls[0], name, size: pkg.size || 0 }
        }
      }
    } catch {
      /* 回退 */
    }

    // 回退：Mojang 官方 Java 运行时清单
    const mojang = await this._resolveMojangRuntime(majorVersion)
    if (mojang) return mojang

    throw new Error(`无法获取 Java ${majorVersion} 的下载地址，请检查网络后重试`)
  }

  /**
   * 生成国内镜像下载地址（按优先级）。
   * Adoptium 的文件名形如 OpenJDK17U-jre_x64_windows_hotspot_17.0.20.1_1.zip，
   * 清华镜像路径为 /Adoptium/{major}/jre/{arch}/{os}/{文件名}。
   */
  static _mirrorUrls(majorVersion, arch, osName, fileName) {
    const urls = []
    const tuna =
      `https://mirrors.tuna.tsinghua.edu.cn/Adoptium/${majorVersion}/jre/` +
      `${arch}/${osName}/${fileName}`
    urls.push(tuna)
    return urls
  }

  static async _resolveMojangRuntime(majorVersion) {
    const ALL =
      'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'
    const platform = IS_WINDOWS ? 'windows-x64' : process.platform === 'darwin' ? 'mac-os' : 'linux'
    const component =
      majorVersion >= 17
        ? 'java-runtime-gamma'
        : majorVersion >= 16
          ? 'java-runtime-alpha'
          : 'jre-legacy'
    try {
      const res = await fetch(ALL)
      if (!res.ok) return null
      const data = await res.json()
      const entry = data?.[platform]?.[component]?.[0]?.manifest
      if (!entry?.url) return null
      // Mojang 运行时是逐文件清单，这里返回清单地址由调用方识别
      return { url: entry.url, name: `${component}-manifest.json`, size: entry.size || 0, mojangManifest: true }
    } catch {
      return null
    }
  }

  static async _extractZip(zipPath, destDir) {
    await new Promise((resolve, reject) => {
      const proc = spawn('tar', ['-xf', zipPath, '-C', destDir], { windowsHide: true })
      proc.on('error', reject)
      proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`解压 Java 失败(${code})`))))
    })
  }

  static async _locateJavaExe(root) {
    const direct = path.join(root, 'bin', 'java.exe')
    if (fsSync.existsSync(direct)) return direct

    const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const nested = path.join(root, entry.name, 'bin', 'java.exe')
      if (fsSync.existsSync(nested)) return nested
      const deeper = await this._locateJavaExe(path.join(root, entry.name))
      if (deeper) return deeper
    }
    return null
  }
}

export default JavaService
