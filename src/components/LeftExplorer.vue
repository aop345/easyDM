<template>
  <div class="panel-with-close">
    <el-tabs v-model="activeTab" class="explorer-tabs">
      <el-tab-pane name="project">
        <template #label><span class="tab-label">{{ t('tab.project') }}</span></template>
        <ProjectTree />
      </el-tab-pane>
      <el-tab-pane name="objects">
        <template #label><span class="tab-label">{{ t('tab.objects') }}</span></template>
        <TableObjectList />
      </el-tab-pane>
      <el-tab-pane name="search">
        <template #label><span class="tab-label">{{ t('tab.search') }}</span></template>
        <GlobalSearchPanel />
      </el-tab-pane>
    </el-tabs>
    <el-button class="panel-close" link size="small" :title="t('common.close')" @click="layout.setLeftVisible(false)">
      <X :size="14" />
    </el-button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { X } from 'lucide-vue-next'
import { useI18n } from '../app/i18n'
import { useExplorerStore } from '../app/stores/explorer'
import { useLayoutStore } from '../app/stores/layout'
import type { ExplorerTab } from '../app/stores/explorer'
import GlobalSearchPanel from './explorer/GlobalSearchPanel.vue'
import ProjectTree from './explorer/ProjectTree.vue'
import TableObjectList from './explorer/TableObjectList.vue'

const explorer = useExplorerStore()
const layout = useLayoutStore()
const { t } = useI18n()

const activeTab = computed<ExplorerTab>({
  get: () => explorer.activeTab,
  set: (tab) => explorer.setActiveTab(tab)
})
</script>

<style scoped>
.panel-with-close { position: relative; height: 100%; }
.explorer-tabs { height: 100%; display: flex; flex-direction: column; }
:deep(.el-tabs__header) { padding-right: 26px; }
.panel-close { position: absolute; top: 6px; right: 4px; z-index: 5; padding: 2px; }
:deep(.el-tabs__content) { flex: 1; min-height: 0; overflow: auto; padding: var(--space-2); }
</style>
