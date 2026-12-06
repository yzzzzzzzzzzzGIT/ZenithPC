import path from 'path'
import fs from 'fs/promises'
import fsSync from 'fs'
import { spawn } from 'child_process'
import { GamePaths } from './GamePaths.js'
import DownloadService from './DownloadService.js'
import { VersionInstaller } from './VersionInstaller.js'
import { JavaService, requiredJavaFor } from './JavaService.js'
import { NetworkProxy } from './NetworkProxy.js'

/**
 * 安装模组加载器（Fabric / Quilt / Forge / NeoForge）。
 *
 * - Fabric / Quilt：官方直接提供「版本 JSON」（含 inheritsFrom 指向原版），
 *   落盘到 versions/<id>/<id>.json 后，再交给 VersionInstaller 补全依赖库即可。
 * - Forge / NeoForge：官方只提供「安装器 jar」，需要下载后以 --installClient 方式运行，
 *   安装器会在 versions/ 下生成合并后的版本目录，最后再用 VersionInstaller 补全资源。
 * - OptiFine：数据来自 BMCLAPI 镜像，安装细节见 OptifineInstaller。
 */
export class LoaderInstaller {
  constructor() {
    this.downloader = new DownloadService(null, GamePaths.DownloadThreads)
  }

  /** 加载器版本在 versions/ 下的目录名（与官方/社区命名保持一致）。 */
  static buildVersionId(loader, loaderVersion, gameVersion) {
    switch (loader) {
      case 'fabric':
        return `fabric-loader-${loaderVersion}-${gameVersion}`
      case 'quilt':
        return `quilt-loader-${loaderVersion}-${gameVersion}`
      case 'forge':
        return `${gameVersion}-forge-${loaderVersion}`
      case 'neoforge':
        return `neoforge-${loaderVersion}`
      case 'optifine':
        return `${gameVersion}-Optifine_${LoaderInstaller.parseOptifineMeta(loaderVersion).edition}`
      default:
        return `${loader}-${loaderVersion}`
    }
  }

  static isLoaderSupported(loader) {
    return ['fabric', 'quilt', 'forge', 'neoforge', 'optifine'].includes(loader)
  }

  /**
   * 解析前端传来的 OptiFine 版本标识。
   * 前端以 JSON 字符串传递（含 type / patch / forge），也兼容只传 patch 的旧格式。
   */
  static parseOptifineMeta(raw) {
    let meta = {}
    try {
      meta = JSON.parse(String(raw))
    } catch {
      /* 纯文本 patch，按默认值处理 */
    }
    const type = String(meta?.type || 'HD_U').trim()
    const patch = String(meta?.patch || meta?.version || raw || '').trim()
    return { type, patch, forge: String(meta?.forge || '').trim(), edition: `${type}_${patch}` }
  }

  /**
   * @param {{loader:string, loaderVersion:string, gameVersion:string}} spec
   * @param {(p:{stage:string,stageIndex:number,percent:number,message:string})=>void} report
   * @returns {Promise<{versionId:string, versionDir:string}>}
   */
  async installAsync(spec, report = () => {}) {
    const loader = String(spec?.loader || '').toLowerCase()
    const loaderVersion = String(spec?.loaderVersion || '').trim()
    const gameVersion = String(spec?.gameVersion || '').trim()

    if (!loader || loader === 'vanilla') throw new Error('未选择模组加载器')
    if (!loaderVersion) throw new Error('未选择加载器版本')
    if (!gameVersion) throw new Error('未选择游戏版本')

    if (loader === 'optifine') {
      return this._installOptifine(loaderVersion, gameVersion, report)
    }
    if (!LoaderInstaller.isLoaderSupported(loader)) {
      throw new Error(`暂不支持安装加载器：${loader}`)
    }

    if (loader === 'fabric' || loader === 'quilt') {
      return this._installViaProfileJson(loader, loaderVersion, gameVersion, report)
    }
    return this._installViaInstallerJar(loader, loaderVersion, gameVersion, report)
  }

  /* ================= OptiFine：BMCLAPI 镜像 ================= */

  async _installOptifine(loaderVersion, gameVersion, report) {
    const meta = LoaderInstaller.parseOptifineMeta(loaderVersion)
    if (!meta.patch) throw new Error('未选择 OptiFine 版本')
    const { OptifineInstaller } = await import('./OptifineInstaller.js')
    return await new OptifineInstaller().installAsync(
      { gameVersion, type: meta.type, patch: meta.patch, forge: meta.forge },
      report
    )
  }

  /* ================= Fabric / Quilt：官方 profile JSON ================= */

  async _installViaProfileJson(loader, loaderVersion, gameVersion, report) {
    const id = LoaderInstaller.buildVersionId(loader, loaderVersion, gameVersion)
    const url =
      loader === 'fabric'
        ? `https://meta.fabricmc.net/v2/versions/loader/${gameVersion}/${loaderVersion}/profile/json`
        : `https://meta.quiltmc.org/v3/versions/loader/${gameVersion}/${loaderVersion}/profile/json`

    report({ stage: 'files', stageIndex: 1, percent: 3, message: `获取 ${loader} 版本信息…` })
    const res = await fetch(url, {
      headers: { 'User-Agent': 'ZenithPC/1.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(20000)
    })
    if (!res.ok) throw new Error(`获取 ${loader} 版本信息失败：HTTP ${res.status}`)
    const json = await res.json()
    if (!json || !json.inheritsFrom) {
      throw new Error(`${loader} ${loaderVersion} 不支持游戏版本 ${gameVersion}`)
    }

    // 写入版本 JSON（含 inheritsFrom，由 VersionInstaller 合并父版本）
    const versionDir = GamePaths.VersionDir(id)
    await fs.mkdir(versionDir, { recursive: true })
    await fs.writeFile(GamePaths.VersionJsonPath(id), JSON.stringify({ ...json, id }, null, 2))

    report({ stage: 'files', stageIndex: 1, percent: 6, message: `安装 ${loader} 依赖库…` })
    const installer = new VersionInstaller()
    const out = await installer.installAsync(id, report, { withAssets: true })
    return { versionId: id, versionDir: out.versionDir }
  }

  /* ================= Forge / NeoForge：官方安装器 jar ================= */

  async _installViaInstallerJar(loader, loaderVersion, gameVersion, report) {
    const id = LoaderInstaller.buildVersionId(loader, loaderVersion, gameVersion)
    const jarUrl =
      loader === 'forge'
        ? `https://maven.minecraftforge.net/net/minecraftforge/forge/${gameVersion}-${loaderVersion}/forge-${gameVersion}-${loaderVersion}-installer.jar`
        : `https://maven.neoforged.net/releases/net/neoforged/neoforge/${loaderVersion}/neoforge-${loaderVersion}-installer.jar`

    const javaPath = await this._resolveJava(gameVersion, report)

    // 安装器需要目标目录中存在对应的原版版本，先确保原版就绪（不重复下资源文件）
    report({ stage: 'files', stageIndex: 1, percent: 4, message: '准备原版游戏文件…' })
    try {
      const base = new VersionInstaller()
      // 原版只是加载器的依赖：打上依赖标记，不列入「已安装版本」列表
      await base.installAsync(gameVersion, report, { withAssets: false, asDependency: true })
    } catch (err) {
      report({
        stage: 'files',
        stageIndex: 1,
        percent: 6,
        message: `原版准备未完成（继续尝试安装）：${err?.message || err}`
      })
    }

    const jarPath = path.join(GamePaths.RuntimeRoot, `installer-${loader}-${loaderVersion}.jar`)
    await fs.mkdir(path.dirname(jarPath), { recursive: true })
    report({ stage: 'files', stageIndex: 1, percent: 8, message: `下载 ${loader} 安装器…` })
    
    let lastReport = 0
    const progress = ({ done, total }) => {
      const now = Date.now()
      if (now - lastReport > 100) {
        lastReport = now
        const pct = total > 0 ? 8 + Math.round((done / total) * 4) : 8
        const kb = (done / 1024).toFixed(1)
        const totalKb = total > 0 ? (total / 1024).toFixed(1) : '?'
        report({
          stage: 'files',
          stageIndex: 1,
          percent: pct,
          message: `下载 ${loader} 安装器… ${kb}KB / ${totalKb}KB`
        })
      }
    }

    await this.downloader.downloadAsync(jarUrl, jarPath, null, 0, progress, null)

    report({ stage: 'files', stageIndex: 1, percent: 12, message: `下载完成，正在启动 ${loader} 安装器…` })
    // Forge / NeoForge 安装器要求目标 .minecraft 下存在 launcher_profiles.json，
    // 否则报 "There is no Minecraft launcher profile ... you need to run the launcher first!"
    await this._ensureLauncherProfiles(GamePaths.MinecraftRoot)
    await this._runInstaller(javaPath, jarPath, GamePaths.MinecraftRoot, report)

    // 安装器会生成版本 JSON；再用 VersionInstaller 补全资源与缺失库
    const versionJson = GamePaths.VersionJsonPath(id)
    if (fsSync.existsSync(versionJson)) {
      report({ stage: 'files', stageIndex: 1, percent: 80, message: '补全加载器依赖…' })
      const installer = new VersionInstaller()
      const out = await installer.installAsync(id, report, { withAssets: true })
      return { versionId: id, versionDir: out.versionDir }
    }
    return { versionId: id, versionDir: GamePaths.VersionDir(id) }
  }

  /**
   * 确保目标目录存在 launcher_profiles.json。
   * Forge / NeoForge 的安装器（installer.jar）会读取该文件判断「启动器是否已运行过」，
   * 缺失时会直接失败退出（退出码 1）。启动器本身不使用该文件，这里只写一个最小合法结构。
   */
  async _ensureLauncherProfiles(root) {
    const file = path.join(root, 'launcher_profiles.json')
    try {
      if (fsSync.existsSync(file)) return
      await fs.mkdir(root, { recursive: true })
      await fs.writeFile(
        file,
        JSON.stringify({ profiles: {}, settings: {}, version: 3 }, null, 2),
        'utf8'
      )
    } catch {
      /* 写入失败时由安装器自行报错 */
    }
  }

  /** 运行安装器需要对应的 Java 环境 */
  async _resolveJava(gameVersion, report) {
    const all = await JavaService.detectAll().catch(() => [])
    // 直接复用全局统一的 Java 版本判断逻辑，避免出现两套规则
    const requiredJava = requiredJavaFor({ inheritsFrom: gameVersion }, gameVersion)

    // 注意：detectAll() 返回的元素字段是 major（不是 majorVersion），
    // 之前读错字段导致"明明装了对应的 Java 还是要重新下载 / 离线安装直接失败"。
    const majors = all
      .map((j) => ({ javaPath: j.javaPath, major: Number(j.major) || 0 }))
      .filter((j) => j.javaPath && j.major > 0)

    // 1) 精确匹配所需的版本
    const exactMatch = majors.find((j) => j.major === requiredJava)
    if (exactMatch) return exactMatch.javaPath

    // 2) 没有精确匹配就用「比它高的版本里最小的那个」
    //    （列表按 major 降序，直接 find 会拿到最大的那个，容易踩到过新的 Java）
    const higher = majors
      .filter((j) => j.major > requiredJava)
      .sort((a, b) => a.major - b.major)
    if (higher.length) return higher[0].javaPath

    // 3) 既没有精确匹配，也没有更高版本，只能去下载
    report({ stage: 'files', stageIndex: 1, percent: 3, message: `准备 Java ${requiredJava} 环境…` })
    return await JavaService.ensureJava(requiredJava, report)
  }

  /** 运行加载器安装器（--installClient <目标目录>）。 */
  async _runInstaller(javaPath, jarPath, targetDir, report) {
    const args = []
    try {
      const proxyUrl = await NetworkProxy.resolveUrl()
      if (proxyUrl) {
        const u = new URL(proxyUrl)
        const port = u.port || (u.protocol === 'https:' ? 443 : 80)
        args.push(
          `-Dhttp.proxyHost=${u.hostname}`,
          `-Dhttp.proxyPort=${port}`,
          `-Dhttps.proxyHost=${u.hostname}`,
          `-Dhttps.proxyPort=${port}`
        )
        args.push(
          `-DsocksProxyHost=${u.hostname}`,
          `-DsocksProxyPort=${port}`
        )
      }
    } catch (e) {
      console.warn('[LoaderInstaller] 获取代理配置失败：', e)
    }

    // 注入国内镜像，防止 Forge 安装器内部去连极其缓慢的 maven.creeperhost.net
    args.push(
      '-Dforge.maven.url=https://bmclapi2.bangbang93.com/maven',
      '-Dminecraft.libraries.url=https://bmclapi2.bangbang93.com/maven'
    )

    args.push('-jar', jarPath, '--installClient', targetDir)

    return new Promise((resolve, reject) => {
      const proc = spawn(javaPath, args, {
        cwd: path.dirname(jarPath),
        // 隐藏控制台窗口。如果用户需要看日志，可以通过启动器主进程的控制台查看
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })
      let tail = ''
      let lastUpdate = Date.now()
      
      const onData = (buf) => {
        const text = buf.toString()
        tail = (tail + text).slice(-1500)
        console.log('[Forge Installer]', text.trim()) // 将安装器日志输出到主进程终端，方便排错
        
        // 如果出现 Applying 或 Building Processor，说明进入了打补丁阶段
        if (text.includes('Applying:') || text.includes('Building Processor') || text.includes('Clean:')) {
          report({
            stage: 'files',
            stageIndex: 1,
            percent: 12,
            message: '正在应用补丁（需要消耗较多CPU，请耐心等待几分钟，切勿关闭）…'
          })
          lastUpdate = Date.now()
          return
        }

        const m = text.match(/(\d{1,3})%/)
        if (m) {
          const pct = Math.min(100, Number(m[1]))
          report({
            stage: 'files',
            stageIndex: 1,
            percent: 12 + Math.round(pct * 0.68),
            message: `安装加载器 ${pct}%`
          })
          lastUpdate = Date.now()
        } else if (Date.now() - lastUpdate > 3000) {
          // 如果没有进度百分比，但收到了输出，将最后一行显示出来
          const lines = tail.trim().split('\n')
          const lastLine = lines[lines.length - 1].trim().slice(0, 50)
          if (lastLine) {
            report({
              stage: 'files',
              stageIndex: 1,
              percent: 12,
              message: `安装加载器：${lastLine}`
            })
            lastUpdate = Date.now()
          }
        }
      }
      
      // 心跳保活：防止 12% 处卡死且无输出时界面无感知
      const heartbeat = setInterval(() => {
        if (Date.now() - lastUpdate > 10000) {
          report({
            stage: 'files',
            stageIndex: 1,
            percent: 12,
            message: '安装加载器：正在下载依赖库，国内网络可能较慢，请耐心等待…'
          })
          lastUpdate = Date.now()
        }
      }, 5000)

      proc.stdout?.on('data', onData)
      proc.stderr?.on('data', onData)
      
      proc.on('error', (err) => {
        clearInterval(heartbeat)
        reject(err)
      })
      proc.on('close', (code) => {
        clearInterval(heartbeat)
        if (code === 0) {
          resolve()
        } else {
          const detail = tail.trim().split('\n').slice(-5).join('\n').slice(0, 1000)
          reject(new Error(`加载器安装器退出码 ${code}\n\n${detail}`))
        }
      })
    })
  }
}

export default LoaderInstaller



