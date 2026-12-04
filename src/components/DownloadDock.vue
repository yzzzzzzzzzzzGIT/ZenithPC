<template>
  <div class="download-dock" :class="'path-' + path">
    <transition name="dock-in">
      <div v-if="open" class="dock-panel">
        <div class="dock-head">
          <span>{{ t('dock.title') }}</span>
          <div class="dock-head-right">
            <select class="dock-rate" :value="rateLimit" :title="t('dock.rateLimit')" @change="emit('rate-change', $event)">
              <option :value="0">{{ t('dock.rate.unlimited') }}</option>
              <option :value="1048576">1 MB/s</option>
              <option :value="5242880">5 MB/s</option>
              <option :value="10485760">10 MB/s</option>
            </select>
            <button class="btn" style="padding:3px 8px;font-size:11px" @click="emit('clear-finished')">
              {{ t('dock.clearFinished') }}
            </button>
            <!-- 收起：下载中也能关，关闭后不会被进度推送重新拉开 -->
            <button class="mini dock-close" :title="t('dock.collapse')" @click="emit('toggle')">×</button>
          </div>
        </div>
        <div class="dock-list">
          <div v-if="!tasks.length" class="dock-empty muted">{{ t('dock.empty') }}</div>
          <div v-for="task in tasks" :key="task.id" class="dock-item" :class="'st-' + task.status">
            <div class="dock-item-top">
              <div class="dock-item-title ellipsis">{{ task.title }}</div>
              <div class="dock-item-actions">
                <button
                  v-if="task.status === 'downloading' && task.controllable"
                  class="mini"
                  :title="t('dock.pause')"
                  @click="emit('pause', task)"
                >{{ t('dock.pause') }}</button>
                <button
                  v-if="task.status === 'paused' && task.controllable"
                  class="mini"
                  :title="t('dock.resume')"
                  @click="emit('resume', task)"
                >{{ t('dock.resume') }}</button>
                <button
                  v-if="(task.status === 'downloading' || task.status === 'paused') && task.controllable"
                  class="mini"
                  :title="t('dock.cancel')"
                  @click="emit('cancel', task)"
                >{{ t('dock.cancel') }}</button>
                <button
                  v-if="task.status === 'failed' || task.status === 'cancelled'"
                  class="mini"
                  :title="t('dock.retry')"
                  @click="emit('retry', task)"
                >{{ t('dock.retry') }}</button>
              </div>
            </div>
            <div class="muted dock-item-status">{{ statusText(task) }}</div>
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
          @click="emit('stop-game')"
        >
          <svg width="20" height="20" viewBox="0 0 24 24">
            <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
          </svg>
        </button>
      </transition>

      <!-- 下载按钮：无下载任务 10 秒后自动隐藏 -->
      <transition name="fab-in">
        <button
          v-if="visible"
          class="dock-fab"
          :class="{ active: open }"
          :title="t('dock.title')"
          @click="emit('toggle')"
        >
          <svg width="22" height="22" viewBox="0 0 24 24">
            <path
              d="M11 3 L13 3 L13 11 L16.5 11 L12 16 L7.5 11 L11 11 Z M4 18 L20 18 L20 20 L4 20 Z"
              fill="currentColor"
            />
          </svg>
          <!-- 有进行中任务但面板收起时，用角标提示进度 -->
          <span v-if="!open && activeCount > 0" class="dock-badge">{{ activeCount }}</span>
        </button>
      </transition>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { t } from '../i18n.js'
import { activeTasks } from '../utils/dockState.js'

const props = defineProps({
  tasks: { type: Array, default: () => [] },
  open: { type: Boolean, default: false },
  visible: { type: Boolean, default: false },
  gameRunning: { type: Boolean, default: false },
  stopping: { type: Boolean, default: false },
  rateLimit: { type: Number, default: 0 },
  /** 渲染路径：portal（独立层）/ inline（窗口内嵌） */
  path: { type: String, default: 'portal' }
})

const emit = defineEmits(['toggle', 'pause', 'resume', 'cancel', 'retry', 'clear-finished', 'rate-change', 'stop-game'])

const activeCount = computed(() => activeTasks(props.tasks).length)

function formatSpeed(bytesPerSec) {
  const n = Number(bytesPerSec) || 0
  if (n <= 0) return ''
  if (n < 1024) return `${Math.round(n)} B/s`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB/s`
  return `${(n / 1024 / 1024).toFixed(2)} MB/s`
}

function statusText(task) {
  if (!task) return ''
  if (task.status === 'completed') return t('dock.status.done')
  if (task.status === 'cancelled') return t('dock.status.cancelled')
  if (task.status === 'paused') return t('dock.status.paused', { pct: task.progress || 0 })
  if (task.status === 'failed') {
    return task.error ? `${t('dock.status.failed')} · ${task.error}` : t('dock.status.failed')
  }
  const base = t('dock.status.downloading', { pct: task.progress || 0 })
  const spd = formatSpeed(task.speed)
  return spd ? `${base} · ${spd}` : base
}
</script>

<style scoped>
/* 两条渲染路径共用同一个定位容器：
   - portal：Teleport 到 body，独立合成层，不受 .window 的 overflow/圆角裁切；
   - inline：直接留在窗口内，作为 portal 不可用时的回退。 */
.download-dock {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 50;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  /* 不给自己加 transform / filter：否则会新建合成层，圆角按钮的
     半透明边缘在亚克力窗口上会拖出方形暗块 */
}
.download-dock.path-inline {
  position: absolute;
  z-index: 50;
}

.dock-panel {
  position: relative;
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
.dock-close { line-height: 1; font-size: 13px; padding: 3px 6px; }
.dock-list { padding: 0 12px 12px; overflow-y: auto; }
.dock-empty { padding: 12px 4px; font-size: 12px; }
.dock-item { padding: 8px 4px; }
.dock-item.st-completed .dock-item-title,
.dock-item.st-cancelled .dock-item-title { opacity: .68; }
.dock-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dock-item-title { font-size: 13px; flex: 1; min-width: 0; }
.dock-item-actions { display: flex; gap: 4px; flex: 0 0 auto; }
.dock-item-status { font-size: 11px; margin: 2px 0 4px; }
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
  /* 不用 box-shadow 外发光：模糊层会被合成进元素包围盒，圆形按钮拖出方形暗块 */
  box-shadow: none;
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
/* 顶部高光 + 底部内阴影 + 1px 镜面描边 */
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
.dock-fab:hover { background: var(--accent-hover); transform: translateY(-2px) scale(1.05); }
.dock-fab:active { transform: translateY(0) scale(.94); }
.dock-fab.active { background: var(--accent-hover); }
.dock-fab:focus-visible { outline: 2px solid var(--accent-line); outline-offset: 3px; }
/* 收起状态下的计数角标 */
.dock-badge {
  position: absolute;
  top: -2px;
  right: -2px;
  z-index: 2;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--danger-fill, #d9534f);
  color: #fff;
  font-size: 11px;
  line-height: 18px;
  text-align: center;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .28);
}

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
</style>
