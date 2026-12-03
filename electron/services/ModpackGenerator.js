/**
 * AI 整合包生成器（ModpackGenerator）
 *
 * 目标：根据用户的自然语言描述，自动挑选一组模组，构建整合包。
 *
 * 设计思路：
 *  1. 解析用户描述里的关键词（建筑/优化/光影/科技/冒险/休闲/多人/单人/…）
 *  2. 每个关键词 → 一组推荐模组关键词（如"建筑" → "building gadgets"、"create"、"supplementaries"）
 *  3. 对每个推荐关键词调用 Modrinth 搜索，取前 3 个结果，按下载量降序挑选
 *  4. 去重（按 project_id），过滤与目标版本/加载器不兼容的项目
 *  5. 加上基础必备模组（如 Fabric API / Forge 必备依赖）
 *  6. 返回最终清单：{ gameVersion, loader, mods: [{projectId, title, reason, projectType}] }
 *
 * 特点：
 *  - 纯规则 + 搜索排序，不依赖 AI 每次都要生成项目清单
 *  - AI 只需要把描述转成关键词（或直接透传描述），本服务内部处理
 */

const MODRINTH = 'https://api.modrinth.com/v2'
const HEADERS = { 'User-Agent': 'ZenithPC/1.0 (launcher)', Accept: 'application/json' }

/** 关键词库：中文 / 英文描述 → 推荐搜索词 */
const THEME_KEYWORDS = {
  建筑: [
    { query: 'building gadgets', reason: '建筑辅助工具' },
    { query: 'supplementaries', reason: '装饰方块' },
    { query: 'chipped', reason: '建筑方块变种' },
    { query: 'handcrafted', reason: '精细家具' },
    { query: 'macaw', reason: '建筑细节装饰' }
  ],
  building: [
    { query: 'building gadgets', reason: 'Building helpers' },
    { query: 'supplementaries', reason: 'Decorative blocks' },
    { query: 'chipped', reason: 'Block variants' },
    { query: 'handcrafted', reason: 'Furniture details' },
    { query: 'macaw', reason: 'Building details' }
  ],
  优化: [
    { query: 'sodium', reason: '渲染优化核心' },
    { query: 'lithium', reason: '服务器逻辑优化' },
    { query: 'starlight', reason: '光照引擎优化' },
    { query: 'krypton', reason: '网络优化' },
    { query: 'ferritecore', reason: '内存优化' },
    { query: 'c2me', reason: '多线程区块加载' }
  ],
  optimization: [
    { query: 'sodium', reason: 'Rendering optimization' },
    { query: 'lithium', reason: 'Server-side optimization' },
    { query: 'starlight', reason: 'Lighting engine' },
    { query: 'krypton', reason: 'Network optimization' },
    { query: 'ferritecore', reason: 'Memory optimization' },
    { query: 'c2me', reason: 'Concurrent chunk loading' }
  ],
  光影: [
    { query: 'iris shaders', reason: '光影核心' },
    { query: 'complementary shaders', reason: '高质量光影包' }
  ],
  shaders: [
    { query: 'iris shaders', reason: 'Shader loader' },
    { query: 'complementary shaders', reason: 'High-quality shaderpack' }
  ],
  科技: [
    { query: 'create', reason: '机械动力（科技基础）' },
    { query: 'mekanism', reason: '工业科技' },
    { query: 'thermal', reason: '热力膨胀' },
    { query: 'ae2', reason: '应用能源' }
  ],
  tech: [
    { query: 'create', reason: 'Mechanical tech' },
    { query: 'mekanism', reason: 'Industrial tech' },
    { query: 'thermal', reason: 'Thermal expansion' },
    { query: 'ae2', reason: 'Applied Energistics' }
  ],
  冒险: [
    { query: 'when dungeons arise', reason: '地牢冒险' },
    { query: 'yung better dungeons', reason: '改进地牢' },
    { query: 'alex mobs', reason: '生物扩展' },
    { query: 'alex caves', reason: '洞穴扩展' }
  ],
  adventure: [
    { query: 'when dungeons arise', reason: 'Dungeon adventure' },
    { query: 'yung better dungeons', reason: 'Better dungeons' },
    { query: 'alex mobs', reason: 'Mob expansion' },
    { query: 'alex caves', reason: 'Cave expansion' }
  ],
  休闲: [
    { query: 'comforts', reason: '便捷生存' },
    { query: 'mob backpack', reason: '生物背包' },
    { query: 'simple voice chat', reason: '语音聊天' }
  ],
  casual: [
    { query: 'comforts', reason: 'Cozy survival' },
    { query: 'mob backpack', reason: 'Mob backpack' },
    { query: 'simple voice chat', reason: 'Voice chat' }
  ],
  多人: [
    { query: 'simple voice chat', reason: '语音联机' },
    { query: 'sodium', reason: '性能优化（联机必需）' },
    { query: 'fabric api', reason: 'Fabric 基础' }
  ],
  multiplayer: [
    { query: 'simple voice chat', reason: 'Voice chat' },
    { query: 'sodium', reason: 'Performance' },
    { query: 'fabric api', reason: 'Fabric API' }
  ],
  生存: [
    { query: 'farmers delight', reason: '农业扩展' },
    { query: 'stoneworks', reason: '石材扩展' },
    { query: 'quark', reason: '综合扩展' }
  ],
  survival: [
    { query: "farmer's delight", reason: 'Farming expansion' },
    { query: 'stoneworks', reason: 'Stone variants' },
    { query: 'quark', reason: 'All-in-one expansion' }
  ],
  redstone: [
    { query: 'carpet', reason: '红石规则调整' },
    { query: 'litematica', reason: '投影工具' },
    { query: 'minihud', reason: '信息显示' }
  ],
  红石: [
    { query: 'carpet', reason: '红石规则调整' },
    { query: 'litematica', reason: '投影工具' },
    { query: 'minihud', reason: '信息显示' }
  ],
  生电: [
    { query: 'carpet', reason: '生电优化' },
    { query: 'litematica', reason: '投影工具' },
    { query: 'minihud', reason: '信息显示' },
    { query: 'tweakeroo', reason: '生电辅助' }
  ]
}

/** 基础模组：不论什么主题都会加上的「地基」 */
const BASE_MODS = {
  fabric: [
    { query: 'fabric api', reason: 'Fabric 核心前置（必装）' },
    { query: 'mod menu', reason: '模组列表界面' }
  ],
  quilt: [
    { query: 'qsl', reason: 'Quilt 核心前置（必装）' }
  ],
  forge: [],
  neoforge: []
}

/** 根据描述提取主题关键词（中英文） */
function extractThemes(description) {
  const text = String(description || '').toLowerCase()
  const hits = []
  const themeMap = {
    建筑: ['建筑', 'build', 'builder', 'house', 'castle', 'decoration', '装饰'],
    building: ['建筑', 'build', 'builder', 'house', 'castle', 'decoration', '装饰'],
    优化: ['优化', 'performance', 'fps', 'lag', '卡', '流畅', '帧率'],
    optimization: ['优化', 'performance', 'fps', 'lag', '卡', '流畅', '帧率'],
    光影: ['光影', 'shader', '光源', 'light'],
    shaders: ['光影', 'shader', '光源', 'light'],
    科技: ['科技', 'tech', '机械', 'automation', '工厂'],
    tech: ['科技', 'tech', '机械', 'automation', '工厂'],
    冒险: ['冒险', 'adventure', 'dungeon', '探索', 'explore', '地牢'],
    adventure: ['冒险', 'adventure', 'dungeon', '探索', 'explore', '地牢'],
    休闲: ['休闲', 'casual', 'cozy', '轻松', '舒适'],
    casual: ['休闲', 'casual', 'cozy', '轻松', '舒适'],
    多人: ['多人', 'multiplayer', 'friends', '朋友', '联机', 'co-op'],
    multiplayer: ['多人', 'multiplayer', 'friends', '朋友', '联机', 'co-op'],
    生存: ['生存', 'survival', 'farm', '农业', '玩'],
    survival: ['生存', 'survival', 'farm', '农业', '玩'],
    红石: ['红石', 'redstone', '生电', 'farm', '农场'],
    redstone: ['红石', 'redstone', '生电', 'farm', '农场'],
    生电: ['生电', '红石', 'redstone', 'farm', '农场', 'carpet']
  }
  const seen = new Set()
  for (const themeKey of Object.keys(themeMap)) {
    const aliases = themeMap[themeKey]
    if (aliases.some((a) => text.includes(a))) {
      if (seen.has(themeKey)) continue
      seen.add(themeKey)
      hits.push(themeKey)
    }
  }
  // 默认加一组：优化 + 休闲
  if (!hits.length) hits.push('优化', '休闲')
  return hits
}

/** 搜索 Modrinth 项目 */
async function searchProject(query, gameVersion, loader) {
  const facets = [['project_type:mod']]
  if (gameVersion) facets.push([`versions:${gameVersion}`])
  if (loader) facets.push([`categories:${loader}`])
  const params = new URLSearchParams({
    query,
    limit: '3',
    index: 'relevance',
    facets: JSON.stringify(facets)
  })
  try {
    const res = await fetch(`${MODRINTH}/search?${params}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(12000)
    })
    if (!res.ok) return []
    const data = await res.json()
    return (data.hits || []).map((h) => ({
      projectId: h.project_id,
      slug: h.slug,
      title: h.title,
      description: h.description,
      downloads: h.downloads,
      projectType: h.project_type,
      loaders: h.categories || [],
      versions: h.versions || []
    }))
  } catch {
    return []
  }
}

export class ModpackGenerator {
  /**
   * 根据描述生成整合包清单。
   * @param {string} description 用户描述
   * @param {string} gameVersion 目标游戏版本（为空则自动选最新稳定版）
   * @param {string} loader 加载器（默认 fabric）
   * @param {function} [onProgress] 进度回调
   * @returns {Promise<object>}
   */
  static async generate(description, gameVersion = '', loader = 'fabric', onProgress = () => {}) {
    // 1) 确定游戏版本：如果没指定，从 Mojang 官方清单拿最新稳定版
    let gv = String(gameVersion || '').trim()
    if (!gv) {
      try {
        const res = await fetch('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json', {
          signal: AbortSignal.timeout(10000)
        })
        const data = await res.json()
        const latest = data.latest?.release
        if (latest) gv = latest
      } catch {
        gv = '1.21.1'
      }
    }

    // 2) 提取主题
    const themes = extractThemes(description)
    onProgress({ message: `已识别主题：${themes.join(' / ')}`, stage: 'themes' })

    // 3) 收集所有候选搜索词（去重）
    const queries = []
    const seen = new Set()
    const addQuery = (q) => {
      const key = String(q.query || '').toLowerCase().trim()
      if (!key || seen.has(key)) return
      seen.add(key)
      queries.push(q)
    }

    // 基础模组（地基）
    for (const base of BASE_MODS[loader] || []) addQuery(base)

    // 主题模组
    for (const theme of themes) {
      for (const q of THEME_KEYWORDS[theme] || []) addQuery(q)
    }

    onProgress({ message: `准备搜索 ${queries.length} 个模组`, stage: 'search' })

    // 4) 并行搜索（并发限制 4）
    const found = []
    const CONCURRENCY = 4
    let cursor = 0
    const worker = async () => {
      while (cursor < queries.length) {
        const q = queries[cursor++]
        const results = await searchProject(q.query, gv, loader)
        if (!results.length) continue
        // 优先选加载量最高且项目类型是 mod 的
        const best = results
          .filter((r) => r.projectType === 'mod')
          .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))[0]
        if (!best) continue
        found.push({
          projectId: best.projectId,
          slug: best.slug,
          title: best.title,
          description: best.description,
          downloads: best.downloads,
          reason: q.reason,
          theme: themes.find((t) => (THEME_KEYWORDS[t] || []).some((x) => x.query === q.query)) || ''
        })
        onProgress({ message: `已找到：${best.title}`, stage: 'search-progress' })
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queries.length) }, worker))

    // 5) 去重（按 project_id）
    const seenProjects = new Set()
    const mods = []
    for (const m of found) {
      if (seenProjects.has(m.projectId)) continue
      seenProjects.add(m.projectId)
      mods.push(m)
    }

    // 按下载量降序
    mods.sort((a, b) => (b.downloads || 0) - (a.downloads || 0))

    onProgress({ message: `整合包生成完成：${mods.length} 个模组`, stage: 'done' })

    return {
      gameVersion: gv,
      loader,
      themes,
      total: mods.length,
      mods
    }
  }
}

export default ModpackGenerator
