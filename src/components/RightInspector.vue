<template>
  <div class="panel-with-close">
    <template v-if="view === 'table' && selectedTableId">
      <div class="flat-tabs">
        <button v-for="section in tableSections" :key="section.id" type="button" :class="{ active: diagramStore.tableSection === section.id }" @click="diagramStore.setTableSection(section.id)">{{ section.label }}</button>
        <button type="button" :class="{ active: diagramStore.tableSection === 'ai' }" @click="diagramStore.setTableSection('ai')">{{ t('tab.ai') }}</button>
      </div>
      <div class="flat-content">
        <TableProperties v-if="diagramStore.tableSection !== 'ai'" :table-id="selectedTableId" :section="diagramStore.tableSection" />
        <AiAssistantPanel v-else :key="diagramStore.activeDiagramId ?? 'none'" />
      </div>
    </template>
    <el-tabs v-else v-model="tab" class="inspector-tabs">
      <el-tab-pane name="properties">
        <template #label><span class="tab-label">{{ t('tab.properties') }}</span></template>
        <BatchProperties v-if="view === 'batch'" />
        <ColumnProperties v-else-if="view === 'column' && selectedTableId && selectedColumnId" :table-id="selectedTableId" :column-id="selectedColumnId" />
        <RelationshipProperties v-else-if="view === 'relationship' && selectedForeignKeyId" :foreign-key-id="selectedForeignKeyId" />
        <DiagramProperties v-else />
      </el-tab-pane>
      <el-tab-pane name="ai">
        <template #label><span class="tab-label">{{ t('tab.ai') }}</span></template>
        <AiAssistantPanel :key="diagramStore.activeDiagramId ?? 'none'" />
      </el-tab-pane>
    </el-tabs>
    <el-button class="panel-close" link size="small" :title="t('common.close')" @click="layout.setRightVisible(false)">
      <X :size="14" />
    </el-button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import { useI18n } from '../app/i18n'
import { useDiagramStore } from '../app/stores/diagram'
import { useLayoutStore } from '../app/stores/layout'
import { useSelectionStore } from '../app/stores/selection'
import type { InspectorTab } from '../app/types'
import AiAssistantPanel from './inspector/AiAssistantPanel.vue'
import BatchProperties from './inspector/BatchProperties.vue'
import ColumnProperties from './inspector/ColumnProperties.vue'
import DiagramProperties from './inspector/DiagramProperties.vue'
import RelationshipProperties from './inspector/RelationshipProperties.vue'
import TableProperties from './inspector/TableProperties.vue'

const diagramStore = useDiagramStore()
const selection = useSelectionStore()
const layout = useLayoutStore()
const { t } = useI18n()

const tab = computed<InspectorTab>({
  get: () => diagramStore.inspectorTab,
  set: (value) => diagramStore.setInspectorTab(value)
})

const view = computed(() => selection.inspectorView)
const selectedTableId = computed(() => {
  const current = selection.selection
  if (current.kind === 'table' || current.kind === 'column') {
    return current.tableId
  }
  if (current.kind === 'multiple') {
    return current.tableIds[0]
  }
  return null
})
const selectedColumnId = computed(() => selection.selection.kind === 'column' ? selection.selection.columnId : null)
const selectedForeignKeyId = computed(() => selection.selection.kind === 'relationship' ? selection.selection.foreignKeyId : null)

const tableSections = computed(() => [
  { id: 'basic' as const, label: t('tab.basic') },
  { id: 'fields' as const, label: t('tab.fields') },
  { id: 'constraints' as const, label: t('tab.constraints') }
])

watch(selectedTableId, () => { diagramStore.setTableSection('basic') })
</script>

<style scoped>
.panel-with-close { position: relative; height: 100%; }
.inspector-tabs { height: 100%; display: flex; flex-direction: column; }
:deep(.el-tabs__header) { padding-right: 26px; }
.panel-close { position: absolute; top: 6px; right: 4px; z-index: 5; padding: 2px; }
:deep(.el-tabs__content) { flex: 1; min-height: 0; overflow: auto; padding: var(--space-3); }
.flat-tabs { display: flex; padding-right: 26px; border-bottom: 1px solid var(--border-color); }
.flat-tabs button { flex: 1; padding: var(--space-2) var(--space-1); border: 0; border-bottom: 2px solid transparent; background: transparent; cursor: pointer; font-size: 12px; }
.flat-tabs button.active { color: var(--primary-color); border-bottom-color: var(--primary-color); font-weight: 600; }
.flat-content { height: calc(100% - 36px); overflow: auto; padding: var(--space-3); }
</style>
