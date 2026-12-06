<template>
  <div class="panel-download">
    <!-- 顶部工具条：原左侧卡片的标题、模式切换、分类导航全部并入主页面 -->
    <div class="card dl-bar">
      <div class="dl-bar-head">
        <transition name="mode-text" mode="out-in">
          <div v-if="mode === 'download'" key="d" class="title-lg">{{ t('download.title') }}</div>
          <div v-else key="p" class="title-lg">{{ t('plugins.centerTitle') }}</div>
        </transition>
        <button class="mode-toggle" :title="mode === 'download' ? t('plugins.gotoPlugins') : t('plugins.gotoDownloads')" @click="toggleMode">
            <svg v-if="mode === 'download'" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.2" />
              <rect x="14" y="3" width="7" height="7" rx="1.2" />
              <rect x="3" y="14" width="7" height="7" rx="1.2" />
              <rect x="14" y="14" width="7" height="7" rx="1.2" />
            </svg>
            <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 3v12" />
              <path d="M7 10l5 5 5-5" />
              <path d="M5 19h14" />
            </svg>
        </button>
      </div>
      <transition name="mode-list" mode="out-in">
        <div v-if="mode === 'download'" key="dl" class="dl-tabs">
          <button
            v-for="c in categories"
            :key="c.id"
            class="dl-tab"
            :class="{ active: category === c.id }"
            @click="switchCategory(c.id)"
          >
            {{ c.label }}
          </button>
        </div>
      </transition>
    </div>

    <div class="col-content">
      <transition :name="modeSwapName">
        <div v-if="mode === 'download'" key="dl" class="content-inner mode-layer">
          <transition :name="catSwapName">
            <div :key="contentKey" class="content-inner">
      <!-- ===================== 游戏本体：版本列表 ===================== -->
      <div v-if="category === 'game' && view === 'list'" class="card pane">
        <div class="pane-top">
          <input v-model="versionQuery" class="textbox" :placeholder="t('download.versionSearch')" />
          <div class="chips">
            <button
              v-for="ch in versionChips"
              :key="ch.id"
              class="chip"
              :class="{ active: versionChip === ch.id }"
              @click="versionChip = ch.id"
            >
              {{ ch.label }}
            </button>
          </div>
        </div>
        <div class="muted count-text">{{ t('download.versionCount', { n: filteredVersions.length }) }}</div>

        <div class="v-list-wrap">
          <transition name="chip-swap">
            <div :key="versionChip" class="listbox pane-list">
              <div
                v-for="v in filteredVersions"
                :key="v.id"
                class="listbox-item version-row"
                @click="openVersion(v)"
              >
                <img class="v-icon" :src="versionIcon(v)" alt="" />
                <div class="v-body">
                  <div class="v-id ellipsis">{{ v.id }}</div>
                  <div class="muted v-sub">{{ typeLabel(v.type) }} · {{ formatDate(v.releaseTime) }}</div>
                </div>
                <div class="v-install">{{ t('download.install') }}</div>
              </div>
              <div v-if="!filteredVersions.length" class="muted empty-hint">{{ versionHint }}</div>
            </div>
          </transition>
        </div>
      </div>

      <!-- ===================== 游戏本体：版本详情 ===================== -->
      <div v-else-if="category === 'game' && view === 'detail'" class="card pane">
        <button class="btn" style="align-self:flex-start" @click="view = 'list'">{{ t('download.backToList') }}</button>

        <div class="detail-head">
          <div class="detail-icon">
            <img :src="versionIcon(activeVersion)" alt="" />
          </div>
          <div class="detail-meta">
            <div class="detail-name">{{ activeVersion?.id }}</div>
            <div class="detail-tags">
              <span class="badge accent">{{ typeLabel(activeVersion?.type) }}</span>
              <span class="muted" style="font-size:12px;margin-left:12px">{{ formatDate(activeVersion?.releaseTime) }}</span>
            </div>
          </div>
        </div>

        <div class="pane-bottom">
          <button class="btn accent" style="padding:14px 0;font-size:16px;width:100%" :disabled="installing || (loader !== 'vanilla' && !loaderVersion)" @click="installVersion">
            {{ installing ? t('download.installing') : t('download.start') }}
          </button>
          <div class="progressbar" style="margin-top:16px"><span :style="{ width: installProgress + '%' }"></span></div>
          <div class="muted status">{{ installStatus }}</div>
        </div>

        <div class="pane-scroll">
          <div class="title-md" style="margin:2px 0 12px">{{ t('download.selectLoader') }}</div>
          <div
            v-for="l in loaders"
            :key="l.id"
            class="loader-card"
            :class="{ active: loader === l.id }"
            @click="selectLoader(l.id)"
          >
            <div class="radio"><i></i></div>
            <div class="body">
              <div style="font-weight:600">{{ l.label }}</div>
              <div class="muted" style="font-size:12px;margin-top:3px">{{ l.desc }}</div>
              <div v-if="loader === l.id && l.id !== 'vanilla'" style="margin-top:10px" @click.stop>
                <ComboBox v-model="loaderVersion" :options="loaderVersionOptions" :placeholder="loaderHint" />
                <div v-if="l.id !== 'optifine'" class="muted loader-warn">{{ t('download.loaderHint') }}</div>
                <div v-else class="muted loader-warn">{{ t('download.loaderOptifineHint') }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ===================== 模组 / 整合包 / 材质包 / 光影 / 数据包：搜索列表 ===================== -->
      <div v-else-if="view === 'list'" class="pane-plain">
        <div class="pane-top">
          <!-- 搜索框 + 搜索按钮同一行（按钮在输入框右侧），不再另起一行 -->
          <div class="search-row">
            <input
              v-model="modQuery"
              class="textbox"
              :placeholder="t('download.searchHint')"
              @keydown.enter="searchMods(0)"
            />
            <button class="btn accent search-btn" @click="searchMods(0)">{{ t('common.search') }}</button>
          </div>
          <div class="source-row">
            <span class="muted source-label">{{ tt('dl.cf.source') }}</span>
            <div class="segmented">
              <button class="seg" :class="{ active: source === 'all' }" @click="switchSource('all')">{{ tt('dl.cf.source.all') }}</button>
              <button class="seg" :class="{ active: source === 'modrinth' }" @click="switchSource('modrinth')">{{ tt('dl.cf.source.modrinth') }}</button>
              <button class="seg" :class="{ active: source === 'curseforge' }" @click="switchSource('curseforge')">{{ tt('dl.cf.source.curseforge') }}</button>
            </div>
          </div>
          <div class="filter-row">
            <ComboBox v-model="modGameVersion" :options="gameVersionOptions" :placeholder="t('download.byGameVersion')" clearable :clear-label="t('common.all')" @change="searchMods(0)" />
            <ComboBox v-model="modLoader" :options="loaderOptions" :placeholder="t('download.byLoader')" clearable :clear-label="t('common.all')" @change="searchMods(0)" />
          </div>
          <div class="muted count-text">{{ modStatus }}</div>
        </div>

        <div v-if="showChineseHint" class="muted cf-cn-hint">{{ chineseHintText }}</div>

        <div class="listbox pane-list">
          <!-- 加载骨架屏：数据未就绪时占位，避免「空→满」的跳变 -->
          <template v-if="modLoading && !modResults.length">
            <div v-for="n in 6" :key="'sk' + n" class="skeleton-row">
              <div class="skeleton-icon"></div>
              <div class="skeleton-lines">
                <div class="skeleton-line w60"></div>
                <div class="skeleton-line w90"></div>
              </div>
            </div>
          </template>
          <div
            v-for="m in modResults"
            :key="m.id"
            class="listbox-item mod-row"
            @click="openMod(m)"
          >
            <div class="mod-icon">
              <img v-if="m.icon" :src="m.icon" alt="" />
            </div>
            <div class="mod-body">
              <div class="mod-title ellipsis">{{ m.title }}</div>
              <div class="muted mod-desc ellipsis">{{ m.description }}</div>
              <div class="mod-sources">
                <span v-for="s in m.sources" :key="s" class="badge accent">{{ s }}</span>
                <span v-if="localizedCategory(m)" class="badge">{{ localizedCategory(m) }}</span>
                <span v-if="isChineseMatch(m)" class="badge soft">{{ tt('dl.cf.chineseMatch') }}</span>
              </div>
              <div class="muted mod-stats ellipsis">
                ↓ {{ formatNum(m.downloads) }} · {{ m.loaders.join(', ') || t('common.all') }} · {{ rangeOf(m.gameVersions) }}
              </div>
            </div>
          </div>
          <div v-if="!modResults.length" class="muted empty-hint">{{ modStatus }}</div>
        </div>

        <!-- 翻页放在列表之后（页面最底部），不再压在筛选栏上方 -->
        <div class="pane-footer pager">
          <button class="btn" :disabled="modPage <= 0" @click="searchMods(modPage - 1)">{{ t('common.prev') }}</button>
          <span class="muted">{{ modPage + 1 }} / {{ totalPages }}</span>
          <button class="btn" :disabled="modPage + 1 >= totalPages" @click="searchMods(modPage + 1)">{{ t('common.next') }}</button>
        </div>
      </div>

      <!-- ===================== 项目详情 ===================== -->
      <div v-else class="card pane">
        <button class="btn" style="align-self:flex-start" @click="view = 'list'">{{ t('download.backToList') }}</button>

        <div class="detail-head">
          <div class="detail-icon">
            <img v-if="activeMod?.icon" :src="activeMod.icon" alt="" />
          </div>
          <div class="detail-meta">
            <div class="detail-name ellipsis">{{ activeMod?.title }}</div>
            <div class="muted" style="font-size:12px;margin-top:6px;line-height:1.5">{{ activeMod?.description }}</div>
          </div>
        </div>

        <div class="filter-row" style="margin-top:16px">
          <span class="muted" style="align-self:center">{{ t('download.byGameVersion') }}</span>
          <ComboBox v-model="detailGameVersion" :options="gameVersionOptions" :placeholder="t('common.all')" clearable :clear-label="t('common.all')" @change="loadModVersions" />
          <span class="muted" style="align-self:center">{{ t('download.byLoader') }}</span>
          <ComboBox v-model="detailLoader" :options="loaderOptions" :placeholder="t('common.all')" clearable :clear-label="t('common.all')" @change="loadModVersions" />
        </div>

        <div class="filter-row" style="margin-top:12px">
          <span class="muted" style="align-self:center">{{ t('download.installTo') }}</span>
          <ComboBox v-model="installTarget" :options="targetOptions" :placeholder="t('download.pickVersion')" @change="installTargetTouched = true" />
        </div>

        <div class="pane-bottom">
          <button class="btn accent" style="padding:12px 0;font-size:15px;width:100%" :disabled="!activeFile || busy" @click="installMod(false)">
            {{ t('download.downloadSelected') }} → {{ folderName }}
          </button>
          <button v-if="!isCurseForgeActive" class="btn" style="margin-top:8px;padding:10px 0;width:100%" :disabled="!activeFile || busy" @click="installMod(true)">
            {{ t('download.downloadWithDeps') }}
          </button>
          <button v-if="modManualUrl" class="btn" style="margin-top:8px;padding:10px 0;width:100%" @click="openManualUrl">
            {{ tt('dl.cf.openWebsite') }}
          </button>
          <div class="progressbar" style="margin-top:12px"><span :style="{ width: modProgress + '%' }"></span></div>
          <div class="muted status">{{ modInstallStatus }}</div>
        </div>

        <div class="listbox pane-list">
          <div
            v-for="f in modFiles"
            :key="f.id"
            class="listbox-item"
            :class="{ selected: activeFile && activeFile.id === f.id }"
            @click="activeFile = f"
          >
            <div class="ellipsis" style="font-weight:600">{{ f.name }}</div>
            <div class="muted" style="font-size:11px;margin-top:2px">{{ f.gameVersions.join(', ') }} · {{ f.loaders.join(', ') }}</div>
            <div v-for="(d, i) in f.dependencies.filter(x => x.type === 'required')" :key="i" class="dep">
              {{ t('download.requiredDep') }}：{{ d.projectId || d.versionId }}
            </div>
          </div>
          <div v-if="!modFiles.length" class="muted empty-hint">{{ t('download.noFiles') }}</div>
        </div>
      </div>
            </div>
          </transition>
        </div>
        <div v-else key="pl" class="content-inner mode-layer">
          <div class="card pane">
            <PluginPanel />
          </div>
        </div>
      </transition>
    </div>
  </div>
</template>


<script setup>
import { ref, computed, watch, onMounted, onActivated, onBeforeUnmount } from 'vue'
import ComboBox from '../components/ui/ComboBox.vue'
import { store, persistSettings } from '../store/index.js'
import { t, locale } from '../i18n.js'
import { IMG } from '../assets.js'
import { searchMods as apiSearchMods, getModVersions, getGameVersions, LOADERS, PROJECT_TYPES } from '../services/modrinth.js'
import { searchCurseForge, getCurseForgeFiles, getCurseForgeCapability, setCurseForgeKey, installCurseForgeFile, cfClassIdFor } from '../services/curseforge.js'
import { mergeBrowseResults, computeChineseSearchScore } from '../services/browse-merge.js'
import { registerAgentHandler, unregisterAgentHandler } from '../services/aiAgent.js'
import { localizeCurseForgeCategoryLabels, translateQuery } from '../services/cf-category-i18n.js'
import { zh as dlCfZh, en as dlCfEn } from '../locales/download-cf.js'
import PluginPanel from './PluginPanel.vue'

function tt(key, params) {
  const dict = locale.value === 'en-US' ? dlCfEn : dlCfZh
  let text = dict[key]
  if (text == null) text = dlCfZh[key]
  if (text == null) return t(key, params)
  if (params) {
    for (const k of Object.keys(params)) text = text.split('{' + k + '}').join(String(params[k]))
  }
  return text
}

const mode = ref('download')
function toggleMode() {
  mode.value = mode.value === 'download' ? 'plugins' : 'download'
}

const categories = computed(() => [
  { id: 'game', label: t('download.cat.game') },
  { id: 'mod', label: t('download.cat.mod') },
  { id: 'pack', label: t('download.cat.pack') },
  { id: 'resource', label: t('download.cat.resource') },
  { id: 'shader', label: t('download.cat.shader') },
  { id: 'data', label: t('download.cat.data') }
])
const category = ref('game')
const view = ref('list')

const source = ref('all')
const CF_LOADER_TYPES = { forge: 1, cauldron: 2, liteloader: 3, fabric: 4, quilt: 5, neoforge: 6 }
const cfCapability = ref({ status: 'missing_key', configured: false, mirror: '', available: true })
const cfCapOpen = ref(false)
const cfKeyInput = ref('')
const cfKeySaving = ref(false)

const manifest = ref([])
const versionQuery = ref('')
const versionChip = ref('release')
const versionHint = ref(t('common.loading'))
const versionChips = computed(() => [
  { id: 'release', label: t('download.chip.release') },
  { id: 'snapshot', label: t('download.chip.snapshot') },
  { id: 'old', label: t('download.chip.old') },
  { id: 'april', label: t('download.chip.april') }
])
const APRIL_FOOLS = new Set(['15w14a','1.rv-pre1','3D Shareware v1.34','20w14infinite','22w13oneblockatatime','23w13a_or_b','24w14potato','25w14craftmine'])
const filteredVersions = computed(() => {
  const q = versionQuery.value.trim().toLowerCase()
  return manifest.value.filter((v) => {
    if (q && !v.id.toLowerCase().includes(q)) return false
    if (versionChip.value === 'release') return v.type === 'release'
    if (versionChip.value === 'snapshot') return v.type === 'snapshot'
    if (versionChip.value === 'old') return v.type === 'old_beta' || v.type === 'old_alpha'
    if (versionChip.value === 'april') return APRIL_FOOLS.has(v.id)
    return true
  })
})

const activeVersion = ref(null)
const loaders = computed(() => [
  { id: 'vanilla', label: t('download.loader.vanilla'), desc: t('download.loader.vanillaDesc') },
  { id: 'forge', label: t('download.loader.forge'), desc: t('download.loader.forgeDesc') },
  { id: 'neoforge', label: t('download.loader.neoforge'), desc: t('download.loader.neoforgeDesc') },
  { id: 'fabric', label: t('download.loader.fabric'), desc: t('download.loader.fabricDesc') },
  { id: 'quilt', label: t('download.loader.quilt'), desc: t('download.loader.quiltDesc') },
  { id: 'optifine', label: t('download.loader.optifine'), desc: t('download.loader.optifineDesc') }
])
const loader = ref('vanilla')
const loaderVersion = ref(null)
const loaderVersions = ref({})
const loaderHint = ref('')
const installing = ref(false)
const installProgress = ref(0)
const installStatus = ref(t('common.ready'))
const loaderVersionOptions = computed(() => loaderVersions.value[loader.value] || [])

function versionIcon(v) {
  if (!v) return IMG.grass
  if (APRIL_FOOLS.has(v.id)) return IMG.gold
  if (v.type === 'snapshot') return IMG.command
  if (v.type === 'old_beta' || v.type === 'old_alpha') return IMG.cobblestone
  return IMG.grass
}
function typeLabel(type) {
  if (type === 'snapshot') return t('download.chip.snapshot')
  if (type === 'old_beta' || type === 'old_alpha') return t('download.chip.old')
  return t('download.chip.release')
}
function formatDate(s) {
  if (!s) return '—'
  try { return new Date(s).toLocaleDateString() } catch { return '—' }
}

const catDirection = ref('fwd')
const catSwapName = computed(() => (catDirection.value === 'back' ? 'cat-back' : 'cat-fwd'))
const contentKey = computed(() => category.value + ':' + view.value)
// 下载中心 ↔ 插件市场的切换方向：进入插件市场从右侧推进，返回从左侧
const modeSwapName = computed(() => (mode.value === 'plugins' ? 'mode-right' : 'mode-left'))
watch(category, (newVal, oldVal) => {
  const from = categories.value.findIndex((c) => c.id === newVal)
  const to = categories.value.findIndex((c) => c.id === oldVal)
  if (from >= 0 && to >= 0) catDirection.value = from < to ? 'back' : 'fwd'
})

const categoryCache = new Map()
function switchCategory(id) {
  category.value = id
  view.value = 'list'
  if (id === 'game') return
  const cached = categoryCache.get(id)
  if (cached && cached.results.length) {
    modLoading.value = false
    modResults.value = cached.results
    modTotal.value = cached.total
    modStatus.value = cached.status
    searchMods(0, { background: true })
  } else {
    modLoading.value = true
    modResults.value = []
    searchMods(0)
  }
}

function openVersion(v) {
  activeVersion.value = v
  view.value = 'detail'
  loader.value = 'vanilla'
  loaderVersion.value = null
}
function selectLoader(id) {
  loader.value = id
  loaderVersion.value = null
  if (id !== 'vanilla') fetchLoaderVersions(id)
}
async function fetchLoaderVersions(id) {
  const gv = activeVersion.value?.id
  if (!gv) return
  loaderHint.value = t('common.loading')
  try {
    const list = await loadLoaderList(id, gv)
    loaderVersions.value = { ...loaderVersions.value, [id]: list }
    loaderVersion.value = list[0]?.value ?? null
    if (list.length) loaderHint.value = ''
    else loaderHint.value = id === 'optifine' ? t('download.loaderOptifineHint') : t('common.none')
  } catch {
    loaderVersions.value = { ...loaderVersions.value, [id]: [] }
    loaderHint.value = id === 'optifine' ? t('download.loaderOptifineHint') : t('common.none')
  }
}
async function loadLoaderList(id, gv) {
  try {
    if (window.electronAPI?.getLoaderVersions) return await window.electronAPI.getLoaderVersions(id, gv)
  } catch (e) { console.error('获取加载器版本失败', e) }
  return []
}
async function installVersion() {
  if (!activeVersion.value || installing.value) return
  const useLoader = loader.value && loader.value !== 'vanilla'
  if (useLoader && !loaderVersion.value) return
  installing.value = true
  installProgress.value = 2
  installStatus.value = t('download.preparing')
  try {
    const res = await window.electronAPI.installVersion(
      activeVersion.value.id,
      useLoader ? { loader: loader.value, loaderVersion: loaderVersion.value } : undefined
    )
    if (res?.success) {
      const id = res.versionId || activeVersion.value.id
      installProgress.value = 100
      installStatus.value = t('download.installedOk', { id })
      await refreshInstalled()
    } else {
      installProgress.value = 0
      installStatus.value = t('download.loadFailed', { msg: res?.error || '' })
    }
  } catch (e) {
    installProgress.value = 0
    installStatus.value = t('download.loadFailed', { msg: e?.message || e })
  } finally {
    installing.value = false
  }
}
async function refreshInstalled() {
  try {
    if (!window.electronAPI?.getInstalledVersions) return
    store.versions = await window.electronAPI.getInstalledVersions()
    if (!store.selectedVersionId && store.versions.length) store.selectedVersionId = store.versions[0].id
  } catch { /* 忽略 */ }
}

const PAGE_SIZE = 10
const modQuery = ref('')
const modGameVersion = ref(null)
const modLoader = ref(null)
const modResults = ref([])
const modStatus = ref(t('common.loading'))
const modLoading = ref(false)
const modPage = ref(0)
const modTotal = ref(0)
const modFiles = ref([])
const activeMod = ref(null)
const detailGameVersion = ref(null)
const detailLoader = ref(null)
const installTarget = ref(null)
const installTargetTouched = ref(false)
const activeFile = ref(null)
const busy = ref(false)
const modProgress = ref(0)
const modInstallStatus = ref('')
const modManualUrl = ref('')
const gameVersionOptions = ref([])
const loaderOptions = LOADERS

const totalPages = computed(() => Math.max(1, Math.ceil(modTotal.value / PAGE_SIZE)))
const targetOptions = computed(() => store.versions.map((v) => ({ label: v.id, value: v.id })))
const projectType = computed(() => PROJECT_TYPES[category.value]?.id || '')
const folderName = computed(() => PROJECT_TYPES[category.value]?.folder || 'mods')
const cfClassId = computed(() => cfClassIdFor(category.value))
const isCurseForgeActive = computed(() => activeMod.value?.provider === 'curseforge')
const translateResult = computed(() => translateQuery(modQuery.value.trim()))
const showChineseHint = computed(() => source.value !== 'modrinth' && translateResult.value.matched.length > 0)
const chineseHintText = computed(() => tt('dl.cf.chineseHint', { terms: translateResult.value.rewritten.slice(0, 3).join(', ') }))
const isChinese = computed(() => /[\u3400-\u9fff\uf900-\ufaff]/.test(modQuery.value))

function isChineseMatch(m) { return isChinese.value && computeChineseSearchScore(modQuery.value, m) > 0 }
function localizedCategory(m) {
  if (!m || m.provider !== 'curseforge') return ''
  return localizeCurseForgeCategoryLabels(m.categories || [])[0] || ''
}
function cfLoaderType(loaderId) { return loaderId ? CF_LOADER_TYPES[loaderId] : undefined }
function formatNum(n) {
  if (n == null) return '0'
  if (n >= 1e8) return (n / 1e8).toFixed(1) + '亿'
  if (n >= 1e4) return (n / 1e4).toFixed(1) + '万'
  return String(n)
}
function rangeOf(versions) {
  if (!versions || !versions.length) return t('common.all')
  if (versions.length === 1) return versions[0]
  return versions[versions.length - 1] + ' – ' + versions[0]
}

/**
 * 请求序号：快速切分类 / 切来源时，先发的慢请求可能后到，
 * 把新结果覆盖回旧的。每次发出请求自增，回来时序号不是最新的就丢弃。
 */
let searchSeq = 0
let modVersionSeq = 0

async function searchMods(page = 0, opts = {}) {
  const background = opts.background === true
  const seq = ++searchSeq
  modPage.value = Math.max(0, page)
  if (!background) {
    if (!modResults.value.length) modLoading.value = true
    modStatus.value = tt('dl.cf.searching')
  }
  const q = modQuery.value.trim()
  const translated = translateQuery(q)
  const query = translated.rewritten.length ? translated.rewritten[0] : q
  const offset = modPage.value * PAGE_SIZE
  const runModrinth = () => apiSearchMods({ query, gameVersion: modGameVersion.value || '', loader: modLoader.value || '', projectType: projectType.value, offset, limit: PAGE_SIZE })
  const runCurseForge = () => searchCurseForge({ classId: cfClassId.value, searchFilter: query, gameVersion: modGameVersion.value || '', modLoaderType: cfLoaderType(modLoader.value), index: offset, pageSize: PAGE_SIZE })
  // 过期响应：只丢弃对 UI 的写入，本地缓存不写
  const stale = () => seq !== searchSeq
  try {
    if (source.value === 'modrinth') {
      const r = await runModrinth()
      if (stale()) return
      modResults.value = r.hits || []
      modTotal.value = r.total || 0
      modStatus.value = r.total ? t('download.results', { n: r.total }) : t('download.noResults')
      return
    }
    if (source.value === 'curseforge') {
      const r = await runCurseForge()
      if (stale()) return
      modResults.value = r.hits || []
      modTotal.value = r.total || 0
      if (r.unavailable) modStatus.value = tt('dl.cf.unavailable')
      else modStatus.value = r.total ? t('download.results', { n: r.total }) : t('download.noResults')
      return
    }
    const [mr, cf] = await Promise.all([runModrinth(), runCurseForge()])
    if (stale()) return
    const merged = mergeBrowseResults({ modrinthHits: mr.hits || [], curseForgeHits: cf.hits || [], query: q, sort: 'downloads', limit: PAGE_SIZE })
    modResults.value = merged
    modTotal.value = (mr.total || 0) + (cf.total || 0)
    if (merged.length) modStatus.value = tt('dl.cf.mergedResults', { n: modTotal.value })
    else modStatus.value = tt('dl.cf.noResults')
    mergeCrossPlatformTags(modResults.value)
  } catch (e) {
    if (stale()) return
    if (!background) {
      modResults.value = []
      modTotal.value = 0
      modStatus.value = t('download.loadFailed', { msg: e?.message || e })
    }
  } finally {
    if (!stale() && !background) modLoading.value = false
  }
  if (!stale() && (modResults.value || []).length) {
    categoryCache.set(category.value, { results: modResults.value.slice(), total: modTotal.value, status: modStatus.value })
  }
}

const verifyCache = new Map()
function normalizeTitle(title) {
  let s = String(title || '')
  let prev
  do { prev = s; s = s.replace(/[（(][^（）()]*[）)]/g, '') } while (s !== prev)
  return s.toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]+/g, '')
}
async function existsOnModrinth(title) {
  const r = await apiSearchMods({ query: title, projectType: projectType.value, limit: 10 })
  return (r.hits || []).some((h) => normalizeTitle(h.title) === normalizeTitle(title))
}
async function existsOnCurseForge(title) {
  const r = await searchCurseForge({ classId: cfClassId.value, searchFilter: title, pageSize: 10 })
  return (r.hits || []).some((h) => normalizeTitle(h.title) === normalizeTitle(title))
}
async function mergeCrossPlatformTags(items) {
  const singles = (items || []).filter((i) => Array.isArray(i.sources) && i.sources.length === 1 && i.title)
  if (!singles.length) return
  let cursor = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (cursor < singles.length) {
      const item = singles[cursor++]
      const norm = normalizeTitle(item.title)
      if (!norm) continue
      let tagSet = verifyCache.get(norm)
      if (!tagSet) {
        tagSet = new Set()
        try {
          if (item.provider === 'modrinth') { if (await existsOnCurseForge(item.title)) tagSet.add('CurseForge') }
          else { if (await existsOnModrinth(item.title)) tagSet.add('Modrinth') }
        } catch { /* 忽略 */ }
        verifyCache.set(norm, tagSet)
      }
      if (tagSet.size) for (const tag of tagSet) if (!item.sources.includes(tag)) item.sources.push(tag)
    }
  }))
}

function switchSource(s) {
  if (source.value === s) return
  source.value = s
  searchMods(0)
}

function openMod(m) {
  activeMod.value = m
  view.value = 'detail'
  detailGameVersion.value = null
  detailLoader.value = null
  modManualUrl.value = ''
  if (!installTargetTouched.value) installTarget.value = store.selectedVersionId || null
  loadModVersions()
}

async function loadModVersions() {
  if (!activeMod.value) return
  const seq = ++modVersionSeq
  modFiles.value = []
  activeFile.value = null
  modManualUrl.value = ''
  modInstallStatus.value = t('download.fetchingFiles')
  const isCf = activeMod.value.provider === 'curseforge'
  try {
    const files = isCf
      ? await getCurseForgeFiles(activeMod.value.id, { gameVersion: detailGameVersion.value || '', modLoaderType: cfLoaderType(detailLoader.value) })
      : await getModVersions(activeMod.value.id, { gameVersion: detailGameVersion.value || '', loader: detailLoader.value || '' })
    // 切换详情页筛选项时旧请求可能后到，丢弃过期结果
    if (seq !== modVersionSeq) return
    modFiles.value = files
    activeFile.value = files[0] || null
    if (files.length) modInstallStatus.value = isCf ? tt('dl.cf.files', { n: files.length }) : t('download.fileCount', { n: files.length })
    else modInstallStatus.value = isCf ? tt('dl.cf.noFiles') : t('download.noFiles')
  } catch (e) {
    if (seq !== modVersionSeq) return
    modInstallStatus.value = t('download.loadFailed', { msg: e?.message || e })
  }
}

async function installMod(withDeps) {
  if (!activeFile.value || busy.value) return
  const primary = activeFile.value.files?.find((f) => f.primary) || activeFile.value.files?.[0]
  if (!primary) { modInstallStatus.value = t('download.noFiles'); return }
  const target = installTarget.value || store.selectedVersionId
  if (!target) { modInstallStatus.value = t('download.noTarget'); return }
  const kind = projectType.value || 'mod'
  if (activeMod.value?.provider === 'curseforge') {
    busy.value = true
    modProgress.value = 5
    modManualUrl.value = ''
    modInstallStatus.value = tt('dl.cf.gettingUrl')
    try {
      const res = await installCurseForgeFile({ projectId: activeMod.value.id, fileId: activeFile.value.id, filename: primary.filename, size: primary.size, kind, versionId: target, websiteUrl: activeMod.value.websiteUrl })
      if (res?.needsManual) {
        modProgress.value = 0
        modManualUrl.value = res.websiteUrl || ''
        modInstallStatus.value = tt('dl.cf.manual')
        return { success: false, needsManual: true, websiteUrl: res.websiteUrl || '', error: '该模组禁止第三方分发，需手动下载' }
      }
      if (!res?.success) throw new Error(res?.error || 'install failed')
      modProgress.value = 100
      modInstallStatus.value = tt('dl.cf.installed', { dir: res.dir || folderName.value })
      return { success: true, dir: res.dir || folderName.value }
    } catch (e) {
      modProgress.value = 0
      modInstallStatus.value = tt('dl.cf.installFailed', { msg: e?.message || e })
      return { success: false, error: e?.message || String(e) }
    } finally { busy.value = false }
  }
  const useDeps = !!withDeps && kind === 'mod' && !!activeMod.value?.id
  busy.value = true
  modProgress.value = 5
  modInstallStatus.value = t(useDeps ? 'download.resolvingDeps' : 'download.preparing')
  try {
    const payload = useDeps
      ? { withDeps: true, kind: 'mod', versionId: target, projectId: activeMod.value.id, modVersionId: activeFile.value.id || '', gameVersion: detailGameVersion.value || modGameVersion.value || '', loader: detailLoader.value || modLoader.value || '', filename: primary.filename }
      : { url: primary.url, filename: primary.filename, size: primary.size, kind, versionId: target }
    const res = await window.electronAPI.installProjectFile(payload)
    if (!res?.success) throw new Error(res?.error || 'install failed')
    modProgress.value = 100
    const deps = (activeFile.value.dependencies || []).filter((d) => d.type === 'required').length
    modInstallStatus.value = useDeps ? t('download.withDeps', { name: res.filename || primary.filename, n: deps }) : t('download.installedTo', { dir: res.dir })
    return { success: true, filename: res.filename || primary.filename, dir: res.dir }
  } catch (e) {
    modProgress.value = 0
    modInstallStatus.value = t('download.loadFailed', { msg: e?.message || e })
    return { success: false, error: e?.message || String(e) }
  } finally { busy.value = false }
}

function openManualUrl() {
  if (modManualUrl.value && window.electronAPI?.openExternal) window.electronAPI.openExternal(modManualUrl.value)
}

async function refreshCapability() {
  try { cfCapability.value = await getCurseForgeCapability() }
  catch { cfCapability.value = { status: 'missing_key', configured: false, mirror: '', available: false } }
}

const AGENT_TYPE_TO_CATEGORY = { mod: 'mod', modpack: 'pack', resourcepack: 'resource', shader: 'shader', datapack: 'data' }
const agentSearchCache = new Map()

function detectLoaderFromId(id) {
  const s = String(id || '').trim()
  if (!s) return { gameVersion: '', loader: '' }
  let m = s.match(/^fabric-loader-[\d.]+-(.+)$/i); if (m) return { gameVersion: m[1], loader: 'fabric' }
  m = s.match(/^quilt-loader-[\d.]+-(.+)$/i); if (m) return { gameVersion: m[1], loader: 'quilt' }
  m = s.match(/^(.+?)-forge-[\d.]+$/i); if (m) return { gameVersion: m[1], loader: 'forge' }
  m = s.match(/^(.+?)-Optifine_/i); if (m) return { gameVersion: m[1], loader: 'optifine' }
  if (/^neoforge-[\d.]+$/i.test(s)) return { gameVersion: '', loader: 'neoforge' }
  if (/^\d+\.\d+/.test(s)) return { gameVersion: s, loader: '' }
  return { gameVersion: '', loader: '' }
}
async function detectInstanceMeta(id) {
  const s = String(id || '').trim()
  if (!s) return { gameVersion: '', loader: '', loaderVersion: '' }
  try {
    const meta = await window.electronAPI?.getInstanceMeta?.(s)
    if (meta && (meta.gameVersion || meta.loader)) {
      return { gameVersion: meta.gameVersion || '', loader: meta.loader === 'vanilla' ? '' : meta.loader || '', loaderVersion: meta.loaderVersion || '' }
    }
  } catch { /* 忽略 */ }
  return { ...detectLoaderFromId(s), loaderVersion: '' }
}

async function agentSearch(args = {}) {
  const type = String(args.projectType || 'mod')
  const cat = AGENT_TYPE_TO_CATEGORY[type] || 'mod'
  const src = ['all', 'modrinth', 'curseforge'].includes(args.source) ? args.source : 'all'
  const q = String(args.query || '').trim()
  category.value = cat
  view.value = 'list'
  source.value = src
  const info = await detectInstanceMeta(store.selectedVersionId)
  modGameVersion.value = info.gameVersion || null
  if (info.loader && LOADERS.some((l) => l.value === info.loader)) modLoader.value = info.loader
  else modLoader.value = null
  modQuery.value = q
  await searchMods(0)
  agentSearchCache.clear()
  const list = (modResults.value || []).slice(0, 20)
  for (const item of list) agentSearchCache.set(String(item.id), item)
  const brief = list.slice(0, 10).map((m) => ({ projectId: String(m.id), provider: m.provider || (m.sources?.includes('CurseForge') ? 'curseforge' : 'modrinth'), title: m.title, description: (m.description || '').slice(0, 80), downloads: m.downloads || 0, sources: m.sources || [] }))
  return { message: '已在下载页搜索「' + q + '」，共 ' + (modResults.value || []).length + ' 条结果', results: brief }
}

async function agentInstall(args = {}) {
  const projectId = String(args.projectId || '')
  const type = String(args.projectType || 'mod')
  const withDeps = args.withDeps !== false
  if (!projectId) return '缺少 projectId'
  const cat = AGENT_TYPE_TO_CATEGORY[type] || 'mod'
  category.value = cat
  let mod = agentSearchCache.get(projectId)
  if (!mod) mod = (modResults.value || []).find((m) => String(m.id) === projectId)
  if (!mod) return '未找到项目 ' + projectId + '，请先用 search_downloads 搜索'
  await openMod(mod)
  if (!activeFile.value) return '项目「' + (mod.title || projectId) + '」没有匹配当前版本的可用文件'
  const fileName = activeFile.value.name || activeFile.value.filename || ''
  const res = await installMod(withDeps)
  if (res && res.success) return '已安装「' + (mod.title || projectId) + '」' + (fileName ? '（' + fileName + '）' : '') + '到当前实例'
  if (res && res.needsManual) return '「' + (mod.title || projectId) + '」禁止第三方分发，需手动下载：' + (res.websiteUrl || '')
  return '安装失败：' + ((res && res.error) || '未知错误')
}

async function agentSearchVersions(args = {}) {
  const q = String(args.query || '').trim().toLowerCase()
  category.value = 'game'
  view.value = 'list'
  if (!manifest.value || !manifest.value.length) {
    try { const m = await window.electronAPI.getManifest(); manifest.value = m.versions || [] } catch { /* 忽略 */ }
  }
  const all = manifest.value || []
  const hits = q ? all.filter((v) => String(v.id).toLowerCase().includes(q)) : all.filter((v) => v.type === 'release')
  const brief = hits.slice(0, 12).map((v) => ({ id: v.id, type: v.type }))
  return { message: q ? '找到 ' + hits.length + ' 个匹配「' + q + '」的版本' : '最近的正式版如下', versions: brief }
}

async function agentInstallGame(args = {}) {
  const gv = String(args.gameVersion || '').trim()
  const loaderId = String(args.loader || 'vanilla').toLowerCase()
  if (!gv) return '缺少 gameVersion'
  if (!manifest.value || !manifest.value.length) {
    try { const m = await window.electronAPI.getManifest(); manifest.value = m.versions || [] } catch { /* 忽略 */ }
  }
  const ver = (manifest.value || []).find((v) => String(v.id) === gv) || { id: gv, type: 'release' }
  category.value = 'game'
  view.value = 'detail'
  openVersion(ver)
  if (loaderId !== 'vanilla') {
    if (!['fabric', 'forge', 'neoforge', 'quilt', 'optifine'].includes(loaderId)) return '不支持的加载器：' + loaderId
    selectLoader(loaderId)
    await fetchLoaderVersions(loaderId)
    if (!loaderVersion.value) return gv + ' 没有可用的 ' + loaderId + ' 版本'
  }
  installVersion().catch(() => {})
  const label = gv + (loaderId !== 'vanilla' ? ' + ' + loaderId : '')
  return '已开始安装 ' + label + '，进度见右下角下载坞'
}

async function agentInstallModpack(args = {}) {
  const zipPath = String(args.zipPath || '').trim()
  if (!zipPath) return '缺少整合包路径'
  const instanceId = String(args.instanceId || store.selectedVersionId || '')
  window.electronAPI.importModpack({ zipPath, instanceId, includeOptional: false }).catch(() => {})
  return '已开始导入整合包，进度见右下角下载坞'
}

async function agentGenerateModpack(args = {}) {
  const description = String(args.description || '').trim()
  if (!description) return '缺少 description'
  let gameVersion = String(args.gameVersion || '').trim()
  let loader = String(args.loader || '').toLowerCase()
  const instanceId = String(store.selectedVersionId || '')
  if (instanceId && (!gameVersion || !loader)) {
    try {
      const meta = await window.electronAPI.getInstanceMeta?.(instanceId)
      if (meta) {
        if (!gameVersion && meta.gameVersion) gameVersion = String(meta.gameVersion)
        if (!loader && meta.loader && meta.loader !== 'vanilla') loader = String(meta.loader)
      }
    } catch { /* 忽略 */ }
  }
  if (!gameVersion) return '请先选择一个已安装的版本（或告诉我要给哪个游戏版本做整合包）'
  if (!loader) loader = 'fabric'
  let plan
  try { plan = await window.electronAPI.generateAiModpack(description, gameVersion, loader) }
  catch (e) { return '生成清单失败：' + (e?.message || String(e)) }
  if (!plan || !plan.mods?.length) return '未能生成整合包清单（可能网络异常或没有匹配的模组）'
  window.electronAPI.installAiModpack({ instanceId, gameVersion: plan.gameVersion, loader: plan.loader, mods: plan.mods }).catch(() => {})
  const themes = (plan.themes || []).join(' / ')
  const modList = plan.mods.map((m) => m.title).slice(0, 6).join('、')
  const more = plan.mods.length > 6 ? ' 等' : ''
  return '已开始安装「' + themes + '」主题整合包（共 ' + plan.mods.length + ' 个模组）：' + modList + more + '。游戏版本：' + plan.gameVersion + ' / 加载器：' + plan.loader + '。安装进度见右下角下载坞，预计需要几分钟。'
}

let uninstallInstallProgress = null

onMounted(async () => {
  registerAgentHandler('search_downloads', agentSearch)
  registerAgentHandler('install_download', agentInstall)
  registerAgentHandler('search_versions', agentSearchVersions)
  registerAgentHandler('install_game', agentInstallGame)
  registerAgentHandler('install_modpack', agentInstallModpack)
  registerAgentHandler('generate_modpack', agentGenerateModpack)

  versionHint.value = t('common.loading')
  try {
    const m = await window.electronAPI.getManifest()
    manifest.value = m.versions || []
    versionHint.value = t('download.noResults')
  } catch (e) {
    versionHint.value = t('download.loadFailed', { msg: e?.message || e })
  }
  try {
    gameVersionOptions.value = (await getGameVersions()).map((v) => ({ label: v, value: v }))
  } catch { gameVersionOptions.value = [] }
  refreshCapability()
  await refreshInstalled()
  installTarget.value = store.selectedVersionId || null
  installTargetTouched.value = false

  if (window.electronAPI?.onInstallProgress) {
    uninstallInstallProgress = window.electronAPI.onInstallProgress((msg) => {
      if (!msg || !installing.value) return
      if (msg.message) installStatus.value = msg.message
      if (msg.percent != null) installProgress.value = Math.max(0, Math.min(100, Math.round(msg.percent)))
    })
  }
})

onActivated(() => {
  refreshInstalled()
  if (!installTargetTouched.value) installTarget.value = store.selectedVersionId || null
})

onBeforeUnmount(() => {
  if (typeof uninstallInstallProgress === 'function') uninstallInstallProgress()
  unregisterAgentHandler('search_downloads', agentSearch)
  unregisterAgentHandler('install_download', agentInstall)
  unregisterAgentHandler('search_versions', agentSearchVersions)
  unregisterAgentHandler('install_game', agentInstallGame)
  unregisterAgentHandler('install_modpack', agentInstallModpack)
  unregisterAgentHandler('generate_modpack', agentGenerateModpack)
})
</script>

<style scoped>
.panel-launch { grid-template-columns:280px 16px 1fr;height:100%;display:grid }
.version-row { align-items:center;gap:8px;display:flex }
.empty-hint { padding:16px 10px;font-size:12px }
.status { word-break:break-all;margin-top:12px;font-size:12px }
.badge-on { color:#57b36b;background:#57b36b2e }
.badge-off { color:var(--text-muted);background:#9696962e }
.panel-download { flex-direction:column;gap:12px;height:100%;min-height:0;display:flex }
/* 顶部工具条：原左侧卡片并入主页面后，分类改为可换行的横排标签 */
.dl-bar { flex-direction:column;gap:10px;flex-shrink:0;padding:14px 18px 12px;display:flex }
.dl-bar-head { justify-content:space-between;align-items:center;gap:12px;display:flex }
.dl-bar-head > .title-lg { white-space:nowrap;flex-shrink:0 }
.dl-tabs { flex-wrap:wrap;gap:8px;display:flex }
.dl-tab { border:1px solid rgba(var(--border-rgb), .9);background:rgba(var(--surface-alt-rgb), .5);color:var(--text-muted);cursor:pointer;border-radius: 12px;padding:6px 14px;font-size:13px;transition:background .15s,color .15s,border-color .15s }
.dl-tab:hover { color:var(--text);border-color:var(--accent-line) }
.dl-tab.active { background:var(--accent-fill);border-color:var(--accent-fill);color:#fff }
.mode-toggle { border:1px solid rgba(var(--border-rgb), .9);background:rgba(var(--surface-alt-rgb), .6);width:26px;height:26px;color:var(--text-muted);cursor:pointer;border-radius: 12px;flex-shrink:0;justify-content:center;align-items:center;transition:background .15s,color .15s,border-color .15s,transform .12s;display:inline-flex }
.mode-toggle:hover { background:var(--accent-soft);border-color:var(--accent-line);color:var(--accent) }
.mode-toggle:active { transform:scale(.94) }
.mode-text-enter-active,.mode-text-leave-active { transition:opacity calc(.18s * var(--anim-scale,1)),transform calc(.18s * var(--anim-scale,1)) }
.mode-text-enter-from { opacity:0;transform:translateY(4px) }
.mode-text-leave-to { opacity:0;transform:translateY(-4px) }
.mode-list-enter-active,.mode-list-leave-active { transition:opacity calc(.22s * var(--anim-scale,1)),transform calc(.22s * var(--anim-scale,1)) }
.mode-list-enter-from { opacity:0;transform:translate(-8px) }
.mode-list-leave-to { opacity:0;transform:translate(8px) }
/* 下载中心 ↔ 插件市场：旧视图绝对定位叠层，新旧交叉过渡 + 方向位移 + 轻微缩放 */
.mode-layer { position:relative }
.mode-right-enter-active,.mode-left-enter-active {
  z-index:2;
  transition:
    opacity calc(.34s * var(--anim-scale,1)) ease,
    transform calc(.34s * var(--anim-scale,1)) cubic-bezier(.22,1,.36,1);
}
.mode-right-leave-active,.mode-left-leave-active {
  position:absolute;
  inset:0;
  z-index:1;
  pointer-events:none;
  transition:
    opacity calc(.24s * var(--anim-scale,1)) ease,
    transform calc(.24s * var(--anim-scale,1)) ease;
}
.mode-right-enter-from { opacity:0;transform:translateX(34px) scale(.988) }
.mode-right-leave-to { opacity:0;transform:translateX(-24px) scale(.982) }
.mode-left-enter-from { opacity:0;transform:translateX(-34px) scale(.988) }
.mode-left-leave-to { opacity:0;transform:translateX(24px) scale(.982) }
.col-content { flex:1;min-width:0;min-height:0;position:relative }
.content-inner { flex-direction:column;height:100%;display:flex;position:relative }
/* 分类切换（游戏本体 / 模组 / 整合包…）：旧内容绝对定位叠层淡出，
 * 新内容按导航方向从侧向推入，避免生硬直切。 */
.cat-fwd-enter-active,.cat-back-enter-active {
  z-index:2;
  transition:
    opacity calc(.3s * var(--anim-scale,1)) ease,
    transform calc(.3s * var(--anim-scale,1)) cubic-bezier(.22,1,.36,1);
}
.cat-fwd-leave-active,.cat-back-leave-active {
  position:absolute;
  inset:0;
  z-index:1;
  pointer-events:none;
  transition:
    opacity calc(.22s * var(--anim-scale,1)) ease,
    transform calc(.22s * var(--anim-scale,1)) ease;
}
.cat-fwd-enter-from { opacity:0;transform:translateX(26px) scale(.992) }
.cat-fwd-leave-to { opacity:0;transform:translateX(-18px) scale(.992) }
.cat-back-enter-from { opacity:0;transform:translateX(-26px) scale(.992) }
.cat-back-leave-to { opacity:0;transform:translateX(18px) scale(.992) }
.pane { flex-direction:column;height:100%;display:flex;overflow:hidden }
.pane-plain { flex-direction:column;height:100%;display:flex }
.pane-top { flex-direction:column;display:flex }
.pane-list { flex:1;min-height:0;margin-top:8px }
/* 版本列表在上方「正式版 / 预览版」切换时交叉过渡，避免整列瞬间替换 */
.v-list-wrap { flex:1;min-height:0;margin-top:8px;display:flex;position:relative }
.v-list-wrap .pane-list { flex:1;min-width:0;margin-top:0 }
.chip-swap-enter-active {
  transition:
    opacity calc(.3s * var(--anim-scale,1)) ease,
    transform calc(.3s * var(--anim-scale,1)) cubic-bezier(.22,1,.36,1);
}
.chip-swap-leave-active {
  position:absolute;
  inset:0;
  pointer-events:none;
  transition:
    opacity calc(.2s * var(--anim-scale,1)) ease,
    transform calc(.2s * var(--anim-scale,1)) ease;
}
.chip-swap-enter-from { opacity:0;transform:translateY(10px) scale(.995) }
.chip-swap-leave-to { opacity:0;transform:translateY(-8px) scale(.998) }
.skeleton-row { background:rgba(var(--surface-alt-rgb), .35);border-radius: 12px;align-items:flex-start;gap:10px;margin-bottom:6px;padding:10px 12px;display:flex }
.skeleton-icon { background:rgba(var(--border-rgb), .35);border-radius: 12px;flex:0 0 40px;width:40px;height:40px }
.skeleton-lines { flex-direction:column;flex:1;gap:8px;min-width:0;padding-top:4px;display:flex }
.skeleton-line { background:rgba(var(--border-rgb), .35);border-radius: 8px;height:10px }
.skeleton-line.w60 { width:60% }
.skeleton-line.w90 { width:90% }
.pane-bottom { margin-top:16px }
.pane-scroll { flex:1;min-height:0;margin-top:24px;overflow-y:auto }
.chips { flex-wrap:wrap;margin-top:10px;display:flex }
.count-text { margin:0 0 8px 2px;font-size:11px }
.empty-hint { padding:16px 10px;font-size:12px }
.loader-warn { margin-top:6px;font-size:11px }
.version-row { align-items:center;gap:10px;display:flex }
.v-icon { object-fit:contain;width:30px;height:30px;image-rendering:pixelated }
.v-body { flex:1;min-width:0 }
.v-id { font-size:14px;font-weight:600 }
.v-sub { margin-top:3px;font-size:11px }
.v-install { color:var(--accent);opacity:.7;font-size:12px }
.listbox-item.selected .v-install { color:#fff;opacity:.9 }
.detail-head { background:var(--surface-alt);border-radius: 16px;gap:18px;margin-top:16px;padding:20px;display:flex }
.detail-icon { background:var(--surface);border-radius: 18px;flex:0 0 64px;justify-content:center;align-items:center;width:64px;height:64px;display:flex;overflow:hidden }
.detail-icon img { object-fit:contain;width:52px;height:52px;image-rendering:pixelated }
.detail-meta { min-width:0 }
.detail-name { font-size:28px;font-weight:700 }
.detail-tags { align-items:center;margin-top:10px;display:flex }
.filter-row { grid-template-columns:auto 1fr auto 1fr;align-items:center;gap:8px;margin-top:8px;display:grid }
.filter-row .combobox { justify-self:start;width:200px }
.filter-row>:first-child { grid-column:1 }
.filter-row>:nth-child(2) { grid-column:2 }
.filter-row>:nth-child(3) { grid-column:3 }
.filter-row>:nth-child(4) { grid-column:4 }
/* 搜索行：输入框吃掉剩余宽度，按钮紧贴其右侧，永不换行 */
.search-row { display:flex;align-items:center;gap:8px }
.search-row .textbox { flex:1;min-width:0 }
.search-row .search-btn { flex:0 0 auto }
/* 翻页固定贴在列表结束之后 */
.pane-footer { display:flex;justify-content:center;align-items:center;gap:14px;margin-top:12px }
.mod-row { align-items:flex-start;gap:10px;display:flex }
.mod-icon { background:var(--surface-alt);border-radius: 12px;flex:0 0 40px;width:40px;height:40px;overflow:hidden }
.mod-icon img { object-fit:cover;width:100%;height:100% }
.mod-body { flex:1;min-width:0 }
.mod-title { font-weight:600 }
.mod-desc { margin-top:2px;font-size:11px }
.mod-sources { gap:5px;margin-top:3px;display:flex }
.mod-stats { margin-top:3px;font-size:10px }
.listbox-item.selected .mod-desc,.listbox-item.selected .mod-stats { color:#fffc }
.dep { color:var(--warn);background:var(--warn-fill);border-radius: 6px;align-self:flex-start;margin-top:3px;padding:2px 6px;font-size:10px;display:inline-block }
.pager { justify-content:center;align-items:center;gap:14px;display:flex }
.status { word-break:break-all;margin-top:12px;font-size:12px }
.source-row { align-items:center;gap:10px;margin-top:10px;display:flex }
.source-label { font-size:12px }
.cf-cn-hint { margin:6px 0 0 2px;font-size:11px }
.panel-account { height:100%;overflow-y:auto }
.status { word-break:break-all;margin-top:10px;font-size:12px }
.seg { background:var(--surface-alt);border-radius: 12px;align-self:flex-start;gap:3px;padding:3px;display:inline-flex }
.seg-btn { color:var(--text-muted);cursor:pointer;background:0 0;border:none;border-radius: 9px;padding:7px 14px;font-size:13px;transition:background .12s,color .12s }
.seg-btn:hover { color:var(--text) }
.seg-btn.active { background:var(--accent-fill);color:#fff }
.seg.small .seg-btn { padding:5px 10px;font-size:12px }
.panel-personalize { height:100%;overflow-y:auto }
.status { word-break:break-all;min-height:16px;margin-top:14px;font-size:12px }
.panel-ai { flex-direction:column;height:100%;display:flex;position:relative;overflow:hidden }
.panel-settings { height:100%;overflow-y:auto }
.status { word-break:break-all;margin-top:18px;font-size:12px }
.panel-toolbox { flex-direction:column;gap:14px;height:100%;padding-bottom:24px;display:flex;overflow-y:auto }
.status-bar { padding-top:8px;font-size:12px }
.panel-lab { flex-direction:column;gap:14px;height:100%;padding-bottom:24px;display:flex;overflow-y:auto }
.panel-mp { flex-direction:column;height:100%;padding-bottom:24px;display:flex;overflow-y:auto }
.panel-more { height:100%;overflow-y:auto }
html.media-mode .btn,html.media-mode .textbox,html.media-mode .chip,html.media-mode .vnav,html.media-mode .listbox-item,html.media-mode .badge,html.media-mode .progressbar,html.media-mode .stage-item,html.media-mode .loader-card .radio,html.media-mode .checkbox .box,html.media-mode .switch .track { transition:background .16s }
html.media-mode .listbox-item.selected .muted { color:#ffffffc7 }
.listbox { background:var(--surface);border:1px solid var(--border);border-radius: var(--radius-lg);padding:8px;overflow-y:auto }
.listbox-item { cursor:pointer;border-radius: var(--radius-md);padding:8px 10px;transition:background .12s,box-shadow .12s }
.listbox-item:hover { background:var(--accent-soft);box-shadow:inset 0 0 0 1px var(--accent-line) }
.listbox-item.selected { background:var(--accent-fill);color:var(--on-accent) }
.listbox-item.selected .muted { color:#fffc }
.progressbar { background:var(--surface-alt);border-radius: 6px;width:100%;height:6px;overflow:hidden }
.progressbar>span { background:linear-gradient(90deg, var(--accent), var(--accent-hover));border-radius: 6px;height:100%;transition:width .25s;display:block }
.progressbar.thick { border-radius: 8px;height:10px }
.progressbar.indeterminate>span { animation:1.1s ease-in-out infinite pb-slide;width:35%!important }
.chip { background:var(--surface);border:1px solid var(--border);color:var(--text-muted);cursor:pointer;border-radius: 12px;margin:0 8px 8px 0;padding:8px 16px;font-size:13px;transition:background .12s,color .12s,border-color .12s }
.chip:hover { background:var(--accent-soft);border-color:var(--accent-line);color:var(--text) }
.chip.active { background:var(--accent-fill);border-color:var(--accent);color:var(--on-accent) }
.loader-card { background:var(--surface-alt);cursor:pointer;border:1.5px solid #0000;border-radius: 14px;gap:12px;margin-bottom:8px;padding:14px;transition:background .12s,border-color .12s;display:flex }
.loader-card:hover { background:var(--accent-soft) }
.loader-card.active { border-color:var(--accent);background:var(--accent-soft) }
.loader-card .radio { border:1.5px solid var(--border);border-radius: 50%;flex:0 0 18px;justify-content:center;align-items:center;width:18px;height:18px;margin-top:2px;transition:border-color .12s;display:flex }
.loader-card.active .radio { border-color:var(--accent) }
.loader-card .radio i { background:var(--accent-fill);border-radius: 50%;width:8px;height:8px;transition:transform .12s;transform:scale(0) }
.loader-card.active .radio i { transform:scale(1) }
.loader-card .body { flex:1;min-width:0 }
.badge { background:var(--surface-alt);color:var(--text-muted);border-radius: 6px;padding:1px 5px;font-size:10px;display:inline-block }
.badge.accent { background:var(--accent-fill);color:var(--on-accent) }
.badge.soft { background:var(--accent-soft);color:var(--accent) }
.segmented { background:var(--surface-alt);box-shadow:inset 0 0 0 1px var(--border);border-radius: 13px;padding:3px;display:inline-flex }
.segmented .seg { color:var(--text-muted);font-family:var(--font);cursor:pointer;background:0 0;border:none;border-radius: 11px;padding:6px 14px;font-size:12px;transition:background .12s,color .12s }
.segmented .seg:hover { color:var(--text) }
.segmented .seg.active { background:var(--accent-fill);color:var(--on-accent);font-weight:600 }

</style>
