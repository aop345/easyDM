<template>
  <!-- 节点与连线均由 PDM 与当前 Diagram 派生；画布操作只写布局。 -->
  <div class="diagram-editor" :class="[`tool-${canvas.tool}`, { 'right-pan-ready': rightPanMode === 'ready', 'right-panning': rightPanMode === 'panning' }]" @click="onEditorClick" @mousedown.capture="onCaptureMouseDown">
    <CanvasToolbar />

    <VueFlow :nodes="nodes" :edges="edges" :node-types="nodeTypes" :edge-types="edgeTypes" :min-zoom="0.2" :max-zoom="2" :zoom-on-scroll="true" :zoom-on-pinch="true" :pan-on-scroll="false" :pan-on-drag="panOnDrag" :selection-key-code="null" :multi-selection-key-code="null" :delete-key-code="null" :connection-line-style="connectionLineStyle" @node-click="onNodeClick" @node-double-click="onNodeDoubleClick" @node-drag-stop="onNodeDragStop" @node-context-menu="onNodeContextMenu" @edge-click="onEdgeClick" @connect="onConnect" @pane-click="onPaneClick" @pane-context-menu="onPaneContextMenu" @move-end="onMoveEnd">
      <Background v-if="showGrid" variant="lines" :gap="20" :line-width="1" color="#d7dce5" />
    </VueFlow>
    <div v-if="selectionRect" class="selection-rect" :style="selectionRectStyle" />

    <div v-if="!activeDiagram" class="canvas-empty">当前 ER 图还没有表，可以从左侧拖入已有表，或新建数据库表。</div>
    <div v-else-if="activeDiagram.tableIds.length === 0" class="canvas-empty">当前 ER 图还没有表，可以从左侧拖入已有表，或新建数据库表。</div>
    <div v-if="loading" class="canvas-loading">正在载入画布…</div>

    <div v-if="selectedTableIds.length > 1" class="batch-toolbar">
      <div class="batch-actions">
        <el-tooltip :content="t('canvas.autoLayoutSelected')" placement="top" :show-after="300">
          <el-button size="small" :aria-label="t('canvas.autoLayoutSelected')" @click="autoLayoutSelected"><LayoutGrid :size="15" /></el-button>
        </el-tooltip>
        <el-tooltip :content="t('canvas.alignLeft')" placement="top" :show-after="300">
          <el-button size="small" :aria-label="t('canvas.alignLeft')" @click="alignSelected('left')"><AlignHorizontalJustifyStart :size="15" /></el-button>
        </el-tooltip>
        <el-tooltip :content="t('canvas.alignTop')" placement="top" :show-after="300">
          <el-button size="small" :aria-label="t('canvas.alignTop')" @click="alignSelected('top')"><AlignVerticalJustifyStart :size="15" /></el-button>
        </el-tooltip>
        <el-tooltip :content="t('canvas.distributeX')" placement="top" :show-after="300">
          <el-button size="small" :aria-label="t('canvas.distributeX')" @click="distributeSelected('x')"><AlignHorizontalDistributeCenter :size="15" /></el-button>
        </el-tooltip>
        <el-tooltip :content="t('canvas.distributeY')" placement="top" :show-after="300">
          <el-button size="small" :aria-label="t('canvas.distributeY')" @click="distributeSelected('y')"><AlignVerticalDistributeCenter :size="15" /></el-button>
        </el-tooltip>
        <el-tooltip :content="t('canvas.copyTable')" placement="top" :show-after="300">
          <el-button size="small" :aria-label="t('canvas.copyTable')" @click="copySelectedTables"><Copy :size="15" /></el-button>
        </el-tooltip>
        <el-tooltip :content="t('canvas.removeFromDiagram')" placement="top" :show-after="300">
          <el-button size="small" type="danger" :aria-label="t('canvas.removeFromDiagram')" @click="removeSelectedFromDiagram"><Unlink :size="15" /></el-button>
        </el-tooltip>
        <el-tooltip :content="t('canvas.deleteModelTable')" placement="top" :show-after="300">
          <el-button size="small" type="danger" plain :aria-label="t('canvas.deleteModelTable')" @click="deleteSelectedModelTables"><Trash2 :size="15" /></el-button>
        </el-tooltip>
      </div>
      <span class="batch-count">{{ t('canvas.selectedCount', { count: selectedTableIds.length }) }}</span>
    </div>

    <div v-if="contextMenu.visible" class="canvas-context-menu" :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }">
      <button type="button" @click="editContextTable">编辑属性</button>
      <button type="button" class="danger" @click="deleteModelTable">{{ t('common.delete') }}</button>
      <button type="button" @click="copyContextTable">复制表</button>
    </div>

    <CanvasSettings />
    <RelationshipWizard />
  </div>
</template>

<script setup lang="ts">
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { VueFlow, useVueFlow } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { ElMessage, ElMessageBox } from 'element-plus'
import { toJpeg } from 'html-to-image'
import {
  AlignHorizontalDistributeCenter,
  AlignHorizontalJustifyStart,
  AlignVerticalDistributeCenter,
  AlignVerticalJustifyStart,
  Copy,
  LayoutGrid,
  Trash2,
  Unlink
} from 'lucide-vue-next'
import { useI18n } from '../../app/i18n'
import { useTableOperations } from '../../app/services/table-operation-service'
import { createColumn, createColumnType, createId, createTable } from '../../model/factory'
import { getNativeType, getSupportedTableTypes } from '../../model/dialect'
import { getColumnConstraintFlags } from '../../model/queries'
import type { Column, Oid } from '../../model/types'
import { buildRenderEdges } from './edge-mapping'
import {
  createAlignNodesCommand,
  createAutoLayoutCommand,
  createBatchMoveNodesCommand,
  createDeleteColumnCommand,
  createDeleteForeignKeyCommand,
  createDistributeNodesCommand,
  createPasteTablesCommand,
  createSetViewportCommand,
  createUpdateTableCommand
} from '../../app/command'
import { ConfirmationService } from '../../app/services/confirmation-service'
import { useCanvasStore } from '../../app/stores/canvas'
import type { CopiedTable } from '../../app/stores/canvas'
import { useDiagramStore } from '../../app/stores/diagram'
import { useExportStore } from '../../app/stores/export'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'
import CanvasSettings from './CanvasSettings.vue'
import CanvasToolbar from './CanvasToolbar.vue'
import RelationshipEdge from './RelationshipEdge.vue'
import RelationshipWizard from './RelationshipWizard.vue'
import TableNode from './TableNode.vue'
import type { TableFieldView, TableNodeData } from './types'

interface FlowConnection {
  source: string
  target: string
  sourceHandle?: string | null
  targetHandle?: string | null
}

const nodeTypes = { table: markRaw(TableNode) } as any
const edgeTypes = { relationship: markRaw(RelationshipEdge) } as any

const { t } = useI18n()
const project = useProjectStore()
const diagramStore = useDiagramStore()
const canvas = useCanvasStore()
const selection = useSelectionStore()
const exportStore = useExportStore()
const tableOperations = useTableOperations()
const flow = useVueFlow()

const loading = ref(false)
const suppressViewportSave = ref(false)
const contextMenu = ref({ visible: false, x: 0, y: 0, tableId: '' })
const confirmation = new ConfirmationService({
  confirm: async (options) => {
    try {
      await ElMessageBox.confirm(options.message, options.title, {
        confirmButtonText: options.confirmText,
        cancelButtonText: options.cancelText,
        type: options.severity === 'danger' ? 'error' : options.severity === 'warning' ? 'warning' : 'info'
      })
      return true
    } catch {
      return false
    }
  }
})

const activeDiagram = computed(() => diagramStore.activeDiagram)
const activeDiagramId = computed(() => diagramStore.activeDiagramId)
const showGrid = computed(() => activeDiagram.value?.displaySettings.showGrid ?? true)
const selectedTableIds = computed(() => selection.selectedTableIds)

const selecting = ref(false)
const panOnDrag = computed(() => canvas.spacePressed || canvas.tool !== 'select' || selecting.value)
const connectionLineStyle = { stroke: '#3478f6', strokeWidth: 2 }

const LONG_PRESS_MS = 300
const RIGHT_PAN_MS = 300
const rightPanMode = ref<'idle' | 'ready' | 'panning'>('idle')
const selectionRect = ref<{ x: number; y: number; width: number; height: number } | null>(null)
let selectionAnchorId: Oid | null = null
let suppressNextPaneClick = false
let selectionSnapshot: Oid[] = []
let selectionStart: { x: number; y: number } | null = null
let selectionTimer: ReturnType<typeof setTimeout> | null = null
let selectionArmed = false
let rightPanTimer: ReturnType<typeof setTimeout> | null = null
let rightPanStart: { clientX: number; clientY: number; viewport: { x: number; y: number; zoom: number } } | null = null
let rightPanFrame: number | null = null
let rightPanPending: { x: number; y: number; zoom: number } | null = null
let lastMousePosition = { x: 0, y: 0 }
let suppressPaneContextMenu = false

function onCaptureMouseDown(): void {
  selectionSnapshot = [...selection.selectedTableIds]
}

const selectionRectStyle = computed(() => selectionRect.value ? {
  left: `${selectionRect.value.x}px`,
  top: `${selectionRect.value.y}px`,
  width: `${selectionRect.value.width}px`,
  height: `${selectionRect.value.height}px`
} : {})

function clearRightPanTimer(): void {
  if (rightPanTimer) {
    clearTimeout(rightPanTimer)
    rightPanTimer = null
  }
}

function cancelRightPanFrame(): void {
  if (rightPanFrame !== null) {
    cancelAnimationFrame(rightPanFrame)
    rightPanFrame = null
  }
}

function startRightPan(): void {
  clearRightPanTimer()
  rightPanMode.value = 'idle'
  rightPanTimer = setTimeout(() => {
    rightPanStart = {
      clientX: lastMousePosition.x,
      clientY: lastMousePosition.y,
      viewport: flow.getViewport()
    }
    rightPanMode.value = 'ready'
    rightPanTimer = null
  }, RIGHT_PAN_MS)
}

function onPaneMouseDown(event: MouseEvent): void {
  lastMousePosition = { x: event.clientX, y: event.clientY }
  if (canvas.tool !== 'select' || canvas.spacePressed) {
    return
  }
  if (!(event.target as HTMLElement).closest('.vue-flow__pane')) {
    return
  }
  if ((event.target as HTMLElement).closest('.vue-flow__node, .vue-flow__edge, .canvas-toolbar, .batch-toolbar')) {
    return
  }
  if (event.button === 2) {
    startRightPan()
    return
  }
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
    return
  }
  const container = document.querySelector('.diagram-editor') as HTMLElement | null
  if (!container) {
    return
  }
  const bounds = container.getBoundingClientRect()
  selectionStart = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  selectionArmed = false
  selectionTimer = setTimeout(() => {
    if (selectionStart) {
      selectionArmed = true
      selectionRect.value = { ...selectionStart, width: 0, height: 0 }
      selecting.value = true
    }
  }, LONG_PRESS_MS)
}

function onPaneMouseMove(event: MouseEvent): void {
  lastMousePosition = { x: event.clientX, y: event.clientY }
  if (rightPanMode.value !== 'idle' && rightPanStart) {
    const dx = event.clientX - rightPanStart.clientX
    const dy = event.clientY - rightPanStart.clientY
    if (rightPanMode.value === 'ready' && (dx !== 0 || dy !== 0)) {
      rightPanMode.value = 'panning'
    }
    rightPanPending = {
      ...rightPanStart.viewport,
      x: rightPanStart.viewport.x + dx,
      y: rightPanStart.viewport.y + dy
    }
    if (rightPanFrame === null) {
      rightPanFrame = requestAnimationFrame(() => {
        rightPanFrame = null
        if (rightPanPending && rightPanMode.value !== 'idle') {
          void flow.setViewport(rightPanPending, { duration: 0 })
        }
      })
    }
    return
  }
  if (!selectionStart || !selectionArmed) {
    return
  }
  const container = document.querySelector('.diagram-editor') as HTMLElement | null
  if (!container) {
    return
  }
  const bounds = container.getBoundingClientRect()
  const x = event.clientX - bounds.left
  const y = event.clientY - bounds.top
  selectionRect.value = {
    x: Math.min(selectionStart.x, x),
    y: Math.min(selectionStart.y, y),
    width: Math.abs(x - selectionStart.x),
    height: Math.abs(y - selectionStart.y)
  }
}

async function onPaneMouseUp(event: MouseEvent): Promise<void> {
  if (event.button === 2) {
    if (rightPanMode.value !== 'idle') {
      suppressPaneContextMenu = true
      if (rightPanPending) {
        cancelRightPanFrame()
        suppressViewportSave.value = true
        void flow.setViewport(rightPanPending, { duration: 0 })
        saveViewport(rightPanPending)
        await nextTick()
        suppressViewportSave.value = false
      }
      rightPanMode.value = 'idle'
      rightPanStart = null
      rightPanPending = null
    }
    clearRightPanTimer()
    return
  }
  if (selectionTimer) {
    clearTimeout(selectionTimer)
    selectionTimer = null
  }
  if (!selectionArmed || !selectionRect.value || !selectionStart) {
    selectionStart = null
    selecting.value = false
    return
  }
  const rect = selectionRect.value
  const editorBounds = (document.querySelector('.diagram-editor') as HTMLElement | null)?.getBoundingClientRect()
  if (editorBounds && rect.width > 4 && rect.height > 4) {
    const ids = Array.from(document.querySelectorAll<HTMLElement>('.vue-flow__node')).filter((element) => {
      const nodeBounds = element.getBoundingClientRect()
      return nodeBounds.right > editorBounds.left + rect.x && nodeBounds.left < editorBounds.left + rect.x + rect.width
        && nodeBounds.bottom > editorBounds.top + rect.y && nodeBounds.top < editorBounds.top + rect.y + rect.height
    }).map((element) => element.dataset.id as Oid).filter(Boolean)
    if (ids.length > 1) {
      selection.selectMultiple(ids)
      suppressNextPaneClick = true
    } else if (ids.length === 1) {
      selection.selectTable(ids[0])
      selectionAnchorId = ids[0]
      suppressNextPaneClick = true
    }
  }
  selectionRect.value = null
  selectionStart = null
  selectionArmed = false
  selecting.value = false
}

function onPaneContextMenu(event: MouseEvent): void {
  if (!suppressPaneContextMenu) {
    return
  }
  event.preventDefault()
  suppressPaneContextMenu = false
}

function columnTypeText(column: Column): string {
  const params = [column.type.length, column.type.precision, column.type.scale].filter((value) => value !== undefined)
  return params.length > 0 ? `${column.type.logicalType.toUpperCase()}(${params.join(',')})` : column.type.logicalType.toUpperCase()
}

const nodes = computed(() => {
  if (!activeDiagram.value || !project.model) {
    return []
  }
  return activeDiagram.value.tableIds.map((tableId) => {
    const table = project.model?.tables.find((item) => item.id === tableId)
    if (!table) {
      return null
    }
    const layout = activeDiagram.value?.nodeLayouts[tableId]
    if (!layout) {
      return null
    }
    const settings = { ...activeDiagram.value?.displaySettings, ...layout.displayOverrides }
    const columns = project.model?.columns.filter((column) => column.tableId === tableId).sort((left, right) => left.order - right.order) ?? []
    const foreignColumnIds = new Set(project.model?.foreignKeys.flatMap((key) => key.columnMappings.filter((mapping) => mapping.sourceColumnId && columns.some((column) => column.id === mapping.sourceColumnId)).map((mapping) => mapping.sourceColumnId)) ?? [])
    const fields: TableFieldView[] = columns.map((column) => {
      const flags = getColumnConstraintFlags(project.model!, column.id)
      return {
        id: column.id,
        name: column.name,
        typeText: columnTypeText(column),
        primary: flags.primary,
        foreign: foreignColumnIds.has(column.id),
        unique: flags.unique,
        nullable: column.nullable,
        comment: column.comment
      }
    })
    const data: TableNodeData = {
      tableId,
      tableName: table.name,
      tableDisplayName: table.displayName,
      tableComment: table.comment,
      color: table.color ?? '',
      fields,
      expanded: layout.expanded,
      visibleFieldLimit: layout.visibleFieldLimit ?? settings.fieldDisplayLimit,
      displaySettings: settings
    }
    return {
      id: tableId,
      type: 'table',
      position: layout.position,
      data,
      selected: selectedTableIds.value.includes(tableId),
      style: { width: `${layout.size.width}px` }
    }
  }).filter((node): node is NonNullable<typeof node> => node !== null)
})

const edges = computed(() => {
  if (!activeDiagram.value || !project.model) {
    return []
  }
  const selectedForeignKeyId = selection.selection.kind === 'relationship' ? selection.selection.foreignKeyId : undefined
  return buildRenderEdges(project.model, activeDiagram.value, selectedForeignKeyId)
})

function restoreViewport(): void {
  if (!activeDiagram.value) {
    return
  }
  void flow.setViewport(activeDiagram.value.viewport, { duration: 0 })
}

function saveViewport(viewport: { x: number; y: number; zoom: number }): void {
  if (!activeDiagramId.value) {
    return
  }
  project.execute(createSetViewportCommand(createId(), activeDiagramId.value, { ...viewport }))
}

function onMoveEnd({ flowTransform }: { flowTransform: { x: number; y: number; zoom: number } }): void {
  if (!suppressViewportSave.value && rightPanMode.value === 'idle') {
    saveViewport(flowTransform)
  }
}

async function captureCurrentDiagram(): Promise<string> {
  const element = document.querySelector('.diagram-editor .vue-flow') as HTMLElement | null
  if (!element) {
    throw new Error('找不到画布元素')
  }
  const viewport = flow.getViewport()
  suppressViewportSave.value = true
  try {
    await flow.fitView({ padding: 0.1, duration: 0 })
    await nextTick()
    await document.fonts?.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    await new Promise((resolve) => setTimeout(resolve, 120))
    const tableCount = activeDiagram.value?.tableIds.length ?? 0
    const targetWidth = Math.min(8000, Math.max(3200, tableCount * 320))
    const pixelRatio = Math.min(6, Math.max(3, targetWidth / Math.max(element.clientWidth, 1)))
    return await toJpeg(element, { quality: 1, backgroundColor: '#ffffff', pixelRatio })
  } finally {
    await flow.setViewport(viewport, { duration: 0 })
    suppressViewportSave.value = false
  }
}

function onNodeClick({ event, node }: { event: MouseEvent | TouchEvent; node: { id: string; selected?: boolean } }): void {
  const nodeId = node.id as Oid
  if (canvas.tool === 'paint') {
    project.execute(createUpdateTableCommand(createId(), nodeId, { color: canvas.paintColor }))
    ElMessage.success('已应用油漆桶颜色')
    return
  }
  const mouseEvent = event as MouseEvent
  if (mouseEvent.ctrlKey || mouseEvent.metaKey) {
    const wasSelected = selectionSnapshot.includes(nodeId)
    const ids = wasSelected
      ? selectionSnapshot.filter((id) => id !== nodeId)
      : [...selectionSnapshot, nodeId]
    nextTick(() => {
      if (ids.length > 1) {
        selection.selectMultiple(ids)
      } else if (ids.length === 1) {
        selection.selectTable(ids[0])
      } else {
        selection.clear()
      }
      selectionAnchorId = nodeId
    })
  } else if (mouseEvent.shiftKey && selectionAnchorId && activeDiagram.value) {
    const anchored = activeDiagram.value.tableIds
    const start = anchored.indexOf(selectionAnchorId)
    const end = anchored.indexOf(nodeId)
    if (start >= 0 && end >= 0) {
      selection.selectMultiple(anchored.slice(Math.min(start, end), Math.max(start, end) + 1))
    } else {
      selection.selectTable(nodeId)
      selectionAnchorId = nodeId
    }
  } else {
    selection.selectTable(nodeId)
    selectionAnchorId = nodeId
  }
  diagramStore.setInspectorTab('properties')
}

function onNodeDoubleClick({ node }: { node: { id: string } }): void {
  selection.selectTable(node.id as Oid)
  diagramStore.setInspectorTab('properties')
}

function onEdgeClick({ edge }: { edge: { id: string } }): void {
  selection.selectRelationship(edge.id as Oid)
  diagramStore.setInspectorTab('properties')
}

function createTableAt(event: MouseEvent): void {
  const model = project.model
  const schemaId = activeDiagram.value?.schemaId || model?.schemas[0]?.id
  if (!model || !activeDiagram.value || !schemaId) {
    ElMessage.warning(!model || !activeDiagram.value ? '请先打开项目和 ER 图，再创建表。' : '当前 ER 图缺少 Schema，请在 ER 图属性中配置后再建表。')
    return
  }
  const table = createTable({ schemaId, name: nextTableName(), comment: '', tableType: getSupportedTableTypes(model.databaseType)[0] })
  const column = createColumn({
    tableId: table.id,
    name: 'id',
    type: createColumnType('bigint', getNativeType(model.databaseType, 'bigint'), { unsigned: model.databaseType === 'mysql' }),
    nullable: false,
    order: 0
  })
  table.columnIds = [column.id]
  const point = flow.screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  const halfWidth = (activeDiagram.value?.displaySettings.defaultNodeWidth ?? 280) / 2
  const result = tableOperations.createTable(table, [column], { x: Math.round(point.x - halfWidth), y: Math.round(point.y - 40) })
  if (result.success) {
    canvas.setTool('select')
  }
}

function nextTableName(): string {
  const used = new Set(project.model?.tables.map((table) => table.name) ?? [])
  let index = (project.model?.tables.length ?? 0) + 1
  while (used.has(`table_${index}`)) {
    index += 1
  }
  return `table_${index}`
}

function onEditorClick(event: MouseEvent): void {
  if (canvas.tool !== 'createTable') {
    return
  }
  const target = event.target as HTMLElement
  if (!target.closest('.vue-flow__pane') || target.closest('.vue-flow__node') || target.closest('.canvas-toolbar')) {
    return
  }
  createTableAt(event)
}

function onPaneClick(): void {
  if (suppressNextPaneClick) {
    suppressNextPaneClick = false
    return
  }
  selection.clear()
  contextMenu.value.visible = false
}

function onNodeContextMenu({ event, node }: { event: MouseEvent | TouchEvent; node: { id: string } }): void {
  event.preventDefault()
  const mouseEvent = event as MouseEvent
  contextMenu.value = { visible: true, x: mouseEvent.clientX, y: mouseEvent.clientY, tableId: node.id }
}

function onNodeDragStop({ nodes: draggedNodes }: { nodes: Array<{ id: string; position: { x: number; y: number } }> }): void {
  if (!activeDiagramId.value || draggedNodes.length === 0) {
    return
  }
  project.execute(createBatchMoveNodesCommand(createId(), activeDiagramId.value, draggedNodes.map((node) => ({ tableId: node.id, x: node.position.x, y: node.position.y }))))
}

function syncSelectionFromFlow(): void {
  const ids = flow.getSelectedNodes.value.map((node) => node.id as Oid)
  if (ids.length > 1) {
    selection.selectMultiple(ids)
  } else if (ids.length === 1) {
    selection.selectTable(ids[0])
    selectionAnchorId = ids[0]
  } else {
    selection.clear()
    selectionAnchorId = null
  }
}

function onConnect(connection: FlowConnection): void {
  canvas.openRelationshipWizard({
    sourceTableId: connection.target as Oid,
    targetTableId: connection.source as Oid,
    sourceColumnId: connection.targetHandle as Oid | undefined,
    targetColumnId: connection.sourceHandle as Oid | undefined
  })
}

async function removeTableIds(tableIds: Oid[]): Promise<void> {
  if (tableIds.length === 0) {
    return
  }
  const result = await tableOperations.removeFromDiagram(tableIds)
  if (result.success) {
    contextMenu.value.visible = false
  }
}

async function removeSelectedFromDiagram(): Promise<void> {
  await removeTableIds(selectedTableIds.value)
}

async function deleteModelTable(): Promise<void> {
  if (!diagramStore.activeDiagramId) return
  const result = await tableOperations.deleteTables([contextMenu.value.tableId as Oid], diagramStore.activeDiagramId)
  if (result.success) {
    contextMenu.value.visible = false
  }
}

async function deleteSelectedModelTables(): Promise<void> {
  if (!diagramStore.activeDiagramId) return
  const result = await tableOperations.deleteTables(selectedTableIds.value, diagramStore.activeDiagramId)
  if (result.success) {
    contextMenu.value.visible = false
  }
}

function editContextTable(): void {
  selection.selectTable(contextMenu.value.tableId as Oid)
  diagramStore.setInspectorTab('properties')
  contextMenu.value.visible = false
}

function collectCopiedTables(tableIds: Oid[]): CopiedTable[] {
  if (!project.model || !activeDiagram.value) {
    return []
  }
  return tableIds.flatMap((tableId) => {
    const table = project.model?.tables.find((item) => item.id === tableId)
    const layout = activeDiagram.value?.nodeLayouts[tableId]
    return table && layout ? [{ tableId, name: table.name, layout }] : []
  })
}

function copySelectedTables(): void {
  const tables = collectCopiedTables(selectedTableIds.value)
  if (tables.length === 0) {
    return
  }
  canvas.copyTables(tables)
  ElMessage.success(`已复制 ${tables.length} 张表，可粘贴到当前 ER 图`)
}

function copyContextTable(): void {
  const tables = collectCopiedTables([contextMenu.value.tableId])
  if (tables.length === 0) {
    return
  }
  canvas.copyTables(tables)
  contextMenu.value.visible = false
  ElMessage.success('已复制表，可粘贴到当前 ER 图')
}

function nextCopyName(name: string, used: Set<string>): string {
  let candidate = `${name}_copy`
  let index = 2
  while (used.has(candidate)) {
    candidate = `${name}_copy${index}`
    index += 1
  }
  return candidate
}

function pasteTables(): void {
  if (!activeDiagramId.value || canvas.copiedTables.length === 0) {
    return
  }
  const existingIds = new Set(project.model?.tables.map((table) => table.id) ?? [])
  const usedNames = new Set(project.model?.tables.map((table) => table.name) ?? [])
  const entries = canvas.copiedTables.map((item) => {
    const name = nextCopyName(item.name, usedNames)
    usedNames.add(name)
    return { ...item, name }
  })
  const result = project.execute(createPasteTablesCommand(createId(), activeDiagramId.value, entries, { x: 40, y: 40 }))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '粘贴表失败。')
    return
  }
  const createdIds = result.snapshot.model.tables.filter((table) => !existingIds.has(table.id)).map((table) => table.id)
  if (createdIds.length === 1) {
    selection.selectTable(createdIds[0])
  } else if (createdIds.length > 1) {
    selection.selectMultiple(createdIds)
  }
  ElMessage.success(`已粘贴 ${createdIds.length} 张表`)
}

function alignSelected(alignment: 'left' | 'top'): void {
  if (!activeDiagramId.value || selectedTableIds.value.length < 2) {
    return
  }
  project.execute(createAlignNodesCommand(createId(), activeDiagramId.value, selectedTableIds.value, alignment))
}

function distributeSelected(axis: 'x' | 'y'): void {
  if (!activeDiagramId.value || selectedTableIds.value.length < 3) {
    ElMessage.info('均匀分布至少需要 3 个节点。')
    return
  }
  project.execute(createDistributeNodesCommand(createId(), activeDiagramId.value, selectedTableIds.value, axis))
}

async function runAutoLayout(tableIds?: Oid[]): Promise<void> {
  if (!activeDiagramId.value || !activeDiagram.value) {
    return
  }
  if (activeDiagram.value.tableIds.length === 0) {
    ElMessage.info(t('canvas.autoLayoutEmpty'))
    return
  }
  const confirmed = await confirmation.confirm({
    title: t('canvas.autoLayoutTitle'),
    message: tableIds?.length
      ? t('canvas.autoLayoutSelectedMessage', { count: tableIds.length })
      : t('canvas.autoLayoutAllMessage'),
    severity: 'warning',
    confirmText: t('canvas.autoLayoutConfirm'),
    cancelText: t('common.cancel')
  })
  if (!confirmed) {
    return
  }
  project.execute(createAutoLayoutCommand(createId(), activeDiagramId.value, tableIds))
  await nextTick()
  await flow.fitView({ padding: 0.2, duration: 200 })
  saveViewport(flow.getViewport())
}

function autoLayoutSelected(): void {
  void runAutoLayout([...selectedTableIds.value])
}

async function handleDelete(): Promise<void> {
  if (selection.selection.kind === 'relationship') {
    const foreignKeyId = selection.selection.foreignKeyId
    const confirmed = await confirmation.confirm({
      title: '删除关系',
      message: '将从 PDM 中删除该外键，所有相关 ER 图连线会自动消失。此操作可撤销。',
      severity: 'warning',
      confirmText: '删除关系',
      cancelText: '取消'
    })
    if (!confirmed) {
      return
    }
    project.execute(createDeleteForeignKeyCommand(createId(), foreignKeyId))
    selection.clear()
    return
  }
  if (selection.selection.kind === 'column') {
    const confirmed = await confirmation.confirm({
      title: '删除字段',
      message: '将删除该字段并清理相关约束、索引与外键映射。此操作可撤销。',
      severity: 'danger',
      confirmText: '删除字段',
      cancelText: '取消'
    })
    if (!confirmed) {
      return
    }
    project.execute(createDeleteColumnCommand(createId(), selection.selection.tableId, selection.selection.columnId))
    selection.clear()
    return
  }
  if (selectedTableIds.value.length > 0) {
    await removeTableIds(selectedTableIds.value)
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.code !== 'Space') {
    return
  }
  const target = event.target as HTMLElement | null
  if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) {
    return
  }
  event.preventDefault()
  canvas.setSpacePressed(true)
}

function onKeyUp(event: KeyboardEvent): void {
  if (event.code === 'Space') {
    canvas.setSpacePressed(false)
  }
}

flow.onInit(() => restoreViewport())

watch(() => diagramStore.activeDiagramId, async () => {
  loading.value = true
  await nextTick()
  restoreViewport()
  loading.value = false
})

watch(() => canvas.zoomRequest, async () => {
  if (canvas.zoomRequest === 0) {
    return
  }
  if (canvas.zoomDelta >= 0) {
    await flow.zoomIn({ duration: 200 })
  } else {
    await flow.zoomOut({ duration: 200 })
  }
  saveViewport(flow.getViewport())
})

watch(() => canvas.fitRequestToken, async () => {
  if (canvas.fitRequestToken === 0) {
    return
  }
  await flow.fitView({ padding: 0.2, duration: 200 })
  saveViewport(flow.getViewport())
})

watch(() => canvas.autoLayoutRequestToken, () => {
  if (canvas.autoLayoutRequestToken === 0) {
    return
  }
  void runAutoLayout()
})

watch(() => canvas.deleteRequestToken, () => {
  if (canvas.deleteRequestToken === 0) {
    return
  }
  void handleDelete()
})

watch(() => canvas.selectAllRequestToken, () => {
  if (canvas.selectAllRequestToken === 0 || !activeDiagram.value) {
    return
  }
  selection.selectMultiple([...activeDiagram.value.tableIds])
  selectionAnchorId = activeDiagram.value.tableIds[0] ?? null
})

watch(activeDiagramId, () => {
  selectionAnchorId = null
})

watch(() => canvas.copyRequestToken, () => {
  if (canvas.copyRequestToken === 0) {
    return
  }
  copySelectedTables()
})

watch(() => canvas.pasteRequestToken, () => {
  if (canvas.pasteRequestToken === 0) {
    return
  }
  pasteTables()
})

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('mousedown', onPaneMouseDown, true)
  window.addEventListener('mousemove', onPaneMouseMove)
  window.addEventListener('mouseup', onPaneMouseUp)
  exportStore.registerCapture(captureCurrentDiagram)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('mousedown', onPaneMouseDown, true)
  window.removeEventListener('mousemove', onPaneMouseMove)
  window.removeEventListener('mouseup', onPaneMouseUp)
  clearRightPanTimer()
  cancelRightPanFrame()
  exportStore.registerCapture(null)
  canvas.setSpacePressed(false)
})
</script>

<style scoped>
.diagram-editor { position: relative; height: 100%; min-height: 0; background: var(--canvas-bg); }
.canvas-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--text-secondary); pointer-events: none; }
.canvas-loading { position: absolute; top: var(--space-2); right: var(--space-2); z-index: 6; padding: var(--space-1) var(--space-2); border-radius: var(--radius-sm); background: var(--panel-bg); box-shadow: var(--shadow-sm); color: var(--text-secondary); font-size: 12px; }
.selection-rect { position: absolute; z-index: 8; border: 1px solid var(--primary-color); background: rgba(52, 120, 246, 0.12); pointer-events: none; }
.right-pan-ready :deep(.vue-flow__pane), .right-pan-ready :deep(.vue-flow__node) { cursor: grab; }
.right-panning :deep(.vue-flow__pane), .right-panning :deep(.vue-flow__node) { cursor: grabbing; }
.batch-toolbar { position: absolute; bottom: var(--space-3); left: 50%; transform: translateX(-50%); z-index: 6; display: flex; flex-direction: column; align-items: stretch; gap: var(--space-1); padding: var(--space-1); border: 1px solid var(--border-color); border-radius: var(--radius-md); background: var(--panel-bg); box-shadow: var(--shadow-md); }
.batch-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-1); }
.batch-actions .el-button { width: 30px; padding: 6px; }
.batch-count { color: var(--text-secondary); font-size: 12px; text-align: center; padding: 0 var(--space-2); }
.canvas-context-menu { position: fixed; z-index: 20; display: flex; flex-direction: column; min-width: 160px; padding: var(--space-1); border: 1px solid var(--border-color); border-radius: var(--radius-md); background: var(--panel-bg); box-shadow: var(--shadow-md); }
.canvas-context-menu button { border: 0; background: transparent; text-align: left; padding: var(--space-1) var(--space-2); border-radius: var(--radius-sm); cursor: pointer; }
.canvas-context-menu button:hover { background: var(--app-bg); }
.canvas-context-menu button.danger { color: var(--error-color); }
:deep(.vue-flow__node) { cursor: grab; }
:deep(.vue-flow__edge) { cursor: pointer; }
.tool-createTable :deep(.vue-flow__pane) { cursor: crosshair; }
.tool-paint :deep(.vue-flow__node) { cursor: cell; }
</style>
