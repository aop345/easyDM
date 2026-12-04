<template>
  <div class="table-objects" :class="{ compact }">
    <div v-if="!compact" class="table-toolbar">
      <el-input v-model="explorer.tableSearch" size="small" placeholder="搜索表名" clearable class="table-search">
        <template #prefix><Search :size="13" /></template>
      </el-input>
      <el-tooltip :content="explorer.tableSortDirection === 'asc' ? '名称升序' : '名称降序'" placement="top">
        <el-button size="small" @click="toggleSort">
          <ArrowUpDown :size="14" />
        </el-button>
      </el-tooltip>
    </div>

    <div v-if="groups.length === 0" class="tree-hint">{{ explorer.tableSearch ? '未找到匹配的表。' : '尚无表对象。' }}</div>
    <div v-for="group in groups" :key="group.schemaId" class="schema-group">
      <div v-if="!diagramId" class="schema-title">{{ t('explorer.schemaGroup', { name: group.schemaName, count: group.tables.length }) }}</div>
      <el-dropdown v-for="table in group.tables" :key="table.id" trigger="contextmenu" :trigger-keys="[]" popper-class="app-dropdown-popper" @command="(command: string) => onCommand(command, table.id)">
        <div class="table-item" :class="{ selected: selection.selectedTableIds.includes(table.id), dragging: explorer.draggingTableId === table.id }" draggable="true" @click="selectTable(table.id)" @dragstart="onDragStart($event, table.id)" @dragend="onDragEnd">
          <GripVertical :size="12" class="drag-handle" />
          <div class="table-text">
            <div class="table-name">{{ table.displayName ? t('table.displayLabel', { name: table.name, displayName: table.displayName }) : table.name }}</div>
            <div v-if="table.comment" class="table-comment">{{ table.comment }}</div>
          </div>
        </div>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="edit">编辑</el-dropdown-item>
            <el-dropdown-item command="copy">复制</el-dropdown-item>
            <el-dropdown-item command="delete" divided>删除</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowUpDown, GripVertical, Search } from 'lucide-vue-next'
import { createCopyTableCommand } from '../../app/command'
import { useI18n } from '../../app/i18n'
import { useTableOperations } from '../../app/services/table-operation-service'
import { createId } from '../../model/factory'
import type { Oid, Table } from '../../model/types'
import { useDiagramStore } from '../../app/stores/diagram'
import { useExplorerStore } from '../../app/stores/explorer'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'

const props = defineProps<{ compact?: boolean; diagramId?: Oid }>()

const { t } = useI18n()
const project = useProjectStore()
const diagramStore = useDiagramStore()
const explorer = useExplorerStore()
const selection = useSelectionStore()
const tableOperations = useTableOperations()

interface TableGroup {
  schemaId: string
  schemaName: string
  tables: Table[]
}

const groups = computed<TableGroup[]>(() => {
  const keyword = explorer.tableSearch.trim().toLowerCase()
  const diagram = props.diagramId ? project.diagrams.find((item) => item.id === props.diagramId) : undefined
  const source: Table[] = diagram
    ? diagram.tableIds.map((id) => project.model?.tables.find((table) => table.id === id)).filter((table): table is Table => Boolean(table))
    : project.model?.tables ?? []
  const tables = source
    .filter((table) => table.name.toLowerCase().includes(keyword))
    .sort((left, right) => explorer.tableSortDirection === 'asc' ? left.name.localeCompare(right.name) : right.name.localeCompare(left.name))
  const diagramSchemaId = diagram?.schemaId || 'default'
  const diagramSchemaName = project.model?.schemas.find((schema) => schema.id === diagram?.schemaId)?.name || t('explorer.defaultSchema')
  const grouped = new Map<string, TableGroup>()
  tables.forEach((table) => {
    const schema = project.model?.schemas.find((item) => item.id === table.schemaId)
    const schemaId = diagram ? diagramSchemaId : schema?.id || 'default'
    const schemaName = diagram ? diagramSchemaName : schema?.name || t('explorer.defaultGroup')
    if (!grouped.has(schemaId)) {
      grouped.set(schemaId, { schemaId, schemaName, tables: [] })
    }
    grouped.get(schemaId)?.tables.push(table)
  })
  return [...grouped.values()]
})

function toggleSort(): void {
  explorer.tableSortDirection = explorer.tableSortDirection === 'asc' ? 'desc' : 'asc'
}

function selectTable(tableId: Oid): void {
  selection.selectTable(tableId)
  diagramStore.setInspectorTab('properties')
}

function onDragStart(event: DragEvent, tableId: Oid): void {
  explorer.setDraggingTable(tableId)
  event.dataTransfer?.setData('text/easydm-table-id', tableId)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
  }
}

function onDragEnd(): void {
  explorer.setDraggingTable(null)
}

async function copyTable(tableId: Oid): Promise<void> {
  const table = project.model?.tables.find((item) => item.id === tableId)
  if (!table) {
    return
  }
  try {
    const { value } = await ElMessageBox.prompt('请输入新表名称', '复制表', {
      confirmButtonText: '复制',
      cancelButtonText: '取消',
      inputValue: `${table.name}_copy`
    })
    const result = project.execute(createCopyTableCommand(createId(), tableId, value.trim()))
    if (!result?.success) {
      ElMessage.warning(result?.issues[0]?.message ?? '复制表失败。')
    }
  } catch {
    return
  }
}

async function deleteTable(tableId: Oid): Promise<void> {
  await tableOperations.deleteTables([tableId])
}

async function onCommand(command: string, tableId: Oid): Promise<void> {
  if (command === 'edit') {
    selectTable(tableId)
    ElMessage.info('已在右侧属性面板选中该表。')
  } else if (command === 'copy') {
    await copyTable(tableId)
  } else if (command === 'delete') {
    await deleteTable(tableId)
  }
}
</script>

<style scoped>
.table-objects { display: flex; flex-direction: column; gap: var(--space-2); }
.table-toolbar { display: flex; gap: var(--space-1); }
.table-search { flex: 1; }
.schema-group { display: flex; flex-direction: column; gap: 2px; }
.schema-title { color: var(--text-secondary); font-size: 11px; padding: 2px var(--space-1); }
.table-item { display: flex; align-items: flex-start; gap: var(--space-1); padding: 4px var(--space-2); border-radius: var(--radius-sm); cursor: pointer; }
.table-item:hover { background: var(--app-bg); }
.table-item.selected { background: rgba(52, 120, 246, 0.08); }
.table-item.dragging { opacity: 0.5; }
.drag-handle { color: var(--text-secondary); margin-top: 2px; }
.table-text { min-width: 0; }
.table-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.table-comment { color: var(--text-secondary); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tree-hint { color: var(--text-secondary); font-size: 12px; padding: 4px var(--space-2); }
.compact .table-item { padding-left: var(--space-1); }
</style>
