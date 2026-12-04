<template>
  <div class="diagram-list">
    <el-dropdown v-if="sortedDiagrams.length === 0" trigger="contextmenu" :trigger-keys="[]" popper-class="app-dropdown-popper" @command="onEmptyCommand">
      <div class="tree-hint empty-diagram-hint">
        <span>尚无 ER 图，可通过右键或新建按钮创建。</span>
        <el-button link size="small" :title="t('explorer.newDiagram')" @click.stop="createDiagram">
          <Plus :size="12" />
        </el-button>
      </div>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item command="new">{{ t('explorer.newDiagram') }}</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
    <div v-for="diagram in sortedDiagrams" :key="diagram.id" class="diagram-node">
      <el-dropdown trigger="contextmenu" :trigger-keys="[]" popper-class="app-dropdown-popper" @command="(command: string) => onCommand(command, diagram.id)">
        <div class="diagram-item" :class="{ active: diagramStore.activeDiagramId === diagram.id, 'drop-target': dropTargetId === diagram.id }" draggable="true" @dragstart="onDragStart($event, diagram.id)" @dragend="onDragEnd" @dragover="onDragOver($event, diagram.id)" @drop="onDrop($event, diagram.id)" @click="selectDiagram(diagram.id)" @dblclick="openDiagram(diagram.id)">
          <component :is="isExpanded(diagram.id) ? ChevronDown : ChevronRight" :size="12" class="tree-chevron" @click.stop="toggleNode(diagram.id)" />
          <el-input v-if="renamingId === diagram.id" v-model="renameValue" size="small" class="rename-input" @click.stop @keyup.enter="commitRename" @blur="commitRename" />
          <template v-else>
            <span class="diagram-name">{{ diagram.name }}</span>
            <span class="diagram-meta">{{ diagram.tableIds.length }} 表</span>
            <span v-if="diagramStore.openDiagramIds.includes(diagram.id)" class="badge open">打开中</span>
            <span v-if="project.isDirty" class="badge dirty">未保存</span>
            <el-button link size="small" title="重命名" @click.stop="startRename(diagram)">
              <Pencil :size="12" />
            </el-button>
            <el-button link size="small" title="新建 ER 图" @click.stop="createDiagram">
              <Plus :size="12" />
            </el-button>
          </template>
        </div>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="open">打开</el-dropdown-item>
            <el-dropdown-item command="new">新建 ER 图</el-dropdown-item>
            <el-dropdown-item command="rename">重命名</el-dropdown-item>
            <el-dropdown-item command="copy">复制 ER 图</el-dropdown-item>
            <el-dropdown-item command="delete" divided>删除 ER 图</el-dropdown-item>
            <el-dropdown-item command="addTable" divided>添加已有表</el-dropdown-item>
            <el-dropdown-item command="openInNew">在新图中打开</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <div v-show="isExpanded(diagram.id)" class="tree-children diagram-children">
        <div class="tree-row" @click="toggleNode(`${diagram.id}:tables`)">
          <component :is="isExpanded(`${diagram.id}:tables`) ? ChevronDown : ChevronRight" :size="12" />
          <Table2 :size="12" />
          <span class="tree-label">Tables</span>
          <span class="tree-count">{{ diagram.tableIds.length }}</span>
        </div>
        <div v-show="isExpanded(`${diagram.id}:tables`)" class="tree-children">
          <TableObjectList compact :diagram-id="diagram.id" />
        </div>
        <div class="tree-row" @click="toggleNode(`${diagram.id}:relationships`)">
          <component :is="isExpanded(`${diagram.id}:relationships`) ? ChevronDown : ChevronRight" :size="12" />
          <GitBranch :size="12" />
          <span class="tree-label">Relationships</span>
          <span class="tree-count">{{ diagramRelationships(diagram.id).length }}</span>
        </div>
        <div v-show="isExpanded(`${diagram.id}:relationships`)" class="tree-children">
          <div v-for="fk in diagramRelationships(diagram.id)" :key="fk.id" class="tree-row leaf-row" @click="selectRelationship(fk.id)">
            <GitBranch :size="12" />
            <span class="tree-label">{{ fk.name }}</span>
          </div>
          <div v-if="diagramRelationships(diagram.id).length === 0" class="tree-hint">尚无关系对象</div>
        </div>
        <div class="tree-row" @click="toggleNode(`${diagram.id}:indexs`)">
          <component :is="isExpanded(`${diagram.id}:indexs`) ? ChevronDown : ChevronRight" :size="12" />
          <List :size="12" />
          <span class="tree-label">indexs</span>
          <span class="tree-count">{{ diagramIndexes(diagram.id).length }}</span>
        </div>
        <div v-show="isExpanded(`${diagram.id}:indexs`)" class="tree-children">
          <div v-for="index in diagramIndexes(diagram.id)" :key="index.id" class="tree-row leaf-row" @click="selectTable(index.tableId)">
            <List :size="12" />
            <span class="tree-label">{{ index.name }}</span>
          </div>
          <div v-if="diagramIndexes(diagram.id).length === 0" class="tree-hint">尚无索引对象</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from '../../app/i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ChevronDown, ChevronRight, GitBranch, List, Pencil, Plus, Table2 } from 'lucide-vue-next'
import { createCopyDiagramCommand, createDeleteDiagramCommand, createNewDiagramCommand, createReorderDiagramsCommand, createRenameDiagramCommand } from '../../app/command'
import { ConfirmationService } from '../../app/services/confirmation-service'
import { createId } from '../../model/factory'
import type { Diagram, ForeignKey, Index, Oid } from '../../model/types'
import { useDiagramStore } from '../../app/stores/diagram'
import { useExplorerStore } from '../../app/stores/explorer'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'
import TableObjectList from './TableObjectList.vue'

const { t } = useI18n()
const project = useProjectStore()
const diagramStore = useDiagramStore()
const explorer = useExplorerStore()
const selection = useSelectionStore()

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

const sortedDiagrams = computed(() => [...project.diagrams].sort((left, right) => left.order - right.order))
const renamingId = ref<string | null>(null)
const renameValue = ref('')
const draggingId = ref<string | null>(null)
const dropTargetId = ref<string | null>(null)

function isExpanded(nodeId: string): boolean {
  return explorer.expandedNodeIds.includes(nodeId)
}

function toggleNode(nodeId: string): void {
  explorer.toggleNode(nodeId, !isExpanded(nodeId))
}

function selectDiagram(diagramId: string): void {
  toggleNode(diagramId)
  openDiagram(diagramId)
  selection.clear()
}

function diagramRelationships(diagramId: Oid): ForeignKey[] {
  const diagram = project.diagrams.find((item) => item.id === diagramId)
  const tableIds = new Set(diagram?.tableIds ?? [])
  return project.model?.foreignKeys.filter((fk) => tableIds.has(fk.sourceTableId) && tableIds.has(fk.targetTableId)) ?? []
}

function diagramIndexes(diagramId: Oid): Index[] {
  const diagram = project.diagrams.find((item) => item.id === diagramId)
  const tableIds = new Set(diagram?.tableIds ?? [])
  return project.model?.indexes.filter((index) => tableIds.has(index.tableId)) ?? []
}

function selectRelationship(foreignKeyId: Oid): void {
  selection.selectRelationship(foreignKeyId)
  diagramStore.setInspectorTab('properties')
}

function selectTable(tableId: Oid): void {
  selection.selectTable(tableId)
  diagramStore.setInspectorTab('properties')
}

function openDiagram(diagramId: string): void {
  if (!project.diagrams.some((diagram) => diagram.id === diagramId)) {
    ElMessage.warning('ER 图不存在或已删除。')
    return
  }
  diagramStore.openDiagram(diagramId)
}

async function createDiagram(): Promise<void> {
  try {
    const { value } = await ElMessageBox.prompt('请输入 ER 图名称', '新建 ER 图', {
      confirmButtonText: '创建',
      cancelButtonText: '取消',
      inputValue: `ER 图 ${project.diagrams.length + 1}`
    })
    const result = project.execute(createNewDiagramCommand(createId(), value.trim()))
    if (!result?.success) {
      ElMessage.warning(result?.issues[0]?.message ?? '新建 ER 图失败。')
      return
    }
    const created = result.snapshot.diagrams[result.snapshot.diagrams.length - 1]
    if (created) {
      diagramStore.openDiagram(created.id)
    }
  } catch {
    return
  }
}

function startRename(diagram: Diagram): void {
  renamingId.value = diagram.id
  renameValue.value = diagram.name
}

function commitRename(): void {
  if (!renamingId.value) {
    return
  }
  const result = project.execute(createRenameDiagramCommand(createId(), renamingId.value, renameValue.value.trim()))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '重命名 ER 图失败。')
  }
  renamingId.value = null
}

async function copyDiagram(diagramId: string, name?: string, openCopy = false): Promise<void> {
  const source = project.diagrams.find((diagram) => diagram.id === diagramId)
  if (!source) {
    return
  }
  const result = project.execute(createCopyDiagramCommand(createId(), diagramId, name ?? `${source.name} 副本`))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '复制 ER 图失败。')
    return
  }
  ElMessage.info('已复制布局与表引用，未创建新的 PDM 表对象。')
  if (openCopy) {
    const copied = result.snapshot.diagrams[result.snapshot.diagrams.length - 1]
    if (copied) {
      diagramStore.openDiagram(copied.id)
    }
  }
}

async function deleteDiagram(diagramId: string): Promise<void> {
  const diagram = project.diagrams.find((item) => item.id === diagramId)
  if (!diagram) {
    return
  }
  const confirmed = await confirmation.confirmDeleteDiagram(diagram.name)
  if (!confirmed) {
    return
  }
  const result = project.execute(createDeleteDiagramCommand(createId(), diagramId))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '删除 ER 图失败。')
    return
  }
  diagramStore.closeDiagram(diagramId)
  ElMessage.success('ER 图已删除，仅该图独占的表已从 PDM 清理。')
}

function onEmptyCommand(command: string): void {
  if (command === 'new') {
    void createDiagram()
  }
}

async function onCommand(command: string, diagramId: string): Promise<void> {
  const diagram = project.diagrams.find((item) => item.id === diagramId)
  if (!diagram) {
    return
  }
  if (command === 'open') {
    openDiagram(diagramId)
  } else if (command === 'new') {
    await createDiagram()
  } else if (command === 'rename') {
    startRename(diagram)
  } else if (command === 'copy') {
    await copyDiagram(diagramId)
  } else if (command === 'delete') {
    await deleteDiagram(diagramId)
  } else if (command === 'addTable') {
    explorer.setActiveTab('objects')
    ElMessage.info('请从数据库对象列表拖拽表到当前 ER 图。')
  } else if (command === 'openInNew') {
    await copyDiagram(diagramId, `${diagram.name} - 新图`, true)
  }
}

function onDragStart(event: DragEvent, diagramId: string): void {
  draggingId.value = diagramId
  event.dataTransfer?.setData('text/easydm-diagram-id', diagramId)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
  }
}

function onDragEnd(): void {
  draggingId.value = null
  dropTargetId.value = null
}

function onDragOver(event: DragEvent, diagramId: string): void {
  if (!draggingId.value || draggingId.value === diagramId) {
    return
  }
  event.preventDefault()
  dropTargetId.value = diagramId
}

function onDrop(event: DragEvent, targetId: string): void {
  event.preventDefault()
  const sourceId = draggingId.value ?? event.dataTransfer?.getData('text/easydm-diagram-id') ?? ''
  if (!sourceId || sourceId === targetId) {
    onDragEnd()
    return
  }
  const ids = sortedDiagrams.value.map((diagram) => diagram.id)
  const from = ids.indexOf(sourceId)
  const to = ids.indexOf(targetId)
  if (from < 0 || to < 0) {
    onDragEnd()
    return
  }
  ids.splice(to, 0, ...ids.splice(from, 1))
  project.execute(createReorderDiagramsCommand(createId(), ids))
  onDragEnd()
}
</script>

<style scoped>
.diagram-list { display: flex; flex-direction: column; gap: 2px; }
.diagram-item { display: flex; align-items: center; gap: var(--space-1); padding: 4px var(--space-2); border-radius: var(--radius-sm); cursor: pointer; }
.diagram-item:hover { background: var(--app-bg); }
.diagram-item.active { background: rgba(52, 120, 246, 0.08); }
.diagram-item.drop-target { outline: 1px dashed var(--primary-color); }
.diagram-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.diagram-meta, .badge { color: var(--text-secondary); font-size: 11px; }
.badge.open { color: var(--primary-color); }
.badge.dirty { color: var(--warning-color); }
.rename-input { width: 100%; flex: 1; }
.tree-hint { color: var(--text-secondary); font-size: 12px; padding: 4px var(--space-2); }
.empty-diagram-hint { display: flex; align-items: center; gap: var(--space-1); }
.tree-children { padding-left: var(--space-3); }
.tree-chevron { color: var(--text-secondary); flex: none; }
.tree-row { display: flex; align-items: center; gap: var(--space-1); min-height: 24px; padding: 2px var(--space-1); border-radius: var(--radius-sm); cursor: pointer; }
.tree-row:hover { background: var(--app-bg); }
.leaf-row { padding-left: var(--space-4); font-size: 12px; }
.tree-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tree-count { color: var(--text-secondary); font-size: 11px; }
</style>
