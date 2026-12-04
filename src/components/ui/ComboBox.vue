<template>
  <div ref="root" class="combobox" :class="{ open }">
    <div ref="trigger" class="trigger" @click="toggle">
      <span class="value" :class="{ placeholder: !hasValue }">{{ displayText }}</span>
      <svg width="10" height="6" viewBox="0 0 10 6" fill="none">
        <path d="M0 0 L5 5 L10 0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>
    <!-- 菜单用 position: fixed 覆盖层渲染：
         以前它 absolute 定位在 .combobox 里，展开时会被容器裁剪 / 撑高整行
         （版本、加载器筛选一展开整栏就被推开）。固定定位后完全脱离布局流，
         永远「直接展开」在触发框下方，不会再动到外面任何一栏的高度。 -->
    <transition name="fade">
      <div v-if="open" class="menu menu-fixed" :style="menuStyle">
        <div
          v-if="clearable && hasValue"
          class="option option-clear"
          :class="{ selected: modelValue === null }"
          @click="choose(null)"
        >
          <span class="ellipsis">{{ clearLabel }}</span>
          <svg class="tick" width="14" height="12" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>
        <div
          v-for="opt in normalizedOptions"
          :key="opt.value"
          class="option"
          :class="{ selected: opt.value === modelValue }"
          @click="choose(opt.value)"
        >
          <span class="ellipsis">{{ opt.label }}</span>
          <svg class="tick" width="14" height="12" viewBox="0 0 14 12" fill="none">
            <path d="M2 6 L6 10 L12 2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'

const props = defineProps({
  modelValue: { type: [String, Number, null], default: null },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '请选择' },
  /** 是否允许清除（选回默认/全部）。为 true 且有选中值时，菜单顶部显示清除项 */
  clearable: { type: Boolean, default: false },
  /** 清除项文案 */
  clearLabel: { type: String, default: '全部' }
})
const emit = defineEmits(['update:modelValue', 'change'])

const root = ref(null)
const trigger = ref(null)
const open = ref(false)
/** 覆盖层坐标（视口坐标）：在打开的那一刻按触发框位置算一次 */
const menuStyle = ref({})

const normalizedOptions = computed(() =>
  props.options.map((o) =>
    typeof o === 'object' && o !== null
      ? { label: String(o.label ?? o.value), value: o.value }
      : { label: String(o), value: o }
  )
)

const hasValue = computed(() => props.modelValue !== null && props.modelValue !== undefined && props.modelValue !== '')
const displayText = computed(() => {
  const hit = normalizedOptions.value.find((o) => o.value === props.modelValue)
  return hit ? hit.label : props.placeholder
})

/** 把菜单摆到触发框正下方；空间不足时向上翻，并夹在视口内 */
const MENU_MAX_H = 260
function placeMenu() {
  const el = trigger.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const gap = 6
  const below = window.innerHeight - r.bottom - gap
  const above = r.top - gap
  // 优先向下展开；下方空间不足且上方更宽裕时向上展开
  const flip = below < 160 && above > below
  const height = Math.min(MENU_MAX_H, Math.max(120, flip ? above : below))
  const top = flip ? Math.max(8, r.top - gap - height) : r.bottom + gap
  const width = Math.max(140, r.width)
  const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8)
  menuStyle.value = {
    position: 'fixed',
    top: top + 'px',
    left: left + 'px',
    width: width + 'px',
    maxHeight: height + 'px',
    zIndex: 3000
  }
}

function toggle() {
  open.value = !open.value
  if (open.value) placeMenu()
}

function choose(value) {
  emit('update:modelValue', value)
  emit('change', value)
  open.value = false
}

function onDocClick(e) {
  if (open.value && root.value && !root.value.contains(e.target)) open.value = false
}
function onViewportChange() {
  if (open.value) placeMenu()
}

// 外部把值改掉（例如切换分类清空筛选）时不残留展开状态
watch(() => props.modelValue, () => {
  if (open.value) placeMenu()
})

onMounted(() => {
  document.addEventListener('mousedown', onDocClick)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocClick)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
})
</script>

<style scoped>
.menu-fixed {
  /* 固定定位覆盖层：不参与父级布局，也不会被 overflow 裁剪 */
  position: fixed;
  box-sizing: border-box;
}
</style>
