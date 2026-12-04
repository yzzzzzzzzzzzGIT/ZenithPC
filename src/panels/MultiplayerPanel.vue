<template>
  <div class="panel-mp">
    <!-- 陶瓦联机（MultiplayerTool 源码原样保留，不做任何改动） -->
    <MultiplayerTool />
  </div>
</template>

<script setup>
/**
 * MultiplayerPanel —— 联机（独立导航页）
 *
 * 只保留「陶瓦联机」一种模式：
 *  - 原来还有「ZenithPC 内置联机」「红石联机」两个占位，现已移除
 *  - 进入页面直接打开陶瓦联机，不再经过模式选择页
 *  - MultiplayerTool.vue 源码未做任何改动
 */
import MultiplayerTool from '../components/lab/MultiplayerTool.vue'
</script>

<style scoped>
.panel-mp {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding-bottom: 24px;
}
</style>
