<template>
  <div ref="root" class="combobox" :class="{ open }">
    <div class="trigger" @click="toggle">
      <span class="value" :class="{ placeholder: !hasValue }">{{ displayText }}</span>
      <svg width="10" height="6" viewBox="0 0 10 6" fill="none">
        <path d="M0 0 L5 5 L10 0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>
    <transition name="fade">
      <div v-if="open" class="menu">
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
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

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
const open = ref(false)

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

function toggle() {
  open.value = !open.value
}
function choose(value) {
  emit('update:modelValue', value)
  emit('change', value)
  open.value = false
}
function onDocClick(e) {
  if (root.value && !root.value.contains(e.target)) open.value = false
}
onMounted(() => document.addEventListener('mousedown', onDocClick))
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocClick))
</script>
