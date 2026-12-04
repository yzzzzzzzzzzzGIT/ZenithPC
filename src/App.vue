<template>
  <div class="window" :class="{ maximized }">
    <!-- 液态玻璃折射滤镜：供 backdrop-filter: url(#lg-refract) 使用 -->
    <svg class="lg-defs" aria-hidden="true" focusable="false">
      <defs>
        <filter id="lg-refract" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.004 0.008" numOctaves="2" seed="11" result="noise" />
          <feGaussianBlur in="noise" stdDeviation="5" result="soft" />
          <feDisplacementMap in="SourceGraphic" in2="soft" scale="8" xChannelSelector="R" yChannelSelector="G" result="warp" />
          <feGaussianBlur in="warp" stdDeviation="0.3" />
        </filter>
        <filter id="lg-refract-window" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.003 0.006" numOctaves="2" seed="5" result="noise" />
          <feGaussianBlur in="noise" stdDeviation="8" result="soft" />
          <feDisplacementMap in="SourceGraphic" in2="soft" scale="4" xChannelSelector="R" yChannelSelector="G" result="warp" />
          <feGaussianBlur in="warp" stdDeviation="0.4" />
        </filter>
      </defs>
    </svg>
    <!-- 背景层：图片 / 视频（个性化设置） -->
    <img v-if="store.settings.backgroundImage" class="bg-layer" :src="toFileUrl(store.settings.backgroundImage)" alt="" />
    <video
      v-if="store.settings.backgroundVideo"
      class="bg-layer"
      :src="toFileUrl(store.settings.backgroundVideo)"
      autoplay
      loop
      muted
    ></video>
    <!-- 背景遮罩：保证文字可读，且不遮挡任何控件 -->
    <div v-if="hasMedia" class="bg-scrim"></div>
    <!-- 液态玻璃的「环境光」层：卡片会折射这些缓慢流动的色团，形成真实的液体感 -->
    <div class="lg-ambient" aria-hidden="true"></div>

    <!-- 标题栏 44px -->
    <header class="titlebar" @dblclick="toggleMaximize">
      <div class="title-left">
        <img class="logo" :src="IMG.logo" alt="ZenithPC" />
        <span class="app-title">ZenithPC</span>
      </div>
      <!-- 窗口按钮区域阻断双击事件：在按钮上双击不应触发最大化/还原 -->
      <div class="title-right" @dblclick.stop>
        <button class="win-btn" :title="t('common.minimize')" @click="minimize">
          <svg width="12" height="12" viewBox="0 0 12 12"><rect x="1" y="5.4" width="10" height="1.2" rx="0.6" fill="currentColor" /></svg>
        </button>
        <button class="win-btn" :title="maximized ? t('common.restore') : t('common.maximize')" @click="toggleMaximize">
          <svg v-if="!maximized" width="12" height="12" viewBox="0 0 12 12">
            <rect x="1.4" y="1.4" width="9.2" height="9.2" rx="1" fill="none" stroke="currentColor" stroke-width="1.1" />
          </svg>
          <svg v-else width="12" height="12" viewBox="0 0 12 12">
            <rect x="1.2" y="3.2" width="7.4" height="7.4" rx="1" fill="none" stroke="currentColor" stroke-width="1.1" />
            <path d="M3.6 3.2 L3.6 2.4 A1 1 0 0 1 4.6 1.4 L9.8 1.4 A1 1 0 0 1 10.8 2.4 L10.8 7.6 A1 1 0 0 1 9.8 8.6 L9 8.6" fill="none" stroke="currentColor" stroke-width="1.1" />
          </svg>
        </button>
        <button class="win-btn close" :title="t('common.close')" @click="close">
          <svg width="12" height="12" viewBox="0 0 12 12">
            <path d="M1.6 1.6 L10.4 10.4 M10.4 1.6 L1.6 10.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </header>

    <!-- 主体 -->
    <div class="body">
      <!-- 左侧导航 132px（可折叠为仅图标） -->
      <aside class="sidebar" :class="{ collapsed: sidebarCollapsed }">
        <div ref="navListEl" class="nav-list">
          <!-- 滑动高亮块：在所有按钮下方平滑移动 -->
          <div class="nav-indicator" :class="{ ready: indicatorReady }" :style="indicatorStyle"></div>
          <!-- 折叠开关：三个小横杠 -->
          <div
            class="navbtn collapse-toggle"
            :title="sidebarCollapsed ? t('nav.expand') : t('nav.collapse')"
            @click="sidebarCollapsed = !sidebarCollapsed"
          >
            <svg class="icon" viewBox="0 0 24 24">
              <rect x="4" y="6" width="16" height="2" rx="1" fill="currentColor" />
              <rect x="4" y="11" width="16" height="2" rx="1" fill="currentColor" />
              <rect x="4" y="16" width="16" height="2" rx="1" fill="currentColor" />
            </svg>
            <span class="label">{{ sidebarCollapsed ? t('nav.expand') : t('nav.collapse') }}</span>
          </div>

          <div
            v-for="item in navItems"
            :key="item.id"
            class="navbtn"
            :class="{ active: activePanel === item.id }"
            :title="item.label"
            @click="goPanel(item.id)"
          >
            <svg
              class="icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path
                v-for="(p, i) in item.icon"
                :key="i"
                :d="p.d"
                :fill="p.fill ? 'currentColor' : 'none'"
                :stroke="p.fill ? 'none' : 'currentColor'"
              />
            </svg>
            <span class="label">{{ item.label }}</span>
            <span v-if="item.id === 'chat' && chatUnread > 0" class="nav-badge">
              {{ chatUnread > 99 ? '99+' : chatUnread }}
            </span>
          </div>
        </div>
      </aside>

      <!-- 内容区 -->
      <main ref="contentEl" class="content">
        <transition
          :name="panelTransition"
          @before-enter="onPanelEnterStart"
          @after-enter="onPanelEnterEnd"
          @enter-cancelled="onPanelEnterEnd"
        >
          <keep-alive>
            <component :is="currentPanel" @navigate="goPanel" />
          </keep-alive>
        </transition>
      </main>
    </div>

    <!-- 右下角下载任务 -->
    <div class="download-dock">
      <transition name="dock-in">
        <div v-if="dockOpen" class="dock-panel">
          <div class="dock-head">
            <span>{{ t('dock.title') }}</span>
            <div class="dock-head-right">
              <select class="dock-rate" :value="globalRateLimit" :title="t('dock.rateLimit')" @change="onRateChange">
                <option :value="0">{{ t('dock.rate.unlimited') }}</option>
                <option :value="1048576">1 MB/s</option>
                <option :value="5242880">5 MB/s</option>
                <option :value="10485760">10 MB/s</option>
              </select>
              <button class="btn" style="padding:3px 8px;font-size:11px" @click="clearFinished">{{ t('dock.clearFinished') }}</button>
            </div>
          </div>
          <div class="dock-list">
            <div v-if="!store.downloadTasks.length" class="dock-empty muted">{{ t('dock.empty') }}</div>
            <div v-for="task in store.downloadTasks" :key="task.id" class="dock-item">
              <div class="dock-item-top">
                <div class="dock-item-title ellipsis">{{ task.title }}</div>
                <div class="dock-item-actions">
                  <button
                    v-if="task.status === 'downloading' && task.controllable"
                    class="mini"
                    :title="t('dock.pause')"
                    @click="pauseTask(task)"
                  >{{ t('dock.pause') }}</button>
                  <button
                    v-if="task.status === 'paused'"
                    class="mini"
                    :title="t('dock.resume')"
                    @click="resumeTask(task)"
                  >{{ t('dock.resume') }}</button>
                  <button
                    v-if="(task.status === 'downloading' || task.status === 'paused') && task.controllable"
                    class="mini"
                    :title="t('dock.cancel')"
                    @click="cancelTask(task)"
                  >{{ t('dock.cancel') }}</button>
                  <button
                    v-if="task.status === 'failed' || task.status === 'cancelled'"
                    class="mini"
                    :title="t('dock.retry')"
                    @click="retryTask(task)"
                  >{{ t('dock.retry') }}</button>
                </div>
              </div>
              <div class="muted" style="font-size:11px;margin:2px 0 4px">{{ dockStatus(task) }}</div>
              <div class="progressbar"><span :style="{ width: (task.progress || 0) + '%' }"></span></div>
            </div>
          </div>
        </div>
      </transition>

      <div class="dock-actions">
        <!-- 游戏运行中：强制结束 Minecraft 进程 -->
        <transition name="fab-in">
          <button
            v-if="gameRunning"
            class="stop-fab"
            :disabled="stopping"
            :title="stopping ? t('dock.stopGame.stopping') : t('dock.stopGame')"
            @click="stopGame"
          >
            <svg width="20" height="20" viewBox="0 0 24 24">
              <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
            </svg>
          </button>
        </transition>

        <!-- 下载按钮：无下载任务 10 秒后自动隐藏 -->
        <transition name="fab-in">
          <button
            v-if="dockVisible"
            class="dock-fab"
            :class="{ active: dockOpen }"
            @click="toggleDock"
          >
            <svg width="22" height="22" viewBox="0 0 24 24">
              <path
                d="M11 3 L13 3 L13 11 L16.5 11 L12 16 L7.5 11 L11 11 Z M4 18 L20 18 L20 20 L4 20 Z"
                fill="currentColor"
              />
            </svg>
          </button>
        </transition>
      </div>
    </div>

    <!-- AI 助手灵动岛（可拖动） -->
    <AiIsland :page-id="activePanel" :page-name="currentPageName" />

    <!-- AI 句级润色（Alt+P，不接管键盘输入） -->
    <AiPolish />

    <!-- 首次打开新版本时弹出一次更新日志 -->
    <ChangelogModal />

    <!-- 拖入整合包：灰色蒙版（阻断一切操作） -->
    <transition name="drop-fade">
      <div v-if="dropActive" class="drop-mask">
        <div class="drop-card">
          <svg class="drop-icon" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <path
              d="M32 44V16M20 28l12-12 12 12"
              stroke="currentColor"
              stroke-width="4.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <path
              d="M14 42v4a6 6 0 0 0 6 6h24a6 6 0 0 0 6-6v-4"
              stroke="currentColor"
              stroke-width="4.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <div class="drop-title">{{ t('drop.title') }}</div>
        </div>
      </div>
    </transition>

    <!-- 拖入整合包：导入确认（软件内弹窗） -->
    <transition name="drop-fade">
      <div v-if="dropDialog" class="drop-mask drop-mask-dialog" @click.self="closeDropDialog">
        <div class="drop-dialog" role="dialog" aria-modal="true">
          <div class="drop-dialog-title">{{ t('drop.importTitle') }}</div>
          <div class="drop-dialog-info">
            <div class="drop-kv"><span>{{ t('modpack.name') }}</span><b>{{ dropDialog.info.name || '—' }}</b></div>
            <div class="drop-kv"><span>{{ t('modpack.format') }}</span><b>{{ dropDialog.info.format || '—' }}</b></div>
            <div class="drop-kv"><span>{{ t('modpack.gameVersion') }}</span><b>{{ dropDialog.info.gameVersion || '—' }}</b></div>
            <div class="drop-kv">
              <span>{{ t('modpack.loader') }}</span>
              <b>{{ dropDialog.info.loader || '—' }} {{ dropDialog.info.loaderVersion || '' }}</b>
            </div>
            <div class="drop-kv"><span>{{ t('modpack.files') }}</span><b>{{ (dropDialog.info.files || []).length }}</b></div>
          </div>
          <label class="drop-target">
            <span>{{ t('modpack.target') }}</span>
            <select v-model="dropTarget" class="drop-select">
              <option value="">{{ t('drop.defaultTarget') }}</option>
              <option v-for="ins in dropInstances" :key="ins.id" :value="ins.id">{{ ins.name }}</option>
            </select>
          </label>
          <div class="drop-dialog-actions">
            <button class="btn tiny" @click="closeDropDialog">{{ t('common.cancel') }}</button>
            <button class="btn accent tiny" @click="startDropImport">{{ t('drop.start') }}</button>
          </div>
        </div>
      </div>
    </transition>

    <transition name="drop-fade">
      <div v-if="dropToast" class="drop-toast">{{ dropToast }}</div>
    </transition>

    <!-- 启动器更新提示（启动自动检查 / 手动触发） -->
    <transition name="drop-fade">
      <div v-if="updateInfo" class="drop-mask drop-mask-dialog">
        <div class="drop-dialog" role="dialog" aria-modal="true">
          <div class="drop-dialog-title">
            {{ updateStage === 'downloaded' ? t('update.readyTitle') : t('update.available', { v: updateInfo.latest }) }}
          </div>
          <div class="drop-dialog-info">
            <div class="drop-kv"><span>{{ t('update.current') }}</span><b>{{ updateInfo.currentVersion }}</b></div>
            <div class="drop-kv"><span>{{ t('update.latest') }}</span><b>{{ updateInfo.latest }}</b></div>
          </div>
          <div v-if="updateInfo.notes" class="update-notes">{{ updateInfo.notes }}</div>
          <div v-if="updateStage === 'downloading'" class="muted update-hint">{{ t('update.downloading') }}</div>
          <div v-if="updateStage === 'failed'" class="update-error">{{ updateError }}</div>
          <div class="drop-dialog-actions">
            <button class="btn tiny" :disabled="updateBusy" @click="dismissUpdate">
              {{ t('update.later') }}
            </button>
            <button
              v-if="updateStage === 'ready'"
              class="btn accent tiny"
              :disabled="updateBusy"
              @click="startUpdateDownload"
            >
              {{ t('update.download') }}
            </button>
            <button
              v-else-if="updateStage === 'downloaded'"
              class="btn accent tiny"
              :disabled="updateBusy"
              @click="installAppUpdate"
            >
              {{ t('update.install') }}
            </button>
          </div>
        </div>
      </div>
    </transition>

  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import LaunchPanel from './panels/LaunchPanel.vue'
import DownloadPanel from './panels/DownloadPanel.vue'
import AccountPanel from './panels/AccountPanel.vue'
import PersonalizePanel from './panels/PersonalizePanel.vue'
import AiPanel from './panels/AiPanel.vue'
import SettingsPanel from './panels/SettingsPanel.vue'
import ToolboxPanel from './panels/ToolboxPanel.vue'
import LabPanel from './panels/LabPanel.vue'
import MultiplayerPanel from './panels/MultiplayerPanel.vue'
import ChatPanel from './panels/ChatPanel.vue'
import AiPolish from './components/AiPolish.vue'
import ChangelogModal from './components/ChangelogModal.vue'
import MorePanel from './panels/MorePanel.vue'
import AiIsland from './components/AiIsland.vue'
import { store, loadSettings, persistSettings, applyTheme, applyWindowChrome, loadThemes, applyOledMode, applyAccentOverride, setBackgroundLuminance } from './store/index.js'
import { installAgentBridge, registerAgentHandler, unregisterAgentHandler } from './services/aiAgent.js'
import { launchAllPlugins, stopAllPlugins } from './services/pluginRuntime.js'
import { IMG } from './assets.js'
import { t, locale } from './i18n.js'

const navDefs = [
  { id: 'launch', key: 'nav.launch', icon: [
    { d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z' },
    { d: 'M10 8.5 16 12l-6 3.5Z', fill: true }
  ] },
  { id: 'account', key: 'nav.account', icon: [
    { d: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z' },
    { d: 'M5 20a7 7 0 0 1 14 0' }
  ] },
  { id: 'toolbox', key: 'nav.instances', icon: [
    { d: 'M3.5 9.5h17v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z' },
    { d: 'M8.5 9.5V7a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2.5' },
    { d: 'M3.5 13.5h17' },
    { d: 'M12 12.5v2' }
  ] },
  { id: 'download', key: 'nav.download', icon: [
    { d: 'M12 4v10' },
    { d: 'M8 10.5 12 14.5l4-4' },
    { d: 'M5 17.5v1a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1' }
  ] },
  { id: 'mp', key: 'nav.mp', icon: [
    { d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z' },
    { d: 'M12 3c2.3 2.4 3.6 5.5 3.6 9s-1.3 6.6-3.6 9c-2.3-2.4-3.6-5.5-3.6-9s1.3-6.6 3.6-9Z' },
    { d: 'M3.5 12h17' }
  ] },
  { id: 'lab', key: 'nav.lab', icon: [
    { d: 'M9.5 3.5h5' },
    { d: 'M10.5 3.5v5L6 18.2a1.8 1.8 0 0 0 1.6 2.8h8.8a1.8 1.8 0 0 0 1.6-2.8L13.5 8.5v-5' },
    { d: 'M8 15h8' }
  ] },
  { id: 'personalize', key: 'nav.personalize', icon: [
    { d: 'M12 3.5a8.5 8.5 0 0 0 0 17c1.1 0 1.9-.8 1.9-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6h1.6a4.3 4.3 0 0 0 4.3-4.3c0-3.9-3.8-7-8.5-7Z' },
    { d: 'M7.8 11.2a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z', fill: true },
    { d: 'M10.8 8.6a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z', fill: true },
    { d: 'M14.6 8.6a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z', fill: true },
    { d: 'M7.6 15.2a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z', fill: true }
  ] },
  { id: 'ai', key: 'nav.ai', icon: [
    { d: 'M7 7h10L7 17h10' }
  ] },
  { id: 'settings', key: 'nav.settings', icon: [
    { d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z' },
    { d: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z' }
  ] },
  { id: 'more', key: 'nav.more', icon: [
    { d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z' },
    { d: 'M8 12h.01' },
    { d: 'M12 12h.01' },
    { d: 'M16 12h.01' }
  ] }

]

// 语言切换时自动重算导航文案
const chatUnread = ref(0)
const navItems = computed(() => {
  locale.value
  return navDefs.map((n) => ({ id: n.id, icon: n.icon, label: t(n.key), badge: n.id === 'more' ? chatUnread.value : 0 }))
})

const panelMap = {
  launch: LaunchPanel,
  download: DownloadPanel,
  account: AccountPanel,
  toolbox: ToolboxPanel,
  lab: LabPanel,
  mp: MultiplayerPanel,
  chat: ChatPanel,
  personalize: PersonalizePanel,
  ai: AiPanel,
  settings: SettingsPanel,
  more: MorePanel
}

const activePanel = ref('launch')

/* ---------- 左侧导航：滑动高亮块 ----------
 * 用一个绝对定位的块在按钮之间平滑滑动，替代「各按钮自己改背景」——
 * 后者是渐隐+渐显两段动画，视觉上像交替闪烁；滑动块则是连续位移，真正丝滑。 */
const navListEl = ref(null)
const indicatorStyle = ref({ transform: 'translateY(0px)', height: '0px', opacity: 0 })
/** 首次定位完成前禁用过渡，避免高亮块从顶部滑下来 */
const indicatorReady = ref(false)

function updateIndicator() {
  const list = navListEl.value
  if (!list) return
  const el = list.querySelector('.navbtn.active')
  if (!el) {
    indicatorStyle.value = { ...indicatorStyle.value, opacity: 0 }
    return
  }
  // 用 transform: translateY 代替 top —— 位移走合成层，不触发重排
  const h = el.offsetHeight
  // 保险：正常单个导航按钮约 42px。若测到明显偏大的高度（通常是折叠过渡中
  // label 换行造成的临时布局），跳过本次更新，等过渡结束后重测。
  if (h > 60) return
  indicatorStyle.value = {
    transform: `translateY(${el.offsetTop}px)`,
    height: h + 'px',
    opacity: 1
  }
}

/* ---------- 页面切换方向 ----------
 * 在点击时同步计算方向（不用 watch，避免晚一帧导致动画方向错乱）。 */
const direction = ref('fwd')

function goPanel(id) {
  if (id === activePanel.value) return
  const from = navDefs.findIndex((n) => n.id === activePanel.value)
  const to = navDefs.findIndex((n) => n.id === id)
  if (from >= 0 && to >= 0) direction.value = to < from ? 'back' : 'fwd'
  else direction.value = 'fwd'
  activePanel.value = id
  if (id === 'chat') chatUnread.value = 0
}

const panelTransition = computed(() => (direction.value === 'back' ? 'panel-back' : 'panel-fwd'))

/* 切换期间给内容区加 .switching 类：临时禁用滚动条与 overflow，
 * 避免新旧面板高度不同时出现滚动条闪现 / 布局跳动。 */
let switchTimer = 0
function onPanelEnterStart() {
  clearTimeout(switchTimer)
  if (contentEl.value) contentEl.value.classList.add('switching')
}
function onPanelEnterEnd() {
  clearTimeout(switchTimer)
  // 稍等一帧再放开，确保新面板布局已稳定
  switchTimer = window.setTimeout(() => {
    if (contentEl.value) contentEl.value.classList.remove('switching')
  }, 60)
}
const contentEl = ref(null)
// 当前页面显示名（供 AI 灵动岛感知）
const currentPageName = computed(() => {
  if (activePanel.value === 'chat') return t('nav.chat')
  const hit = navDefs.find((n) => n.id === activePanel.value)
  return hit ? t(hit.key) : ''
})
// 侧边栏折叠状态：折叠后只显示图标（持久化到 localStorage）
const sidebarCollapsed = ref(localStorage.getItem('zenithpc.sidebarCollapsed') === '1')
watch(sidebarCollapsed, (v) => {
  try { localStorage.setItem('zenithpc.sidebarCollapsed', v ? '1' : '0') } catch { /* 忽略 */ }
})

// 高亮块跟随：面板、折叠状态、语言变化时重新定位（flush: post 保证在 DOM 更新后执行）
watch(
  [activePanel, () => locale.value],
  () => updateIndicator(),
  { flush: 'post' }
)

// 折叠/展开时，侧栏宽度有 0.18s 过渡。过渡期间 label 可能因宽度不足而换行，
// 导致按钮高度临时变大 —— 此刻测量会得到错误的高度（如 89px）。
// 因此等过渡结束后再测量，中途不更新。
let collapseTimer = 0
watch(sidebarCollapsed, () => {
  clearTimeout(collapseTimer)
  collapseTimer = window.setTimeout(() => updateIndicator(), 220)
})
const currentPanel = computed(() => panelMap[activePanel.value])
const dockOpen = ref(false)
// 下载按钮是否可见（初始隐藏，有任务时才显示；无任务 10 秒后自动隐藏）
const dockVisible = ref(false)
// 游戏进程是否正在运行（控制“结束运行”按钮显隐）
const gameRunning = ref(false)
// 正在结束运行中（按钮禁用，防止重复点击）
const stopping = ref(false)
const maximized = ref(false)
const hasMedia = computed(() => !!(store.settings.backgroundImage || store.settings.backgroundVideo))

let unsubscribe = null
let unsubscribeMax = null
let unsubscribeGame = null
let unsubscribeChat = null
let uninstallAgent = null
// 下载按钮自动隐藏定时器
let dockHideTimer = null

/* ---------------- 下载按钮自动隐藏（无任务 10 秒后） ---------------- */
const DOCK_HIDE_DELAY = 10000

function clearDockHideTimer() {
  if (dockHideTimer) {
    clearTimeout(dockHideTimer)
    dockHideTimer = null
  }
}

/** 根据当前任务数量/面板状态，决定下载按钮的显隐 */
function syncDockVisibility() {
  const hasTasks = (store.downloadTasks || []).length > 0
  if (hasTasks || dockOpen.value) {
    // 有任务或面板展开时始终显示，并取消隐藏计时
    clearDockHideTimer()
    dockVisible.value = true
  } else {
    // 无任务：10 秒后隐藏
    clearDockHideTimer()
    dockHideTimer = setTimeout(() => {
      dockHideTimer = null
      // 计时结束时若仍无任务且面板未展开，则隐藏
      if (!dockOpen.value && !(store.downloadTasks || []).length) {
        dockVisible.value = false
      }
    }, DOCK_HIDE_DELAY)
  }
}

function toggleDock() {
  dockOpen.value = !dockOpen.value
  syncDockVisibility()
}

/* ==================== 拖入整合包导入 ==================== */
// 支持的整合包后缀：Modrinth / CurseForge / 普通 zip 整合包
const MODPACK_RE = /\.(zip|mrpack)$/i
const dropActive = ref(false)
const dropDialog = ref(null)
const dropInstances = ref([])
const dropTarget = ref('')
const dropToast = ref('')
let dropDepth = 0
let dropToastTimer = null

/** 从拖拽事件里取出文件名（dragover 阶段只能通过 entry 读名字） */
function dragFileNames(e) {
  const dt = e.dataTransfer
  const names = []
  if (!dt) return names
  if (dt.items && dt.items.length) {
    for (const it of dt.items) {
      if (it.kind !== 'file') continue
      let name = ''
      try {
        name = it.webkitGetAsEntry?.()?.name || ''
      } catch {
        name = ''
      }
      if (!name) name = it.getAsFile?.()?.name || ''
      if (name) names.push(name)
    }
  }
  if (!names.length && dt.files) {
    for (const f of dt.files) names.push(f.name)
  }
  return names
}

/** 是否是「文件拖拽」（应用内部的拖动排序不带 Files 类型） */
function isFileDrag(e) {
  const dt = e.dataTransfer
  if (!dt) return false
  if (dt.types && Array.from(dt.types).includes('Files')) return true
  if (dt.items) {
    for (const it of dt.items) {
      if (it.kind === 'file') return true
    }
  }
  return Array.from(dt.files || []).length > 0
}

// 压缩包 MIME（Windows 拖入 zip 时通常为 application/x-zip-compressed）
const ZIP_MIMES = new Set([
  'application/zip',
  'application/x-zip',
  'application/x-zip-compressed',
  'multipart/x-zip'
])

/**
 * 是否是「整合包」拖拽。
 * Windows 上 dragenter/dragover 阶段通常读不到文件名，
 * 因此退化为按 MIME 类型判断，避免任何文件都弹出蒙版。
 */
function isModpackDrag(e) {
  const names = dragFileNames(e)
  if (names.length) return names.some((n) => MODPACK_RE.test(n))
  const dt = e.dataTransfer
  if (!dt || !dt.items) return false
  for (const it of dt.items) {
    if (it.kind !== 'file') continue
    if (ZIP_MIMES.has(String(it.type || '').toLowerCase())) return true
    // 类型为空多半是未注册扩展名（如 .mrpack），按整合包候选处理
    if (!it.type) return true
  }
  return false
}

function showDropToast(text, ms = 4200) {
  dropToast.value = text
  clearTimeout(dropToastTimer)
  dropToastTimer = setTimeout(() => {
    dropToast.value = ''
  }, ms)
}

function onDragEnter(e) {
  if (!isFileDrag(e)) return
  // 必须阻止默认行为，否则 Electron 会尝试用窗口打开拖入的文件
  e.preventDefault()
  if (!isModpackDrag(e)) return
  dropDepth++
  dropActive.value = true
}

function onDragOver(e) {
  if (!isFileDrag(e)) return
  e.preventDefault()
  // 后续帧若读到了真实文件名且不是整合包，立即收起蒙版
  if (dropActive.value) {
    const names = dragFileNames(e)
    if (names.length && !names.some((n) => MODPACK_RE.test(n))) {
      resetDragState()
    }
  }
  if (e.dataTransfer) e.dataTransfer.dropEffect = dropActive.value ? 'copy' : 'none'
}

function onDragLeave(e) {
  if (!dropActive.value) return
  e.preventDefault()
  dropDepth = Math.max(0, dropDepth - 1)
  // relatedTarget 为空表示已经离开窗口，直接收起蒙版（避免计数残留）
  if (dropDepth === 0 || !e.relatedTarget) {
    dropDepth = 0
    dropActive.value = false
  }
}

/** 拖拽中途窗口失焦（Alt+Tab 等）时收起蒙版 */
function resetDragState() {
  dropDepth = 0
  dropActive.value = false
}

async function onDropFiles(e) {
  e.preventDefault()
  dropDepth = 0
  dropActive.value = false

  const files = Array.from(e.dataTransfer?.files || [])
  if (!files.length) return
  const file = files.find((f) => MODPACK_RE.test(f.name))
  if (!file) {
    showDropToast(t('drop.invalid'))
    return
  }

  const filePath = window.electronAPI?.getFilePath?.(file) || ''
  if (!filePath) {
    showDropToast(t('drop.noPath'))
    return
  }

  showDropToast(t('drop.inspecting'), 6000)
  try {
    const res = await window.electronAPI?.inspectModpack?.(filePath)
    if (!res?.success) {
      showDropToast(t('drop.inspectFailed') + (res?.error ? '：' + res.error : ''))
      return
    }
    try {
      dropInstances.value = (await window.electronAPI?.listInstances?.()) || []
    } catch {
      dropInstances.value = []
    }
    dropTarget.value = ''
    dropDialog.value = { path: filePath, info: res.info || {} }
    dropToast.value = ''
  } catch (err) {
    showDropToast(t('drop.inspectFailed') + '：' + (err?.message || err))
  }
}

function closeDropDialog() {
  dropDialog.value = null
}

async function startDropImport() {
  const current = dropDialog.value
  if (!current) return
  dropDialog.value = null
  dockVisible.value = true
  dockOpen.value = true
  showDropToast(t('drop.importing'), 6000)
  try {
    const res = await window.electronAPI?.importModpack?.({
      zipPath: current.path,
      instanceId: dropTarget.value,
      includeOptional: false
    })
    if (res && res.success === false) {
      showDropToast(t('drop.failed') + (res.error ? '：' + res.error : ''))
    } else {
      showDropToast(t('drop.done') + (current.info.name ? '：' + current.info.name : ''))
    }
  } catch (err) {
    showDropToast(t('drop.failed') + '：' + (err?.message || err))
  }
}

/* ==================== 启动器自动更新 ==================== */
const updateInfo = ref(null)
const updateStage = ref('')
const updateFile = ref('')
const updateError = ref('')
const updateBusy = ref(false)
let updateCheckTimer = null

/** 启动后自动检查更新（未配置更新源或已关闭自动检查时跳过，失败静默） */
async function autoCheckUpdate() {
  if (!window.electronAPI?.checkUpdate) return
  if (store.settings?.autoCheckUpdate === false) return
  if (!String(store.settings?.updateFeedUrl || '').trim()) return
  try {
    const res = await window.electronAPI.checkUpdate()
    if (res?.success && res.hasUpdate) {
      updateInfo.value = res
      updateStage.value = 'ready'
      updateError.value = ''
    }
  } catch {
    /* 启动检查静默失败，不打扰用户 */
  }
}

function dismissUpdate() {
  updateInfo.value = null
  updateStage.value = ''
  updateFile.value = ''
  updateError.value = ''
}

async function startUpdateDownload() {
  const info = updateInfo.value
  if (!info?.url) return
  updateBusy.value = true
  updateError.value = ''
  updateStage.value = 'downloading'
  dockVisible.value = true
  dockOpen.value = true
  try {
    const res = await window.electronAPI.downloadUpdate({
      url: info.url,
      sha1: info.sha1,
      size: info.size,
      version: info.latest
    })
    if (res && res.success === false) {
      updateStage.value = 'failed'
      updateError.value = res.error || t('update.downloadFailed')
    } else {
      updateFile.value = res?.file || ''
      updateStage.value = 'downloaded'
    }
  } catch (err) {
    updateStage.value = 'failed'
    updateError.value = err?.message || t('update.downloadFailed')
  } finally {
    updateBusy.value = false
  }
}

/** 安装更新：交给替换脚本，随后关闭启动器由脚本自动重启 */
async function installAppUpdate() {
  if (!updateFile.value) return
  updateBusy.value = true
  try {
    const res = await window.electronAPI.installUpdate(updateFile.value)
    if (res && res.success === false) {
      updateStage.value = 'failed'
      updateError.value = res.error || t('update.installFailed')
      return
    }
    window.electronAPI?.closeWindow?.()
  } catch (err) {
    updateStage.value = 'failed'
    updateError.value = err?.message || t('update.installFailed')
  } finally {
    updateBusy.value = false
  }
}

onMounted(async () => {
  await loadSettings()

  // 注册 AI agent：页面导航
  const navHandler = async (args = {}) => {
    const page = String(args.page || '').trim()
    if (!page || !panelMap[page]) return '未知页面：' + page
    activePanel.value = page
    await nextTick()
    return '已切换到「' + t(navDefs.find((n) => n.id === page)?.key || page) + '」页'
  }
  registerAgentHandler('navigate', navHandler)
  // 挂载主进程动作监听
  uninstallAgent = installAgentBridge()
  // 启动已启用的插件（延迟 1.5 秒，避免阻塞首屏）
  setTimeout(() => {
    launchAllPlugins(document.body).catch((e) => console.error('[Plugins] 启动失败', e))
  }, 1500)
  // 先加载主题列表（yml），再按持久化的主题 id 应用
  await loadThemes()
  applyTheme(store.settings.themeId)
  applyWindowChrome()

  // 启动自动检查更新（延迟 4 秒，先让首屏与主题稳定）
  updateCheckTimer = setTimeout(() => {
    autoCheckUpdate()
  }, 4000)

  // 初始化导航高亮块位置（等 DOM 就绪；首帧不播放过渡）
  await nextTick()
  updateIndicator()
  // 下一帧再开启过渡，避免「从顶部滑下来」
  requestAnimationFrame(() => {
    indicatorReady.value = true
  })
  window.addEventListener('resize', updateIndicator)

  // 拖入整合包（捕获阶段监听，避免被子组件的拖拽处理拦截）
  window.addEventListener('dragenter', onDragEnter, true)
  window.addEventListener('dragover', onDragOver, true)
  window.addEventListener('dragleave', onDragLeave, true)
  window.addEventListener('drop', onDropFiles, true)
  window.addEventListener('blur', resetDragState)

  if (window.electronAPI?.onDownloadProgress) {
    unsubscribe = window.electronAPI.onDownloadProgress((tasks) => {
      store.downloadTasks = tasks || []
      // 有新任务时自动展开下载坞
      if ((tasks || []).some((x) => x.status === 'downloading')) dockOpen.value = true
    })
    // 拉取一次当前任务（避免订阅前已有任务丢失）
    try {
      const existing = await window.electronAPI?.getDownloadTasks?.()
      if (Array.isArray(existing)) store.downloadTasks = existing
    } catch { /* 忽略 */ }

    // 全局限速
    try {
      const limit = await window.electronAPI?.getGlobalRateLimit?.()
      if (typeof limit === 'number') globalRateLimit.value = limit
    } catch { /* 忽略 */ }
  }

  // 初始化下载按钮显隐（无任务则开始 10 秒倒计时）
  syncDockVisibility()

  // 订阅游戏运行状态（“结束运行”按钮显隐）
  if (window.electronAPI?.onGameState) {
    unsubscribeGame = window.electronAPI.onGameState((state) => {
      gameRunning.value = !!state?.running
    })
  }
  try {
    const res = await window.electronAPI?.isGameRunning?.()
    const flag = typeof res === 'boolean' ? res : res?.running
    if (typeof flag === 'boolean') gameRunning.value = flag
  } catch { /* 忽略 */ }

  if (window.electronAPI?.onChatEvent) {
    unsubscribeChat = window.electronAPI.onChatEvent((payload) => {
      if (payload?.type === 'unread') chatUnread.value = payload.total || 0
      else if (payload?.type === 'message' && payload.message?.dir === 'in' && activePanel.value !== 'chat') {
        chatUnread.value++
      }
    })
  }

  // 同步最大化状态（标题栏按钮图标）
  try {
    maximized.value = !!(await window.electronAPI?.isMaximized?.())
  } catch { /* 忽略 */ }
  if (window.electronAPI?.onWindowMaximized) {
    unsubscribeMax = window.electronAPI.onWindowMaximized((flag) => {
      maximized.value = !!flag
    })
  }
})

// 背景图片/视频切换时实时重算控件透明度
watch(
  () => store.settings.backgroundImage,
  (path) => {
    measureBackgroundLuminance(path)
    applyWindowChrome()
  }
)
watch(
  () => [store.settings.backgroundVideo, store.settings.glassEffect, store.settings.glassOpacity],
  () => applyWindowChrome()
)

/**
 * 测量背景图平均亮度（缩到 32×32 采样），
 * 让遮罩强度与控件不透明度随壁纸明暗自适应，保证文字始终可读。
 */
function measureBackgroundLuminance(path) {
  if (!path) {
    setBackgroundLuminance(0)
    return
  }
  const img = new Image()
  img.onload = () => {
    try {
      const size = 32
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(img, 0, 0, size, size)
      const { data } = ctx.getImageData(0, 0, size, size)
      let sum = 0
      for (let i = 0; i < data.length; i += 4) {
        // 感知亮度（ITU-R BT.601）
        sum += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
      }
      setBackgroundLuminance(sum / (data.length / 4))
    } catch {
      setBackgroundLuminance(0.5)
    }
  }
  img.onerror = () => setBackgroundLuminance(0.5)
  img.src = toFileUrl(path)
}

// OLED 纯黑模式 / 自定义强调色 实时生效
watch(
  () => [store.settings.oledMode, store.settings.accentOverride, store.settings.themeId],
  () => {
    applyOledMode()
    applyAccentOverride()
  }
)

// 任务数量变化时重算下载按钮显隐（有任务即显示，清空后 10 秒隐藏）
watch(
  () => (store.downloadTasks || []).length,
  () => syncDockVisibility()
)
// 面板展开/收起时重算（展开中不隐藏）
watch(dockOpen, () => syncDockVisibility())

onBeforeUnmount(() => {
  if (typeof unsubscribe === 'function') unsubscribe()
  if (typeof unsubscribeMax === 'function') unsubscribeMax()
  if (typeof unsubscribeGame === 'function') unsubscribeGame()
  if (typeof unsubscribeChat === 'function') unsubscribeChat()
  clearDockHideTimer()
  clearTimeout(dropToastTimer)
  clearTimeout(updateCheckTimer)
  window.removeEventListener('resize', updateIndicator)
  window.removeEventListener('dragenter', onDragEnter, true)
  window.removeEventListener('dragover', onDragOver, true)
  window.removeEventListener('dragleave', onDragLeave, true)
  window.removeEventListener('drop', onDropFiles, true)
  window.removeEventListener('blur', resetDragState)
  try { uninstallAgent?.() } catch { /* 忽略 */ }
  try { stopAllPlugins() } catch { /* 忽略 */ }
  unregisterAgentHandler('navigate', null)
})

function minimize() {
  window.electronAPI?.minimizeWindow()
}
function close() {
  window.electronAPI?.closeWindow()
}
async function toggleMaximize() {
  try {
    const flag = await window.electronAPI?.toggleMaximize?.()
    if (typeof flag === 'boolean') maximized.value = flag
    else maximized.value = !maximized.value
  } catch {
    maximized.value = !maximized.value
  }
}

async function clearFinished() {
  try {
    const tasks = await window.electronAPI?.clearFinishedTasks?.()
    store.downloadTasks = Array.isArray(tasks)
      ? tasks
      : store.downloadTasks.filter((t) => t.status === 'downloading')
  } catch {
    store.downloadTasks = store.downloadTasks.filter((t) => t.status === 'downloading')
  }
}

function formatSpeed(bytesPerSec) {
  const n = Number(bytesPerSec) || 0
  if (n <= 0) return ''
  if (n < 1024) return `${Math.round(n)} B/s`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB/s`
  return `${(n / 1024 / 1024).toFixed(2)} MB/s`
}

function dockStatus(task) {
  if (!task) return ''
  if (task.status === 'completed') return t('dock.status.done')
  if (task.status === 'cancelled') return t('dock.status.cancelled')
  if (task.status === 'paused') {
    const pct = task.progress || 0
    return t('dock.status.paused', { pct })
  }
  if (task.status === 'failed') {
    return task.error ? `${t('dock.status.failed')} · ${task.error}` : t('dock.status.failed')
  }
  const pct = task.progress || 0
  const spd = formatSpeed(task.speed)
  const base = t('dock.status.downloading', { pct })
  return spd ? `${base} · ${spd}` : base
}

/* ---------------- 下载任务控制（暂停/继续/取消/重试/限速） ---------------- */
const globalRateLimit = ref(0)

async function pauseTask(task) {
  try {
    await window.electronAPI?.pauseDownload?.(task.id)
  } catch { /* 忽略 */ }
}
async function resumeTask(task) {
  try {
    await window.electronAPI?.resumeDownload?.(task.id)
  } catch { /* 忽略 */ }
}
async function cancelTask(task) {
  try {
    await window.electronAPI?.cancelDownload?.(task.id)
  } catch { /* 忽略 */ }
}
async function retryTask(task) {
  try {
    await window.electronAPI?.retryDownload?.(task.id)
  } catch { /* 忽略 */ }
}
async function onRateChange(e) {
  const value = Number(e.target.value) || 0
  globalRateLimit.value = value
  try {
    await window.electronAPI?.setGlobalRateLimit?.(value)
  } catch { /* 忽略 */ }
}

/* ---------------- 结束运行（强制结束 Minecraft 进程） ---------------- */
async function stopGame() {
  if (stopping.value) return
  stopping.value = true
  try {
    await window.electronAPI?.stopGame?.()
  } catch { /* 忽略 */ } finally {
    stopping.value = false
  }
}

function toFileUrl(p) {
  if (!p) return ''
  if (/^(https?|file):/i.test(p)) return p
  return 'file:///' + String(p).replace(/\\/g, '/')
}
</script>

<style scoped>
.window {
  position: relative;
  width: 100%;
  height: 100%;
  background: var(--bg);
  /* Apple 风格：整窗大圆角。原生形状由 main.js 的 setShape 同步成同一个半径，
     两边必须一致，否则系统圆角会在大圆角上切出「台阶」。 */
  border-radius: var(--win-radius);
  border: 1px solid var(--border);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  /* 圆角边缘更柔和：用高光描边代替硬边框 */
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, .04),
    0 1px 2px rgba(0, 0, 0, .10);
}

.window.maximized {
  /* 最大化时窗口贴到屏幕边缘，圆角必须归零，否则四角会露出桌面 */
  border-radius: 0;
  border: none;
}
.window.maximized .titlebar { border-radius: 0; }

/* 折射滤镜定义：不占布局、不接收事件 */
.lg-defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  pointer-events: none;
}

.bg-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: 0;
  pointer-events: none;
}

/* 背景遮罩：位于背景媒体之上、所有控件之下
   强度随壁纸亮度自适应（--bg-scrim-a 由 App.vue 测量后写入） */
.bg-scrim {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(10, 11, 15, min(.9, calc(var(--bg-scrim-a, .5) * .72 + .16))),
    rgba(10, 11, 15, min(.94, calc(var(--bg-scrim-a, .5) * .84 + .22)))
  );
}

/* ---------- 标题栏 ---------- */
.titlebar {
  position: relative;
  z-index: 10;
  height: 44px;
  flex: 0 0 44px;
  background: var(--surface);
  border-radius: var(--win-radius) var(--win-radius) 0 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  -webkit-app-region: drag;
}
.title-left {
  display: flex;
  align-items: center;
  margin-left: 16px;
}
.logo {
  width: 34px;
  height: 34px;
  object-fit: contain;
}
.app-title {
  margin-left: 12px;
  font-size: 14px;
  font-weight: 600;
}
.title-right {
  display: flex;
  -webkit-app-region: no-drag;
}
.win-btn {
  width: 46px;
  height: 44px;
  border: none;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background .12s ease;
}
.win-btn:hover { background: var(--hover); }
.win-btn.close:hover { background: #E81123; color: #fff; }

/* ---------- 主体 ---------- */
.body {
  position: relative;
  z-index: 5;
  flex: 1;
  display: flex;
  min-height: 0;
}

/* ---------- 左侧导航 ---------- */
.sidebar {
  width: 132px;
  flex: 0 0 132px;
  background: var(--bg);
  padding-top: 8px;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overflow-x: hidden;
  transition: width .18s ease, flex-basis .18s ease;
}
.nav-list { display: flex; flex-direction: column; }
.side-foot {
  margin: 40px 0 16px 20px;
  font-size: 10px;
  color: var(--text-muted);
  opacity: .5;
  line-height: 1.6;
  white-space: nowrap;
}

/* ---------- 折叠态：仅显示图标 ---------- */
.sidebar.collapsed {
  width: 60px;
  flex: 0 0 60px;
}
.sidebar.collapsed .navbtn {
  justify-content: center;
  padding-left: 0;
  padding-right: 0;
}
.sidebar.collapsed .navbtn .label { display: none; }
.sidebar.collapsed .side-foot { display: none; }

/* 折叠开关按钮（三个小横杠） */
.navbtn.collapse-toggle {
  margin-bottom: 6px;
  opacity: .7;
}
.navbtn.collapse-toggle:hover { opacity: 1; }

/* ---------- 内容区 ---------- */
.content {
  flex: 1;
  margin: 20px;
  position: relative;
  min-width: 0;
  min-height: 0;
  /* 为页面切换的 3D 纵深提供视角 */
  perspective: 1400px;
  /* 隔离内部布局/绘制，避免面板切换时的重排扩散到侧栏 */
  contain: layout style;
}

/* ---------- 下载浮层 ---------- */
.download-dock {
  position: absolute;
  right: 24px;
  bottom: 24px;
  z-index: 50;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  /* 这里绝不能加 backdrop-filter / filter：
     它会把整个 .download-dock 的包围盒变成一张位图，圆形的下载按钮
     在包围盒里就会留下一个「方形的模糊色块」（用户看到的显示异常）。 */
}
.dock-panel {
  width: 360px;
  max-height: 380px;
  margin-bottom: 10px;
  background: var(--surface-alt);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.dock-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px 8px;
  font-size: 14px;
  font-weight: 600;
}
.dock-head-right { display: flex; align-items: center; gap: 6px; }
.dock-rate {
  background: var(--bg);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  font-size: 11px;
  padding: 3px 4px;
  outline: none;
  cursor: pointer;
}
.dock-list { padding: 0 12px 12px; overflow-y: auto; }
.dock-empty { padding: 12px 4px; font-size: 12px; }
.dock-item { padding: 8px 4px; }
.dock-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dock-item-title { font-size: 13px; flex: 1; min-width: 0; }
.dock-item-actions { display: flex; gap: 4px; flex: 0 0 auto; }
.mini {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  border-radius: var(--radius-xs);
  font-size: 11px;
  padding: 2px 7px;
  cursor: pointer;
  transition: background .12s ease, border-color .12s ease;
}
.mini:hover { background: var(--hover); border-color: var(--accent); color: var(--accent); }
.dock-fab {
  position: relative;
  z-index: 2;
  width: 54px;
  height: 54px;
  border-radius: 999px;
  border: none;
  background: var(--accent-fill);
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 不要用 box-shadow 做外发光：在透明/亚克力窗口里，box-shadow 的模糊层
     会被合成到元素包围盒上，圆形按钮就会拖出一个「方形」暗块。
     改成 ::before 的圆形径向渐变（纯 alpha，天然跟着圆角）。 */
  box-shadow: none;
  /* 不用 isolation / will-change：它们会额外提升合成层，同样容易出方框 */
  transition:
    background .24s ease,
    transform .34s cubic-bezier(.34, 1.4, .64, 1);
}
/* 圆形投影 */
.dock-fab::before {
  content: '';
  position: absolute;
  inset: -12px;
  z-index: -1;
  border-radius: 999px;
  pointer-events: none;
  background: radial-gradient(
    closest-side,
    rgba(0, 0, 0, .34) 0%,
    rgba(0, 0, 0, .22) 52%,
    rgba(0, 0, 0, .07) 76%,
    rgba(0, 0, 0, 0) 100%
  );
}
/* Apple 质感：顶部高光 + 底部内阴影 + 1px 镜面描边 */
.dock-fab::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(255, 255, 255, .34) 0%,
    rgba(255, 255, 255, .10) 42%,
    rgba(0, 0, 0, .02) 58%,
    rgba(0, 0, 0, .14) 100%
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, .52),
    inset 0 -1px 0 rgba(0, 0, 0, .16),
    inset 0 0 0 1px rgba(255, 255, 255, .12);
}
.dock-fab svg {
  position: relative;
  z-index: 1;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, .22));
}
.dock-fab:hover {
  background: var(--accent-hover);
  transform: translateY(-2px) scale(1.05);
}
.dock-fab:active { transform: translateY(0) scale(.94); }
.dock-fab.active { background: var(--accent-hover); }
.dock-fab:focus-visible {
  outline: 2px solid var(--accent-line);
  outline-offset: 3px;
}

/* 按钮行：下载按钮在右，“结束运行”按钮自动排在其左侧；
   下载按钮隐藏时“结束运行”按钮自动占据其位置（同一锚点，随窗口变化） */
.dock-actions {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: row;
  align-items: flex-end;
  gap: 10px;
}
.stop-fab {
  position: relative;
  z-index: 2;
  width: 54px;
  height: 54px;
  border-radius: 999px;
  border: none;
  background: var(--danger-fill);
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 同 .dock-fab：圆形按钮不用 box-shadow 外发光，避免合成出方形暗块 */
  box-shadow: none;
  transition:
    background .24s ease,
    transform .34s cubic-bezier(.34, 1.4, .64, 1),
    opacity .2s ease;
}
.stop-fab::before {
  content: '';
  position: absolute;
  inset: -12px;
  z-index: -1;
  border-radius: 999px;
  pointer-events: none;
  background: radial-gradient(
    closest-side,
    rgba(0, 0, 0, .34) 0%,
    rgba(0, 0, 0, .22) 52%,
    rgba(0, 0, 0, .07) 76%,
    rgba(0, 0, 0, 0) 100%
  );
}
.stop-fab::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(255, 255, 255, .32) 0%,
    rgba(255, 255, 255, .08) 42%,
    rgba(0, 0, 0, .04) 58%,
    rgba(0, 0, 0, .16) 100%
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, .46),
    inset 0 -1px 0 rgba(0, 0, 0, .18),
    inset 0 0 0 1px rgba(255, 255, 255, .10);
}
.stop-fab:hover { background: var(--danger-fill-hover); transform: translateY(-2px) scale(1.05); }
.stop-fab:active { transform: translateY(0) scale(.94); }
.stop-fab:disabled { opacity: .55; cursor: default; transform: none; }

/* ---------- 拖入整合包 ---------- */
/* 灰色蒙版：拖拽整合包时覆盖整个窗口并阻断操作 */
.drop-mask {
  position: fixed;
  inset: 0;
  z-index: 9600;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(96, 100, 108, .58);
  backdrop-filter: saturate(.45) blur(3px);
  cursor: copy;
}
.drop-mask-dialog {
  cursor: default;
  background: rgba(30, 32, 38, .42);
}
.drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 34px 56px;
  border: 3px dashed rgba(255, 255, 255, .78);
  border-radius: var(--radius-2xl);
  color: #fff;
  text-shadow: 0 2px 10px rgba(0, 0, 0, .38);
  animation: drop-pop calc(.24s * var(--anim-scale, 1)) cubic-bezier(.2, .9, .25, 1.12) both;
}
.drop-icon {
  width: 72px;
  height: 72px;
  margin-bottom: 12px;
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, .3));
}
.drop-title {
  font-size: 22px;
  font-weight: 800;
  letter-spacing: 1px;
}
@keyframes drop-pop {
  from { opacity: 0; transform: scale(.94); }
  to { opacity: 1; transform: scale(1); }
}

/* 导入确认弹窗 */
.drop-dialog {
  width: min(440px, 88vw);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px 22px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, .34);
  animation: drop-pop calc(.22s * var(--anim-scale, 1)) cubic-bezier(.2, .9, .25, 1.08) both;
}
.drop-dialog-title {
  font-size: 15px;
  font-weight: 700;
  margin-bottom: 14px;
}
.drop-dialog-info {
  display: flex;
  flex-direction: column;
  gap: 9px;
  font-size: 13px;
}
.drop-kv {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
}
.drop-kv span { color: var(--text-secondary, #888); flex: 0 0 auto; }
.drop-kv b { font-weight: 600; text-align: right; word-break: break-all; }
.drop-target {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 16px;
  font-size: 12px;
  color: var(--text-secondary, #888);
}
.drop-select {
  height: 34px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-alt);
  color: var(--text);
  font-size: 13px;
}
.drop-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}

/* 更新说明 */
.update-notes {
  margin-top: 14px;
  max-height: 32vh;
  overflow: auto;
  padding: 10px 12px;
  border-radius: var(--radius-lg);
  background: var(--surface-alt);
  color: var(--text-secondary, #666);
  font-size: 12.5px;
  line-height: 1.7;
  white-space: pre-line;
}
.update-hint {
  margin-top: 12px;
  font-size: 12.5px;
}
.update-error {
  margin-top: 12px;
  color: #E5484D;
  font-size: 12.5px;
  line-height: 1.6;
  word-break: break-all;
}

/* 操作提示 */
.drop-toast {
  position: fixed;
  left: 50%;
  bottom: 34px;
  transform: translateX(-50%);
  z-index: 9700;
  max-width: 70vw;
  padding: 10px 18px;
  border-radius: var(--radius-lg);
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 14px 40px rgba(0, 0, 0, .3);
}

.drop-fade-enter-active,
.drop-fade-leave-active {
  transition: opacity calc(.18s * var(--anim-scale, 1)) ease;
}
.drop-fade-enter-from,
.drop-fade-leave-to {
  opacity: 0;
}
</style>
