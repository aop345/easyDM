<template>
  <div class="table-node" :class="{ selected: isSelected, 'relation-mode': canvas.tool === 'relation' }" :style="{ width: `${currentWidth}px` }" @dblclick="focusTable">
    <div class="node-header" :style="headerStyle" @click="selectTable($event)">
      <div class="table-name" :title="data.tableComment || data.tableName">
        {{ data.tableDisplayName ? t('table.displayLabel', { name: data.tableName, displayName: data.tableDisplayName }) : data.tableName }}
      </div>
      <div v-if="data.tableComment && data.displaySettings.showComments" class="table-comment">{{ data.tableComment }}</div>
    </div>

    <div class="field-list">
      <div v-for="field in visibleFields" :key="field.id" class="field-row" @click.stop="selectField(field.id)" @dblclick.stop="focusField(field.id)">
        <Handle :id="field.id" type="target" :position="Position.Left" class="field-handle target-handle" />
        <span class="field-markers">
          <el-tooltip v-if="field.primary" content="主键" placement="top"><KeyRound :size="12" class="pk-icon" /></el-tooltip>
          <el-tooltip v-if="field.foreign" content="外键" placement="top"><Link2 :size="12" class="fk-icon" /></el-tooltip>
          <span v-if="!field.nullable" class="not-null" title="非空">*</span>
        </span>
        <el-tooltip v-if="field.comment" :content="field.comment" placement="top">
          <span class="field-name">{{ field.name }}</span>
        </el-tooltip>
        <span v-else class="field-name">{{ field.name }}</span>
        <span v-if="data.displaySettings.showFieldTypes" class="field-type mono">{{ field.typeText }}</span>
        <Handle :id="field.id" type="source" :position="Position.Right" class="field-handle source-handle" />
      </div>
      <button v-if="hiddenFieldCount > 0" type="button" class="expand-button" @click.stop="toggleExpanded">
        {{ data.expanded ? '收起字段' : `还有 ${hiddenFieldCount} 个字段` }}
      </button>
    </div>

    <div class="resize-handle" title="拖动调整节点宽度" @pointerdown.stop="startResize"></div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { KeyRound, Link2 } from 'lucide-vue-next'
import { createResizeNodeCommand, createToggleNodeExpansionCommand } from '../../app/command'
import { useI18n } from '../../app/i18n'
import { createId } from '../../model/factory'
import { MAX_NODE_WIDTH, MIN_NODE_WIDTH } from '../../model/constants'
import type { Oid } from '../../model/types'
import { useCanvasStore } from '../../app/stores/canvas'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'
import type { TableFieldView, TableNodeData } from './types'

const props = defineProps<{ id: string; data: TableNodeData; selected: boolean }>()

const { t } = useI18n()
const isSelected = computed(() => selection.selectedTableIds.includes(props.id as Oid))

const project = useProjectStore()
const diagramStore = useDiagramStore()
const canvas = useCanvasStore()
const selection = useSelectionStore()

const resizing = ref(false)
let startX = 0
let startWidth = 0

const currentWidth = ref(props.data.displaySettings.defaultNodeWidth)

const visibleFields = computed<TableFieldView[]>(() => props.data.expanded
  ? props.data.fields
  : props.data.fields.slice(0, props.data.visibleFieldLimit))
const hiddenFieldCount = computed(() => Math.max(0, props.data.fields.length - visibleFields.value.length))
const headerStyle = computed(() => props.data.color ? { background: props.data.color } : {})

function selectTable(event?: MouseEvent): void {
  const tableId = props.data.tableId
  if (event?.ctrlKey || event?.metaKey) {
    const ids = selection.selectedTableIds.includes(tableId)
      ? selection.selectedTableIds.filter((id) => id !== tableId)
      : [...selection.selectedTableIds, tableId]
    if (ids.length > 1) {
      selection.selectMultiple(ids)
    } else if (ids.length === 1) {
      selection.selectTable(ids[0])
    } else {
      selection.clear()
    }
  } else {
    selection.selectTable(tableId)
  }
  diagramStore.setInspectorTab('properties')
}

function selectField(fieldId: Oid): void {
  selection.selectColumn(props.data.tableId, fieldId)
  diagramStore.setInspectorTab('properties')
}

function focusTable(): void {
  selectTable()
}

function focusField(fieldId: Oid): void {
  selectField(fieldId)
}

function toggleExpanded(): void {
  if (!diagramStore.activeDiagramId) {
    return
  }
  project.execute(createToggleNodeExpansionCommand(createId(), diagramStore.activeDiagramId, props.data.tableId, !props.data.expanded))
}

function onResizeMove(event: PointerEvent): void {
  if (!resizing.value) {
    return
  }
  const width = startWidth + event.clientX - startX
  currentWidth.value = Math.min(MAX_NODE_WIDTH, Math.max(MIN_NODE_WIDTH, width))
}

function onResizeUp(): void {
  if (!resizing.value) {
    return
  }
  resizing.value = false
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', onResizeUp)
  document.body.style.userSelect = ''
  if (!diagramStore.activeDiagramId) {
    return
  }
  project.execute(createResizeNodeCommand(createId(), diagramStore.activeDiagramId, props.data.tableId, currentWidth.value))
}

function startResize(event: PointerEvent): void {
  const diagram = diagramStore.activeDiagram
  startWidth = diagram?.nodeLayouts[props.data.tableId]?.size.width ?? currentWidth.value
  currentWidth.value = startWidth
  startX = event.clientX
  resizing.value = true
  window.addEventListener('pointermove', onResizeMove)
  window.addEventListener('pointerup', onResizeUp)
  document.body.style.userSelect = 'none'
}
</script>

<style scoped>
.table-node { position: relative; background: var(--panel-bg); border: 1px solid var(--border-color); border-radius: var(--radius-md); box-shadow: var(--shadow-sm); overflow: visible; }
.table-node.selected { border-color: var(--primary-color); box-shadow: 0 0 0 2px rgba(52, 120, 246, 0.18), var(--shadow-md); }
.table-node.relation-mode { cursor: crosshair; }
.node-header { padding: var(--space-2) var(--space-3); background: rgba(52, 120, 246, 0.06); border-bottom: 1px solid var(--border-color); border-radius: var(--radius-md) var(--radius-md) 0 0; cursor: pointer; }
.table-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.table-comment { color: var(--text-secondary); font-size: 11px; }
.field-list { display: flex; flex-direction: column; }
.field-row { position: relative; display: flex; align-items: center; gap: var(--space-1); min-height: 24px; padding: 2px var(--space-3); border-bottom: 1px solid rgba(226, 229, 234, 0.7); cursor: pointer; }
.field-row:hover { background: var(--app-bg); }
.field-markers { display: flex; align-items: center; gap: 2px; min-width: 30px; }
.pk-icon { color: var(--warning-color); }
.fk-icon { color: var(--primary-color); }
.not-null { color: var(--text-secondary); font-size: 11px; }
.field-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.field-type { color: var(--text-secondary); font-size: 11px; white-space: nowrap; }
.expand-button { width: 100%; border: 0; background: transparent; color: var(--primary-color); padding: var(--space-1); cursor: pointer; font-size: 11px; }
.field-handle { width: 6px; height: 6px; border: 0; background: var(--primary-color); opacity: 0; }
.field-row:hover .field-handle, .relation-mode .field-handle { opacity: 1; }
.target-handle { left: -3px; }
.source-handle { right: -3px; }
.resize-handle { position: absolute; top: 0; right: -3px; width: 6px; height: 100%; cursor: col-resize; }
</style>
