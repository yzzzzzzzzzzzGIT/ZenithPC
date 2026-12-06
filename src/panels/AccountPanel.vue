<template>
  <div class="panel-account">
    <div class="account-card">
      <div class="title-xl">{{ t('account.title') }}</div>

      <!-- 当前账户预览 -->
      <div class="current-account">
        <div class="avatar-wrap" @contextmenu.prevent="openAvatarMenu">
          <SkinHead ref="skinHeadRef" :skin="currentSkin" :size="56" :model="skinModel" />
          <div v-if="menuOpen" class="avatar-menu" @click.stop>
            <button class="menu-item" :disabled="avatarBusy" @click="onMenuRefresh">
              {{ t('account.avatarRefresh') }}
            </button>
            <button class="menu-item" :disabled="avatarBusy" @click="saveAvatarFile">
              {{ t('account.avatarSave') }}
            </button>
          </div>
        </div>
        <div class="acc-info">
          <div class="acc-name ellipsis">{{ store.account.playerName || 'Player' }}</div>
          <div class="acc-label muted">{{ accountLabel(store.account.source) }}</div>
          <div class="acc-skin muted ellipsis">{{ skinLabel }}</div>
          <div v-if="avatarStatus" class="acc-status muted ellipsis">{{ avatarStatus }}</div>
        </div>
      </div>

      <!-- 账户管理（多账户认证体系） -->
      <div class="title-md section">{{ tt('accmulti.title') }}</div>
      <div class="muted hint">{{ tt('accmulti.subtitle') }}</div>
      <div class="muted hint">{{ tt('accmulti.count', { count: accounts.length }) }}</div>

      <div v-if="!accounts.length" class="muted empty">{{ tt('accmulti.empty') }}</div>
      <div v-else class="acc-list">
        <div
          v-for="a in accounts"
          :key="accountKey(a)"
          class="acc-item"
          :class="{ active: isCurrentAccount(a) }"
        >
          <div class="acc-row">
            <SkinViewer3D
              :skin="a.skinUrl || a.skinPath || (isCurrentAccount(a) ? currentSkin : '')"
              :model="a.model || 'classic'"
              mode="head"
              :size="40"
              :yaw="0.7"
            />
            <div class="acc-row-info">
              <div class="acc-row-name ellipsis">{{ a.name || 'Player' }}</div>
              <div class="muted meta">{{ accountSourceLabel(a.source) }}</div>
            </div>
            <span v-if="isCurrentAccount(a)" class="acc-badge">{{ tt('accmulti.current') }}</span>
            <div class="acc-row-actions">
              <button
                class="btn sm"
                :disabled="accBusy || isCurrentAccount(a)"
                @click="switchAccount(a)"
              >
                {{ tt('accmulti.switch') }}
              </button>
              <button class="btn sm" :disabled="accBusy" @click="refreshAccount(a)">
                {{ tt('accmulti.refreshAvatar') }}
              </button>
              <button class="btn sm" :disabled="accBusy" @click="askRemove(a)">
                {{ tt('accmulti.remove') }}
              </button>
            </div>
          </div>
          <div v-if="confirmKey === accountKey(a)" class="acc-confirm">
            <span class="muted">{{ tt('accmulti.removeConfirm', { name: a.name }) }}</span>
            <button class="btn sm" :disabled="accBusy" @click="doRemove(a)">
              {{ tt('accmulti.confirm') }}
            </button>
            <button class="btn sm" :disabled="accBusy" @click="confirmKey = ''">
              {{ tt('accmulti.cancel') }}
            </button>
          </div>
        </div>
      </div>

      <div class="row" style="margin-top:12px">
        <button v-if="!msLoginBusy" class="btn" :disabled="accBusy" @click="addMicrosoftAccount">
          {{ tt('accmulti.addMicrosoft') }}
        </button>
        <button v-else class="btn danger" @click="cancelMicrosoftLogin">
          {{ tt('accmulti.cancelLogin') }}
        </button>
        <button class="btn" :disabled="accBusy" @click="toggleAddForm('littleskin')">
          {{ tt('accmulti.addLittleSkin') }}
        </button>
        <button class="btn" :disabled="accBusy" @click="toggleAddForm('custom')">
          {{ tt('accmulti.addCustom') }}
        </button>
        <button class="btn" :disabled="accBusy" @click="addOfflineAccount">
          {{ tt('accmulti.addOffline') }}
        </button>
      </div>

      <div v-if="addForm" class="acc-add">
        <div class="muted label">{{ tt('accmulti.username') }}</div>
        <input v-model="addUser" class="textbox" :placeholder="tt('accmulti.username')" />
        <div class="muted label">{{ tt('accmulti.password') }}</div>
        <input v-model="addPass" type="password" class="textbox" :placeholder="tt('accmulti.password')" />
        <template v-if="addForm === 'custom'">
          <div class="muted label">{{ tt('accmulti.customServer') }}</div>
          <input
            v-model="addServer"
            class="textbox"
            :placeholder="tt('accmulti.customServerPlaceholder')"
          />
        </template>
        <div class="row" style="margin-top:12px">
          <button class="btn accent" :disabled="accBusy" @click="submitAdd">
            {{ accBusy ? tt('accmulti.busy') : tt('accmulti.confirm') }}
          </button>
          <button class="btn" :disabled="accBusy" @click="addForm = ''">
            {{ tt('accmulti.cancel') }}
          </button>
        </div>
      </div>
      <div v-if="accStatus" class="muted status">{{ accStatus }}</div>

      <!-- 离线账户 -->
      <div class="title-md section">{{ t('account.offline') }}</div>
      <div class="muted label">{{ t('account.nickname') }}</div>
      <input v-model="offlineName" class="textbox" :placeholder="t('account.nicknamePlaceholder')" />

      <div class="muted label">{{ t('account.skinModel') }}</div>
      <div class="seg">
        <button class="seg-btn" :class="{ active: skinModel === 'classic' }" @click="setModel('classic')">
          {{ t('account.classic') }}
        </button>
        <button class="seg-btn" :class="{ active: skinModel === 'slim' }" @click="setModel('slim')">
          {{ t('account.slim') }}
        </button>
      </div>

      <div class="row" style="margin-top:12px">
        <button class="btn" :disabled="skinBusy" @click="importSkinFile">{{ t('account.importSkin') }}</button>
        <button class="btn" :disabled="skinBusy" @click="randomSkin('classic')">{{ t('account.randomSteve') }}</button>
        <button class="btn" :disabled="skinBusy" @click="randomSkin('slim')">{{ t('account.randomAlex') }}</button>
      </div>
      <div class="muted hint">{{ t('account.hint') }}</div>
      <div v-if="skinStatus" class="muted status">{{ skinStatus }}</div>

      <button class="btn accent" style="margin-top:12px;align-self:flex-start" @click="applyOffline">
        {{ t('account.applyOffline') }}
      </button>
      <div v-if="authStatus" class="muted status">{{ authStatus }}</div>

      <!-- 我的皮肤 -->
      <div class="sec-head">
        <div class="title-md">{{ t('account.localSkins') }}</div>
        <div class="seg small">
          <button class="seg-btn" :class="{ active: viewMode === 'grid' }" @click="setView('grid')">
            {{ tt('acc3d.gridView') }}
          </button>
          <button class="seg-btn" :class="{ active: viewMode === 'list' }" @click="setView('list')">
            {{ tt('acc3d.listView') }}
          </button>
        </div>
      </div>
      <div class="muted hint">{{ t('account.localHint') }}</div>

      <div v-if="!localSkins.length" class="muted empty">{{ t('account.noLocalSkins') }}</div>
      <div v-else-if="viewMode === 'list'" class="skin-list">
        <div
          v-for="s in localSkins"
          :key="s.path"
          class="skin-row"
          :class="{ active: s.path === settings.offlineSkinPath }"
        >
          <div class="skin-row-view">
            <SkinViewer3D :skin="s.path" :model="s.model || 'classic'" mode="full" :size="96" auto-rotate />
          </div>
          <div class="skin-row-info">
            <div class="name ellipsis">{{ s.name }}</div>
            <div class="muted meta">
              {{ s.model === 'slim' ? tt('acc3d.modelSlim') : tt('acc3d.modelClassic') }}
            </div>
            <div class="skin-row-actions">
              <button class="btn sm" @click="applyLocalSkin(s)">{{ tt('acc3d.apply') }}</button>
              <button class="btn sm" @click="removeLocal(s)">{{ tt('acc3d.delete') }}</button>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="skin-grid">
        <div
          v-for="s in localSkins"
          :key="s.path"
          class="skin-card"
          :class="{ active: s.path === settings.offlineSkinPath }"
          :title="s.name"
          @click="applyLocalSkin(s)"
          @contextmenu.prevent="removeLocal(s)"
        >
          <SkinHead :skin="s.path" :size="44" :model="s.model" />
          <div class="name ellipsis">{{ s.name }}</div>
        </div>
      </div>

      <!-- 皮肤库 -->
      <div class="sec-head">
        <div class="title-md">{{ t('skinlib.title') }}</div>
        <div class="seg small">
          <button class="seg-btn" :class="{ active: viewMode === 'grid' }" @click="setView('grid')">
            {{ tt('acc3d.gridView') }}
          </button>
          <button class="seg-btn" :class="{ active: viewMode === 'list' }" @click="setView('list')">
            {{ tt('acc3d.listView') }}
          </button>
        </div>
      </div>
      <div class="muted hint">{{ t('skinlib.subtitle') }}</div>

      <div class="lib-bar">
        <input
          v-model="keyword"
          class="textbox"
          :placeholder="t('skinlib.searchPlaceholder')"
          @keyup.enter="reloadLibrary"
        />
        <button class="btn" @click="reloadLibrary">{{ t('skinlib.search') }}</button>
      </div>

      <div class="lib-bar">
        <div class="seg small">
          <button class="seg-btn" :class="{ active: filter === 'skin' }" @click="setFilter('skin')">
            {{ t('skinlib.filterSkin') }}
          </button>
          <button class="seg-btn" :class="{ active: filter === 'cape' }" @click="setFilter('cape')">
            {{ t('skinlib.filterCape') }}
          </button>
        </div>
        <div class="seg small">
          <button class="seg-btn" :class="{ active: sort === 'time' }" @click="setSort('time')">
            {{ t('skinlib.sortTime') }}
          </button>
          <button class="seg-btn" :class="{ active: sort === 'likes' }" @click="setSort('likes')">
            {{ t('skinlib.sortLikes') }}
          </button>
        </div>
      </div>

      <div v-if="libLoading" class="muted empty">{{ t('skinlib.loading') }}</div>
      <div v-else-if="libError" class="muted empty">{{ t('skinlib.failed', { msg: libError }) }}</div>
      <div v-else-if="!libItems.length" class="muted empty">{{ t('skinlib.empty') }}</div>
      <div v-else-if="viewMode === 'list'" class="skin-list">
        <div v-for="it in libItems" :key="it.tid" class="skin-row">
          <div class="skin-row-view">
            <SkinViewer3D :skin="it.preview" :model="it.model || 'classic'" mode="full" :size="96" auto-rotate />
          </div>
          <div class="skin-row-info">
            <div class="name ellipsis">{{ it.name }}</div>
            <div class="muted meta">♥ {{ it.likes }}</div>
            <div class="skin-row-actions">
              <button class="btn sm" @click="useLibrarySkin(it)">{{ tt('acc3d.apply') }}</button>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="skin-grid">
        <div
          v-for="it in libItems"
          :key="it.tid"
          class="skin-card"
          :title="it.name"
          @click="useLibrarySkin(it)"
        >
          <SkinHead :skin="it.preview" :size="44" :model="it.model" />
          <div class="name ellipsis">{{ it.name }}</div>
          <div class="likes">♥ {{ it.likes }}</div>
        </div>
      </div>

      <div class="lib-foot">
        <button class="btn" :disabled="!libHasPrev || libLoading" @click="gotoPage(libPage - 1)">‹</button>
        <span class="muted">
          {{ t('skinlib.page', { n: libPage }) }} · {{ t('skinlib.total', { n: libTotal }) }}
        </span>
        <button class="btn" :disabled="!libHasNext || libLoading" @click="gotoPage(libPage + 1)">›</button>
      </div>
      <div v-if="libStatus" class="muted status">{{ libStatus }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { store, accountLabel, persistSettings } from '../store/index.js'
import { t, locale } from '../i18n.js'
import { zh as accZh, en as accEn } from '../locales/account-ext.js'
import SkinHead from './SkinHead.vue'
import SkinViewer3D from '../components/SkinViewer3D.vue'
import { copyText } from '../utils/clipboard.js'

const settings = store.settings

/* 扩展文案：acc3d.* / accmulti.* 优先，找不到回退 i18n.js 的 t() */
function tt(key, params) {
  const dict = locale.value === 'en-US' ? accEn : accZh
  let text = dict[key]
  if (text == null) text = accZh[key]
  if (text == null) return t(key, params)
  if (params) {
    for (const k of Object.keys(params)) text = text.split(`{${k}}`).join(String(params[k]))
  }
  return text
}

const offlineName = ref(store.settings.offlineName || 'Player')
const authStatus = ref('')

/* ---------------- 皮肤 ---------------- */
const skinBusy = ref(false)
const skinStatus = ref('')
const localSkins = ref([])

const currentSkin = computed(() => {
  const s = store.settings
  if (s.accountSource && s.accountSource !== 'offline') {
    return s.accountSkinUrl || s.offlineSkinPath || ''
  }
  return s.offlineSkinPath || ''
})
const skinModel = computed(() => store.settings.offlineSkinModel || 'classic')
const skinLabel = computed(() => {
  const p = currentSkin.value
  if (!p) return t('account.noSkin')
  return String(p).split(/[\\/]/).pop()
})

/* ---------------- 头像（自动更新 + 右键菜单） ---------------- */
const skinHeadRef = ref(null)
const menuOpen = ref(false)
const avatarBusy = ref(false)
const avatarStatus = ref('')

function openAvatarMenu() {
  menuOpen.value = true
}
function closeMenu() {
  menuOpen.value = false
}
function onMenuRefresh() {
  closeMenu()
  refreshAvatar(false)
}

/** 拉取账户真实头像 / 皮肤（在线账户走远端，离线账户用本地皮肤） */
async function refreshAvatar(silent = false) {
  const s = store.settings
  const source = s.accountSource || 'offline'
  if (source === 'offline') {
    if (!silent) avatarStatus.value = t('account.avatarOffline')
    return
  }
  if (avatarBusy.value) return
  avatarBusy.value = true
  if (!silent) avatarStatus.value = t('account.avatarRefreshing')
  try {
    const info = await window.electronAPI?.refreshAvatar?.({
      source,
      uuid: s.accountUuid || '',
      name: s.accountName || s.playerName || '',
      accessToken: s.accountToken || '',
      apiRoot: s.accountApiRoot || s.yggdrasilApiRoot || ''
    })
    const patch = {}
    if (info?.skinPath) {
      patch.accountSkinUrl = info.skinPath
      patch.accountAvatarLocal = info.skinPath
    } else if (info?.skinUrl) {
      patch.accountSkinUrl = info.skinUrl
    }
    if (info?.uuid) patch.accountUuid = info.uuid
    if (info?.name) {
      patch.accountName = info.name
      patch.playerName = info.name
    }
    if (Object.keys(patch).length) await persistSettings(patch)
    // 把最新皮肤同步回「账户管理」列表中的当前账户，让列表头像立即显示
    const skinVal = info?.skinPath || info?.skinUrl || ''
    if (skinVal) {
      const list = (store.settings.accounts || []).slice()
      let changed = false
      for (let i = 0; i < list.length; i++) {
        const a = list[i]
        if (!isCurrentAccount(a)) continue
        if (a.skinUrl !== skinVal) {
          list[i] = { ...a, skinUrl: skinVal }
          changed = true
        }
      }
      if (changed) await persistSettings({ accounts: list })
    }
    avatarStatus.value = info?.error
      ? t('account.avatarRefreshFailed', { msg: info.error })
      : t('account.avatarRefreshed')
  } catch (e) {
    if (!silent) avatarStatus.value = t('account.avatarRefreshFailed', { msg: e?.message || e })
  } finally {
    avatarBusy.value = false
  }
}

/** 保存当前头像为 PNG 文件 */
async function saveAvatarFile() {
  closeMenu()
  const dataUrl = skinHeadRef.value?.toDataURL?.()
  if (!dataUrl) {
    avatarStatus.value = t('account.avatarSaveFailed', { msg: t('account.avatarNoImage') })
    return
  }
  try {
    const name = store.account.playerName || 'player'
    const res = await window.electronAPI?.saveAvatar?.(dataUrl, name)
    if (res?.saved) avatarStatus.value = t('account.avatarSaved', { path: res.path })
  } catch (e) {
    avatarStatus.value = t('account.avatarSaveFailed', { msg: e?.message || e })
  }
}

async function setModel(m) {
  await persistSettings({ offlineSkinModel: m === 'slim' ? 'slim' : 'classic' })
}

async function refreshLocal() {
  try {
    localSkins.value = (await window.electronAPI?.listLocalSkins?.()) || []
  } catch {
    localSkins.value = []
  }
}

async function importSkinFile() {
  const files = await window.electronAPI?.openFilePicker?.([
    { name: 'Skin', extensions: ['png', 'jpg', 'jpeg'] }
  ])
  if (!files || !files.length) return
  skinBusy.value = true
  skinStatus.value = ''
  try {
    const res = await window.electronAPI.importSkin(files[0], store.settings.offlineSkinModel || 'classic')
    if (res?.path) {
      await persistSettings({ offlineSkinPath: res.path, offlineSkinModel: res.model || 'classic' })
      skinStatus.value = t('account.skinImported', { name: res.name || '' })
      await refreshLocal()
    }
  } catch (e) {
    skinStatus.value = t('account.skinFailed', { msg: e?.message || String(e) })
  } finally {
    skinBusy.value = false
  }
}

async function randomSkin(model) {
  skinBusy.value = true
  skinStatus.value = ''
  try {
    const res = await window.electronAPI.randomSkin(model)
    if (res?.path) {
      await persistSettings({ offlineSkinPath: res.path, offlineSkinModel: res.model || model })
      skinStatus.value = t('account.skinRandom', { name: res.name || model })
      await refreshLocal()
    }
  } catch (e) {
    skinStatus.value = t('account.skinFailed', { msg: e?.message || String(e) })
  } finally {
    skinBusy.value = false
  }
}

async function applyLocalSkin(s) {
  await persistSettings({ offlineSkinPath: s.path, offlineSkinModel: s.model || 'classic' })
  skinStatus.value = t('account.skinApplied')
}

async function removeLocal(s) {
  try {
    await window.electronAPI.removeLocalSkin(s.path)
  } catch {
    /* 忽略 */
  }
  if (store.settings.offlineSkinPath === s.path) {
    await persistSettings({ offlineSkinPath: '' })
  }
  await refreshLocal()
}

/* ---------------- 皮肤库 ---------------- */
const libItems = ref([])
const libLoading = ref(false)
const libError = ref('')
const libPage = ref(1)
const libHasPrev = ref(false)
const libHasNext = ref(false)
const libTotal = ref(0)
const libStatus = ref('')
const filter = ref('skin')
const sort = ref('time')
const keyword = ref('')

let libToken = 0

async function loadLibrary() {
  const my = ++libToken
  libLoading.value = true
  libError.value = ''
  try {
    const res = await window.electronAPI.listSkins({
      filter: filter.value,
      sort: sort.value,
      page: libPage.value,
      perPage: 12,
      keyword: keyword.value
    })
    if (my !== libToken) return
    const items = (res?.items || []).map((it) => ({ ...it, preview: '' }))
    libItems.value = items
    libPage.value = res?.page || libPage.value
    libHasPrev.value = !!res?.hasPrev
    libHasNext.value = !!res?.hasNext
    libTotal.value = res?.total || items.length
    fillPreviews(items, my)
  } catch (e) {
    if (my !== libToken) return
    libError.value = e?.message || String(e)
  } finally {
    if (my === libToken) libLoading.value = false
  }
}

/** 并发补全每个条目的预览图（纹理直链需要单独查询） */
async function fillPreviews(items, my) {
  const queue = [...items]
  const worker = async () => {
    while (queue.length) {
      const it = queue.shift()
      if (!it || my !== libToken) return
      try {
        const meta = await window.electronAPI.getSkinTexture(it.tid)
        if (my !== libToken) return
        if (meta?.url) {
          const idx = libItems.value.findIndex((x) => x.tid === it.tid)
          if (idx >= 0) {
            libItems.value[idx] = {
              ...libItems.value[idx],
              preview: meta.url,
              model: meta.model || libItems.value[idx].model
            }
          }
        }
      } catch {
        /* 单个条目失败不影响其它 */
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
}

function reloadLibrary() {
  libPage.value = 1
  loadLibrary()
}
function gotoPage(p) {
  if (p < 1) return
  libPage.value = p
  loadLibrary()
}
function setFilter(f) {
  if (filter.value === f) return
  filter.value = f
  reloadLibrary()
}
function setSort(s) {
  if (sort.value === s) return
  sort.value = s
  reloadLibrary()
}

async function useLibrarySkin(it) {
  libStatus.value = t('skinlib.applying')
  try {
    const res = await window.electronAPI.downloadSkin(it.tid, { name: it.name })
    if (!res?.path) throw new Error('no path')
    if (filter.value === 'cape') {
      libStatus.value = t('skinlib.downloaded')
    } else {
      await persistSettings({
        offlineSkinPath: res.path,
        offlineSkinModel: res.model || it.model || 'classic'
      })
      libStatus.value = t('skinlib.applied')
    }
    await refreshLocal()
  } catch (e) {
    libStatus.value = t('account.skinFailed', { msg: e?.message || String(e) })
  }
}

/* ---------------- 离线账户 / 登录 ---------------- */
async function applyOffline() {
  await persistSettings({
    offlineName: offlineName.value,
    playerName: offlineName.value,
    accountSource: 'offline',
    accountName: '',
    accountToken: '',
    // 切到离线必须把在线身份一起清掉：
    // 只改 source 会留下上一次在线账户的 UUID，
    // 结果「离线令牌 + 在线 UUID」拿去启动。
    accountUuid: '',
    accountUserType: 'legacy',
    accountApiRoot: '',
    accountClientToken: ''
  })
  authStatus.value = t('account.appliedOffline')
}

/**
 * 把离线账户也纳入「账户管理」列表：
 * 统一管理所有账户（微软 / LittleSkin / 自定义 / 离线），切换时都走 switchAccount()。
 */
async function addOfflineAccount() {
  accBusy.value = true
  try {
    const name = String(offlineName.value || '').trim() || 'Player'
    const rec = { id: uid(), source: 'offline', name, uuid: '', model: skinModel.value }
    const added = await addAccountRecord(rec)
    if (added) await switchAccount({ ...rec, source: 'offline' })
  } catch (e) {
    accStatus.value = tt('accmulti.loginFailed') + '：' + (e?.message || e)
  } finally {
    accBusy.value = false
  }
}

/* ---------------- 3D 皮肤库视图切换 ---------------- */
const viewMode = ref(settings.skinLibView === 'list' ? 'list' : 'grid')
async function setView(mode) {
  viewMode.value = mode === 'list' ? 'list' : 'grid'
  try {
    await persistSettings({ skinLibView: viewMode.value })
  } catch {
    /* 忽略 */
  }
}

/* ---------------- 多账户认证体系 ---------------- */
const accounts = computed(() => (Array.isArray(settings.accounts) ? settings.accounts : []))
const accBusy = ref(false)
const accStatus = ref('')
const confirmKey = ref('')
const addForm = ref('') // '' | 'littleskin' | 'custom'
const addUser = ref('')
const addPass = ref('')
const addServer = ref('https://littleskin.cn/api/yggdrasil')

function uid() {
  return 'acc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}
function accountKey(a) {
  return `${a?.source || 'unknown'}:${a?.uuid || a?.name || ''}`
}
function accountSourceLabel(source) {
  const map = {
    microsoft: tt('accmulti.source.microsoft'),
    littleskin: tt('accmulti.source.littleskin'),
    custom: tt('accmulti.source.custom'),
    offline: tt('accmulti.source.offline')
  }
  return map[source] || accountLabel(source)
}
function isCurrentAccount(a) {
  const s = settings
  if (!s.accountSource) return false
  if (a.source !== s.accountSource) return false
  const aId = a.uuid || a.name || ''
  const sId = s.accountUuid || s.accountName || ''
  return !!aId && aId === sId
}
async function addAccountRecord(rec) {
  const list = accounts.value.slice()
  if (list.some((a) => accountKey(a) === accountKey(rec))) {
    accStatus.value = tt('accmulti.duplicate')
    return false
  }
  list.push(rec)
  await persistSettings({ accounts: list })
  accStatus.value = tt('accmulti.added', { name: rec.name })
  return true
}
async function switchAccount(a) {
  accBusy.value = true
  try {
    // 离线账户：切回离线身份，并把昵称同步到输入框
    if (a.source === 'offline') {
      offlineName.value = a.name || 'Player'
      await persistSettings({
        accountSource: 'offline',
        offlineName: a.name || 'Player',
        playerName: a.name || 'Player',
        accountName: '',
        accountToken: '',
        // 上一次在线账户的 UUID / 令牌必须一起清掉，否则会用"离线身份 + 在线 UUID"启动
        accountUuid: '',
        accountClientToken: '',
        accountApiRoot: '',
        accountUserType: 'legacy'
      })
      accStatus.value = tt('accmulti.switched', { name: a.name })
      return
    }
    await persistSettings({
      accountSource: a.source,
      accountName: a.name || '',
      accountUuid: a.uuid || '',
      accountToken: a.token || '',
      accountClientToken: a.clientToken || '',
      accountUserType: a.userType || 'mojang',
      accountApiRoot: a.apiRoot || '',
      accountSkinUrl: a.skinUrl || '',
      playerName: a.name || store.settings.playerName
    })
    accStatus.value = tt('accmulti.switched', { name: a.name })
    // 切回一个已经存下来的微软账户时，它的令牌可能早就过期了：
    // 这里顺手用 refresh_token 续一次期，再拉头像。
    if (a.source === 'microsoft') await renewMicrosoftToken()
    await refreshAvatar(true)
  } catch (e) {
    accStatus.value = tt('accmulti.loginFailed') + '：' + (e?.message || e)
  } finally {
    accBusy.value = false
  }
}

/**
 * 静默续期当前微软账户的令牌。
 * 失败只在状态栏提示，不影响切换本身。
 * @returns {Promise<boolean>} 是否续期成功
 */
async function renewMicrosoftToken() {
  try {
    const res = await window.electronAPI?.refreshToken?.('microsoft')
    const acc = res?.account
    if (!acc?.accessToken) return false
    // 主进程已经写好设置，这里把账户列表里的同一条记录同步成新令牌
    const list = (store.settings.accounts || []).slice()
    let changed = false
    for (let i = 0; i < list.length; i++) {
      const it = list[i]
      if (it?.source !== 'microsoft') continue
      if ((it.uuid || it.name) !== (acc.uuid || acc.name)) continue
      list[i] = { ...it, token: acc.accessToken, name: acc.name || it.name }
      changed = true
    }
    if (changed) await persistSettings({ accounts: list })
    return true
  } catch (e) {
    accStatus.value = tt('accmulti.loginFailed') + '：' + (e?.message || e)
    return false
  }
}
function askRemove(a) {
  confirmKey.value = accountKey(a)
  accStatus.value = ''
}
async function doRemove(a) {
  accBusy.value = true
  try {
    const wasCurrent = isCurrentAccount(a)
    const list = accounts.value.filter((x) => accountKey(x) !== accountKey(a))
    await persistSettings({ accounts: list })
    // 删的就是当前账户：主进程那边也要清掉凭据 / 身份字段，
    // 否则界面上删了、启动时还在用旧令牌。
    if (wasCurrent) {
      try {
        await window.electronAPI?.removeAccount?.(a.source)
      } catch { /* 主进程清理失败不阻断列表更新 */ }
      await persistSettings({
        accountSource: 'offline',
        accountName: '',
        accountUuid: '',
        accountToken: '',
        accountClientToken: '',
        accountApiRoot: '',
        accountUserType: 'legacy',
        playerName: store.settings.offlineName || store.settings.playerName || 'Player'
      })
    }
    accStatus.value = tt('accmulti.removed', { name: a.name })
    confirmKey.value = ''
  } finally {
    accBusy.value = false
  }
}
async function refreshAccount(a) {
  // 对列表里的某个账户点「刷新头像」：只动这条记录，不能顺手改写当前身份
  if (isCurrentAccount(a)) return refreshAvatar(false)
  accBusy.value = true
  try {
    const info = await window.electronAPI?.refreshAvatar?.({
      source: a.source || 'offline',
      uuid: a.uuid || '',
      name: a.name || '',
      accessToken: a.token || '',
      apiRoot: a.apiRoot || ''
    })
    const skinVal = info?.skinPath || info?.skinUrl || ''
    if (skinVal) {
      const list = (store.settings.accounts || []).slice()
      for (let i = 0; i < list.length; i++) {
        if (accountKey(list[i]) !== accountKey(a)) continue
        list[i] = { ...list[i], skinUrl: skinVal, uuid: info?.uuid || list[i].uuid }
      }
      await persistSettings({ accounts: list })
    }
    accStatus.value = info?.error
      ? t('account.avatarRefreshFailed', { msg: info.error })
      : t('account.avatarRefreshed')
  } catch (e) {
    accStatus.value = t('account.avatarRefreshFailed', { msg: e?.message || e })
  } finally {
    accBusy.value = false
  }
}
function toggleAddForm(kind) {
  addForm.value = addForm.value === kind ? '' : kind
  accStatus.value = ''
  if (kind === 'custom') {
    addServer.value = settings.yggdrasilApiRoot || 'https://littleskin.cn/api/yggdrasil'
  }
}
/** 微软登录进行中（用于显示「取消登录」按钮） */
const msLoginBusy = ref(false)
/** 设备码信息（用户需在浏览器输入） */
const msDeviceCode = ref(null)
let offDeviceCode = null

async function addMicrosoftAccount() {
  accBusy.value = true
  msLoginBusy.value = true
  msDeviceCode.value = null
  accStatus.value = tt('accmulti.busy')

  // 监听设备码事件
  try {
    offDeviceCode = window.electronAPI?.onMicrosoftDeviceCode?.((info) => {
      msDeviceCode.value = info || null
      // 拿到设备码后自动复制到剪贴板，用户直接在浏览器里粘贴即可
      const code = info?.userCode
      if (code) {
        copyText(code).then((ok) => {
          if (ok) accStatus.value = tt('accmulti.codeAutoCopied')
        }).catch(() => {})
      }
    })
  } catch { /* 忽略 */ }

  try {
    const res = await window.electronAPI.microsoftLogin()
    const acc = res?.account
    if (!acc) {
      accStatus.value = tt('accmulti.loginFailed')
      return
    }
    await addAccountRecord({
      id: uid(),
      source: 'microsoft',
      name: acc.name,
      uuid: acc.uuid,
      token: acc.accessToken,
      skinUrl: acc.avatarUrl || '',
      model: 'classic'
    })
  } catch (e) {
    const msg = e?.message || String(e)
    // 用户主动取消不算「登录失败」
    if (/Cancel|cancel|取消/.test(msg)) {
      accStatus.value = tt('accmulti.loginCancelled')
    } else {
      accStatus.value = tt('accmulti.loginFailed') + '：' + msg
    }
  } finally {
    accBusy.value = false
    msLoginBusy.value = false
    msDeviceCode.value = null
    if (typeof offDeviceCode === 'function') offDeviceCode()
    offDeviceCode = null
  }
}

/** 取消正在进行的微软登录 */
async function cancelMicrosoftLogin() {
  try {
    await window.electronAPI.microsoftLoginCancel?.()
  } catch { /* 忽略 */ }
}

async function submitAdd() {
  if (addForm.value !== 'littleskin' && addForm.value !== 'custom') return
  if (!addUser.value || !addPass.value) {
    accStatus.value = tt('accmulti.loginFailed')
    return
  }
  accBusy.value = true
  accStatus.value = tt('accmulti.busy')
  try {
    const serverUrl =
      addForm.value === 'custom' ? addServer.value : 'https://littleskin.cn/api/yggdrasil'
    const res = await window.electronAPI.littleSkinLogin({
      username: addUser.value,
      password: addPass.value,
      serverUrl
    })
    const acc = res?.account
    if (!acc) {
      accStatus.value = tt('accmulti.loginFailed')
      return
    }
    const rec = {
      id: uid(),
      source: addForm.value === 'custom' ? 'custom' : 'littleskin',
      name: acc.name,
      uuid: acc.id || '',
      token: acc.accessToken || '',
      clientToken: acc.clientToken || '',
      apiRoot: serverUrl,
      model: 'classic'
    }
    const ok = await addAccountRecord(rec)
    if (ok) {
      addForm.value = ''
      addUser.value = ''
      addPass.value = ''
    }
    // 新登录 / 已存在的账户都切换为当前账户，并触发头像拉取
    await switchAccount(rec)
  } catch (e) {
    accStatus.value = tt('accmulti.loginFailed') + '：' + (e?.message || e)
  } finally {
    accBusy.value = false
  }
}

onMounted(() => {
  refreshLocal()
  loadLibrary()
  window.addEventListener('click', closeMenu)
  // 在线账户进入页面时自动刷新头像
  refreshAvatar(true)
})

onBeforeUnmount(() => {
  window.removeEventListener('click', closeMenu)
})
</script>

<style scoped>
.panel-account { height: 100%; overflow-y: auto; }
.account-card {
  max-width: 720px;
  display: flex;
  flex-direction: column;
}
.current-account {
  display: flex;
  align-items: center;
  gap: 14px;
  background: var(--surface-alt);
  border-radius: 16px;
  padding: 16px;
  margin: 16px 0 4px;
}
.acc-info { min-width: 0; flex: 1; }
.acc-name { font-size: 16px; font-weight: 600; }
.acc-label { font-size: 12px; margin-top: 4px; }
.acc-skin { font-size: 12px; margin-top: 2px; }
.acc-status { font-size: 12px; margin-top: 2px; }

/* 头像 + 右键菜单 */
.avatar-wrap { position: relative; flex: 0 0 auto; cursor: context-menu; }
.avatar-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  min-width: 152px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 4px;
  z-index: 60;
  box-shadow: 0 0 26px rgba(0, 0, 0, .42);
}
.avatar-menu .menu-item {
  display: block;
  width: 100%;
  text-align: left;
  border: none;
  background: transparent;
  color: var(--text);
  font-size: 13px;
  padding: 8px 10px;
  border-radius: 9px;
  cursor: pointer;
  white-space: nowrap;
}
.avatar-menu .menu-item:hover:not(:disabled) { background: var(--surface-alt); }
.avatar-menu .menu-item:disabled { opacity: .5; cursor: default; }

.section { margin: 24px 0 8px; }
.section:first-of-type { margin-top: 20px; }
.label { margin: 12px 0 6px; }
.row { display: flex; gap: 8px; margin-top: 2px; flex-wrap: wrap; }
.hint { font-size: 12px; margin: 8px 0 10px; line-height: 1.5; }
.status { font-size: 12px; margin-top: 10px; word-break: break-all; }
.empty { font-size: 12px; padding: 10px 0; }
.ms-btn { padding: 12px 20px; font-size: 15px; align-self: flex-start; }

/* 微软应用 ID 配置 */
.ms-client-setup {
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid rgba(var(--border-rgb), 0.8);
  border-radius: 14px;
  background: rgba(var(--surface-alt-rgb), 0.4);
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 520px;
}
.ms-setup-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
}
.ms-client-input {
  flex: 1;
  min-width: 200px;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
}
.ms-guide {
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(var(--accent-rgb), 0.08);
  border: 1px solid rgba(var(--accent-rgb), 0.35);
}
.ms-guide-title { font-size: 13px; font-weight: 600; margin-bottom: 6px; }
.ms-guide-steps {
  margin: 0;
  padding-left: 20px;
  font-size: 12px;
  line-height: 1.9;
  color: var(--text-muted);
}

/* 微软设备码展示 */
.ms-device-code {
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px solid rgba(var(--accent-rgb), 0.45);
  border-radius: 14px;
  background: rgba(var(--accent-rgb), 0.08);
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 420px;
}
.ms-code-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ms-code {
  flex: 1;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 2px;
  color: var(--accent);
  user-select: all;
  text-align: center;
  padding: 6px 10px;
  border-radius: 12px;
  background: rgba(var(--surface-rgb), 0.7);
}

/* 分段控件 */
.seg {
  display: inline-flex;
  background: var(--surface-alt);
  border-radius: 12px;
  padding: 3px;
  gap: 3px;
  align-self: flex-start;
}
.seg-btn {
  border: none;
  background: transparent;
  color: var(--text-muted);
  padding: 7px 14px;
  border-radius: 9px;
  font-size: 13px;
  cursor: pointer;
  transition: background .12s ease, color .12s ease;
}
.seg-btn:hover { color: var(--text); }
.seg-btn.active { background: var(--accent-fill); color: #fff; }
.seg.small .seg-btn { padding: 5px 10px; font-size: 12px; }

/* 皮肤库工具条 */
.lib-bar { display: flex; gap: 8px; align-items: center; margin: 10px 0; flex-wrap: wrap; }
.lib-bar .textbox { flex: 1; min-width: 160px; }
.lib-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
  justify-content: center;
}
.lib-foot .btn { padding: 4px 14px; }

.skin-card .name { max-width: 100%; }
.skin-card .likes { font-size: 11px; color: var(--text-muted); }

/* 小节标题 + 视图切换 */
.sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 24px 0 8px;
  flex-wrap: wrap;
}
.sec-head .title-md { margin: 0; }

/* 小号按钮 */
.btn.sm { padding: 5px 12px; font-size: 12px; border-radius: 11px; }

/* 3D 列表视图（皮肤库 / 我的皮肤） */
.skin-list { display: flex; flex-direction: column; gap: 10px; }
.skin-row {
  display: flex;
  align-items: center;
  gap: 14px;
  background: var(--surface-alt);
  border: 2px solid transparent;
  border-radius: 16px;
  padding: 10px 12px;
  transition: border-color .12s ease, background .12s ease;
}
.skin-row:hover { background: var(--accent-soft); }
.skin-row.active { border-color: var(--accent); background: var(--accent-soft); }
.skin-row-view {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
}
.skin-row-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.skin-row-info .name { font-size: 13px; font-weight: 500; color: var(--text); }
.skin-row-info .meta { font-size: 12px; }
.skin-row-actions { display: flex; gap: 8px; margin-top: 4px; flex-wrap: wrap; }

/* 多账户列表 */
.acc-list { display: flex; flex-direction: column; gap: 10px; margin-top: 4px; }
.acc-item {
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface-alt);
  padding: 10px 12px;
  transition: border-color .12s ease, background .12s ease;
}
.acc-item.active { border-color: var(--accent); background: var(--accent-soft); }
.acc-row { display: flex; align-items: center; gap: 12px; }
.acc-row-info { flex: 1; min-width: 0; }
.acc-row-name { font-size: 14px; font-weight: 600; }
.acc-row-info .meta { font-size: 12px; margin-top: 2px; }
.acc-row-actions { display: flex; gap: 8px; flex: 0 0 auto; flex-wrap: wrap; }
.acc-badge {
  flex: 0 0 auto;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-fill);
  color: #fff;
  white-space: nowrap;
}
.acc-confirm {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
  flex-wrap: wrap;
}
.acc-add {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 12px;
  padding: 12px;
  border-radius: 16px;
  background: var(--surface-alt);
  border: 1px solid var(--border);
}

@media (max-width: 720px) {
  .acc-row { flex-wrap: wrap; }
  .acc-row-actions { width: 100%; }
  .skin-row { flex-direction: column; align-items: flex-start; }
  .skin-row-view { align-self: center; }
}
</style>
