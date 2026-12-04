<template>
  <transition name="cl">
    <div v-if="open" class="cl-mask" @click.self="close">
      <div class="cl-card" role="dialog" aria-modal="true" :aria-label="t('changelog.title')">
        <div class="cl-glow" aria-hidden="true"></div>

        <header class="cl-head">
          <div class="cl-badge">v{{ latest.version }}</div>
          <div class="cl-titles">
            <div class="cl-title">{{ t('changelog.title') }}</div>
            <div class="cl-date">{{ t('changelog.released') }} {{ latest.date }}</div>
          </div>
          <button class="cl-close" :aria-label="t('common.close')" @click="close">
            <svg width="12" height="12" viewBox="0 0 12 12">
              <path d="M2 2 L10 10 M10 2 L2 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
          </button>
        </header>

        <ul class="cl-list">
          <li v-for="(item, i) in items" :key="i" :style="{ animationDelay: 110 + i * 55 + 'ms' }">
            <span class="cl-dot"></span>
            <span>{{ item }}</span>
          </li>
        </ul>

        <footer class="cl-foot">
          <span class="cl-hint">{{ t('changelog.hint') }}</span>
          <button class="btn accent" @click="close">{{ t('changelog.ok') }}</button>
        </footer>
      </div>
    </div>
  </transition>
</template>

<script setup>
/**
 * 首次打开新版本时弹出一次更新日志。
 * 用 localStorage 记录“已读版本”，与 APP_VERSION 相同则不再弹出。
 */
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { t, locale } from '../i18n.js'
import { CHANGELOG } from '../data/changelog.js'
import { APP_VERSION } from '../version.js'

const SEEN_KEY = 'zenithpc.changelogSeen'
const open = ref(false)
const latest = CHANGELOG[0]
const items = computed(() => (locale.value === 'en-US' ? latest.en : latest.zh))

let timer = null

function close() {
  open.value = false
}

function onKey(e) {
  if (e.key === 'Escape' && open.value) close()
}

onMounted(() => {
  // 等主界面入场动画结束再弹，避免和面板过渡叠在一起
  timer = setTimeout(() => {
    try {
      if (localStorage.getItem(SEEN_KEY) !== APP_VERSION) {
        open.value = true
        // 显示即记账，避免异常退出导致每次启动都弹
        localStorage.setItem(SEEN_KEY, APP_VERSION)
      }
    } catch {
      /* 忽略 */
    }
  }, 700)
  window.addEventListener('keydown', onKey)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKey)
  if (timer) clearTimeout(timer)
})
</script>

<style scoped>
.cl-mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  background: rgba(8, 12, 20, 0.42);
  backdrop-filter: blur(10px) saturate(1.2);
}

.cl-card {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(460px, calc(100vw - 64px));
  max-height: min(72vh, 560px);
  padding: 20px 22px 16px;
  overflow: hidden;
  color: #eef2ff;
  border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: linear-gradient(160deg, rgba(42, 50, 70, 0.97), rgba(21, 27, 41, 0.98));
  box-shadow:
    0 28px 70px rgba(0, 0, 0, 0.48),
    inset 0 1px 0 rgba(255, 255, 255, 0.12);
}

.cl-glow {
  position: absolute;
  top: -90px;
  left: 50%;
  width: 320px;
  height: 200px;
  transform: translateX(-50%);
  pointer-events: none;
  background: radial-gradient(closest-side, rgba(96, 150, 255, 0.4), transparent);
  filter: blur(6px);
}

.cl-head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
}

.cl-badge {
  flex: none;
  padding: 5px 10px;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.3px;
  color: #cfe0ff;
  border-radius: 12px;
  background: rgba(96, 150, 255, 0.16);
  border: 1px solid rgba(96, 150, 255, 0.32);
}

.cl-titles {
  flex: 1;
  min-width: 0;
}
.cl-title {
  font-size: 15px;
  font-weight: 600;
}
.cl-date {
  margin-top: 2px;
  font-size: 11.5px;
  color: rgba(238, 242, 255, 0.5);
}

.cl-close {
  display: grid;
  place-items: center;
  flex: none;
  width: 26px;
  height: 26px;
  color: rgba(238, 242, 255, 0.6);
  border: none;
  border-radius: 12px;
  background: transparent;
  cursor: pointer;
  transition: background-color 0.18s ease, color 0.18s ease;
}
.cl-close:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
}

.cl-list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 16px 0 4px;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}
.cl-list li {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  font-size: 13px;
  line-height: 1.65;
  color: rgba(238, 242, 255, 0.86);
  animation: cl-item 0.42s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.cl-dot {
  flex: none;
  width: 5px;
  height: 5px;
  margin-top: 7px;
  border-radius: 50%;
  background: #6a9bff;
  box-shadow: 0 0 8px rgba(106, 155, 255, 0.8);
}

.cl-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.cl-hint {
  font-size: 11.5px;
  color: rgba(238, 242, 255, 0.42);
}

@keyframes cl-item {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 遮罩淡入 + 卡片弹性上浮 */
.cl-enter-active,
.cl-leave-active {
  transition: opacity 0.22s ease;
}
.cl-enter-active .cl-card {
  transition: transform 0.44s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s ease;
}
.cl-leave-active .cl-card {
  transition: transform 0.2s ease, opacity 0.2s ease;
}
.cl-enter-from,
.cl-leave-to {
  opacity: 0;
}
.cl-enter-from .cl-card {
  opacity: 0;
  transform: translateY(18px) scale(0.96);
}
.cl-leave-to .cl-card {
  opacity: 0;
  transform: translateY(8px) scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .cl-list li {
    animation: none;
  }
  .cl-enter-active .cl-card,
  .cl-leave-active .cl-card {
    transition: none;
  }
}
</style>
