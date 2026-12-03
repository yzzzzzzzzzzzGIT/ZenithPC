<template>
  <div class="panel-lab">
    <div class="lb-head">
      <div>
        <div class="title-xl">{{ t('lab.title') }}</div>
        <div class="muted sub">{{ t('lab.subtitle') }}</div>
      </div>
    </div>

    <!-- 标签页 -->
    <div class="segmented tabs">
      <button
        v-for="tab in TABS"
        :key="tab.id"
        class="seg"
        :class="{ active: active === tab.id }"
        @click="switchTab(tab.id)"
      >
        {{ t(tab.key) }}
      </button>
    </div>

    <div class="lb-body">
      <!-- ================= 渐变文字 ================= -->
      <section v-if="active === 'gradient'">
        <GradientTool />
      </section>

      <!-- ================= 种子地图 ================= -->
      <section v-else-if="active === 'seed'">
        <SeedMapTool />
      </section>

      <!-- ================= 3D 投影工坊 ================= -->
      <section v-else-if="active === 'schematic'">
        <SchematicTool />
      </section>

      <!-- ================= 配方生成器 ================= -->
      <section v-else-if="active === 'recipe'">
        <RecipeTool />
      </section>

      <!-- ================= 模组翻译 ================= -->
      <section v-else-if="active === 'translate'">
        <TranslateTool />
      </section>
    </div>
  </div>
</template>

<script setup>
/**
 * LabPanel —— 实验室容器（自制 UI）
 *
 * 各工具页独立成组件（src/components/lab/*），本容器只负责标签切换：
 *  - 渐变文字     GradientTool
 *  - 种子地图     SeedMapTool（cubiomes 精确世界生成）
 *  - 3D 投影工坊  SchematicTool（投影文件预览）
 *  - 配方生成器   RecipeTool
 *  - 模组翻译     TranslateTool
 *
 * 注：一键联机已提升为左侧导航的一级入口，见 panels/MultiplayerPanel.vue。
 */
import { ref } from 'vue'
import { t } from '../i18n.js'
import GradientTool from '../components/lab/GradientTool.vue'
import SeedMapTool from '../components/lab/SeedMapTool.vue'
import SchematicTool from '../components/lab/SchematicTool.vue'
import RecipeTool from '../components/lab/RecipeTool.vue'
import TranslateTool from '../components/lab/TranslateTool.vue'

const TABS = [
  { id: 'gradient', key: 'lab.tab.gradient' },
  { id: 'seed', key: 'lab.tab.seed' },
  { id: 'schematic', key: 'lab.tab.schematic' },
  { id: 'recipe', key: 'lab.tab.recipe' },
  { id: 'translate', key: 'lab.tab.translate' }
]

const active = ref('gradient')

function switchTab(id) {
  active.value = id
}
</script>

<style scoped>
.panel-lab {
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 24px;
}
.lb-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.sub {
  font-size: 12px;
  margin-top: 2px;
}
.tabs {
  flex-wrap: wrap;
}
.lb-body {
  display: flex;
  flex-direction: column;
}
</style>
