<template>
  <div class="center-workspace">
    <DiagramTabs />
    <div class="canvas-host" :class="{ 'drop-target': isDropTarget }" @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop">
      <DiagramEditor v-if="diagramStore.activeDiagram" />
      <UiEmptyState v-else :description="t('empty.noDiagram')" />
      <div v-if="isDropTarget" class="drop-hint">释放以将表加入当前 ER 图</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from '../app/i18n'
import { useTableOperations } from '../app/services/table-operation-service'
import { useDiagramStore } from '../app/stores/diagram'
import { useExplorerStore } from '../app/stores/explorer'
import DiagramEditor from './canvas/DiagramEditor.vue'
import DiagramTabs from './canvas/DiagramTabs.vue'
import UiEmptyState from './common/UiEmptyState.vue'

const diagramStore = useDiagramStore()
const explorer = useExplorerStore()
const tableOperations = useTableOperations()
const { t } = useI18n()

const isDropTarget = ref(false)

function onDragOver(event: DragEvent): void {
  if (!explorer.draggingTableId) {
    return
  }
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
  isDropTarget.value = true
}

function onDragLeave(): void {
  isDropTarget.value = false
}

function onDrop(event: DragEvent): void {
  event.preventDefault()
  isDropTarget.value = false
  const tableId = explorer.draggingTableId ?? event.dataTransfer?.getData('text/easydm-table-id') ?? ''
  explorer.setDraggingTable(null)
  if (!tableId) {
    return
  }
  void tableOperations.addExistingTable(tableId)
}
</script>

<style scoped>
.center-workspace { height: 100%; display: flex; flex-direction: column; min-width: 0; }
.canvas-host { position: relative; flex: 1; min-height: 0; overflow: hidden; background: var(--canvas-bg); }
.canvas-host.drop-target { box-shadow: inset 0 0 0 2px var(--primary-color); }
.drop-hint { position: absolute; bottom: var(--space-4); left: 50%; transform: translateX(-50%); z-index: 10; padding: var(--space-1) var(--space-3); border-radius: var(--radius-sm); background: var(--primary-color); color: #fff; pointer-events: none; }
</style>
