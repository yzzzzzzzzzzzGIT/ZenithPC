import fs from 'fs/promises'
import path from 'path'

/**
 * 插件静态扫描器（PluginScanner）
 *
 * 目标：在插件安装前，静态分析 main.js 代码，识别可能危险的特征。
 * 设计原则：
 *  - 只做启发式检测，不追求零误报
 *  - 命中高危特征时，即使作者声明了权限，也强制红色警告
 *  - 扫描结果作为「参考信息」展示给用户，用户仍是最终决策者
 */

const RULES = [
  {
    id: 'forbidden-path-appdata',
    level: 'high',
    pattern: /APPDATA|AppData.Roaming|AppData.Local/i,
    message: '代码涉及 AppData 目录，可能试图读取其他应用数据或启动器配置'
  },
  {
    id: 'forbidden-file-settings',
    level: 'high',
    pattern: /zenithpc\.json|LauncherSettings/i,
    message: '代码直接引用启动器配置文件，可能试图读取账户 token'
  },
  {
    id: 'child-process',
    level: 'high',
    pattern: /child_process|execSync|execFileSync|spawnSync/,
    message: '代码尝试执行系统命令（child_process）'
  },
  {
    id: 'require-nodejs',
    level: 'high',
    pattern: /require\s*\(\s*['\"](fs|path|os|net|http|https|dns|tls|child_process)['\"]/,
    message: '代码尝试直接 require Node.js 内置模块（沙箱内不提供）'
  },
  {
    id: 'eval-dynamic',
    level: 'high',
    pattern: /\beval\s*\(|new\s+Function\s*\(/,
    message: '代码使用 eval / new Function 动态执行（沙箱内已禁用）'
  },
  {
    id: 'obfuscated-hex',
    level: 'high',
    pattern: /\\x[0-9a-fA-F]{2}\\x[0-9a-fA-F]{2}\\x[0-9a-fA-F]{2}/,
    message: '代码包含大量十六进制转义，可能经过混淆'
  },
  {
    id: 'fetch-unrestricted',
    level: 'medium',
    pattern: /fetch\s*\(\s*['\"`]https?:/,
    message: '代码发起网络请求（请核对 manifest 的 network.http 白名单）'
  },
  {
    id: 'innerHTML-raw',
    level: 'medium',
    pattern: /\.innerHTML\s*=/,
    message: '代码直接使用 innerHTML 注入 HTML，存在 XSS 风险'
  },
  {
    id: 'localStorage-sensitive',
    level: 'medium',
    pattern: /localStorage\.(get|set)Item\s*\(\s*['\"`](zenithpc|token|auth)/i,
    message: '代码尝试读写 localStorage 的敏感键名'
  },
  {
    id: 'postMessage-wildcard',
    level: 'medium',
    pattern: /postMessage\([^,]+,\s*['\"]\*['\"]/,
    message: '代码使用 postMessage 通配符目标（*），可能被第三方页面读取'
  },
  {
    id: 'document-cookie',
    level: 'medium',
    pattern: /document\.cookie/,
    message: '代码尝试读写 document.cookie'
  },
  {
    id: 'debugger-statement',
    level: 'low',
    pattern: /\bdebugger\b/,
    message: '代码包含 debugger 语句，可能是开发调试残留'
  },
  {
    id: 'console-log',
    level: 'low',
    pattern: /console\.(log|warn|error)/,
    message: '代码包含 console 输出（生产环境可能泄露信息）'
  }
]

export function scanPluginCode(code, declaredPermissions = []) {
  const text = String(code || '')
  const lines = text.split(/\r?\n/)
  const issues = []
  const seen = new Set()

  for (const rule of RULES) {
    let foundLine = null
    for (let i = 0; i < lines.length; i++) {
      rule.pattern.lastIndex = 0
      if (rule.pattern.test(lines[i])) {
        foundLine = i + 1
        break
      }
    }
    if (foundLine !== null) {
      let level = rule.level
      if (level === 'medium') {
        if (rule.id === 'fetch-unrestricted' && declaredPermissions.some((p) => p.startsWith('network.http'))) {
          level = 'low'
        }
        if (rule.id === 'localStorage-sensitive' && declaredPermissions.includes('launcher.settings.read')) {
          level = 'low'
        }
      }
      const key = rule.id + ':' + foundLine
      if (!seen.has(key)) {
        seen.add(key)
        issues.push({ id: rule.id, level, message: rule.message, line: foundLine })
      }
    }
  }

  // 域名声明核对
  const fetchDomains = new Set()
  const re = /fetch\s*\(\s*['\"`](https?:\/\/[^/'\"`]+)/g
  let m
  while ((m = re.exec(text)) !== null) {
    try {
      const u = new URL(m[1])
      fetchDomains.add(u.hostname)
    } catch { /* 忽略 */ }
  }
  const declaredNetwork = declaredPermissions
    .filter((p) => p.startsWith('network.http:'))
    .map((p) => p.replace('network.http:', '').toLowerCase())
  const undeclared = []
  for (const d of fetchDomains) {
    const ok = declaredNetwork.some((declared) => {
      if (declared === d) return true
      if (declared.startsWith('*.')) {
        const suffix = declared.slice(2)
        return d === suffix || d.endsWith('.' + suffix)
      }
      // 声明父域名（至少含一个点）时，允许其所有子域名
      if (declared.includes('.') && d.endsWith('.' + declared)) return true
      return false
    })
    if (!ok) undeclared.push(d)
  }
  if (undeclared.length > 0 && declaredNetwork.length > 0) {
    issues.push({
      id: 'undeclared-network-domains',
      level: 'high',
      message: '代码请求了 manifest 中未声明的域名：' + undeclared.slice(0, 3).join(', ') + (undeclared.length > 3 ? ' 等' : ''),
      line: null
    })
  }

  const hasHigh = issues.some((i) => i.level === 'high')
  const hasMedium = issues.some((i) => i.level === 'medium')
  return { issues, hasHigh, hasMedium }
}

export function validateManifest(manifest) {
  const errors = []
  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, errors: ['manifest 不是有效对象'] }
  }
  if (!/^[a-z0-9._-]{3,64}$/.test(String(manifest.id || ''))) {
    errors.push('id 必须为 3-64 位小写字母/数字/点/下划线/连字符')
  }
  if (!manifest.name || typeof manifest.name !== 'string') {
    errors.push('缺少 name')
  }
  if (!/^\d+\.\d+\.\d+/.test(String(manifest.version || ''))) {
    errors.push('version 必须为语义化版本（如 1.0.0）')
  }
  if (!manifest.author) {
    errors.push('缺少 author')
  }
  // 预留签名机制：第一版只校验格式，不验签
  if (manifest.authorId != null && !/^[a-zA-Z0-9._-]{2,64}$/.test(String(manifest.authorId))) {
    errors.push('authorId 格式不合法（2-64 位字母/数字/点/下划线/连字符）')
  }
  if (manifest.signature != null && typeof manifest.signature !== 'string') {
    errors.push('signature 必须是字符串')
  }
  if (!manifest.entry || typeof manifest.entry !== 'string') {
    errors.push('缺少 entry（入口文件）')
  }
  if (manifest.entry && (manifest.entry.includes('..') || manifest.entry.startsWith('/'))) {
    errors.push('entry 不能包含相对路径或绝对路径')
  }
  if (!Array.isArray(manifest.permissions)) {
    errors.push('permissions 必须是数组')
  } else {
    const ALLOWED = [
      'ui.panel', 'ui.toast', 'ui.notify', 'ui.dialog', 'ui.theme', 'ui.slot',
      'launcher.settings.read', 'launcher.settings.write', 'launcher.instance.read',
      'game.launch', 'game.state', 'download.search', 'download.install',
      'events.game', 'events.download'
    ]
    const ALLOWED_DIRS = ['screenshots', 'saves', 'logs', 'config', 'resourcepacks', 'shaderpacks', 'mods']
    for (const p of manifest.permissions) {
      if (p.startsWith('network.http:')) continue
      if (p.startsWith('fs.read:') || p.startsWith('fs.write:')) {
        const dir = p.split(':')[1]
        if (!ALLOWED_DIRS.includes(dir) && !dir.startsWith('plugins-data/')) {
          errors.push('不允许的文件权限：' + p)
        }
        continue
      }
      if (!ALLOWED.includes(p)) {
        errors.push('未知权限：' + p)
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

export default { scanPluginCode, validateManifest }
