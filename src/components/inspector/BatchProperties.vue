<template>
  <div class="property-panel">
    <div class="object-header">
      <div class="object-name">已选中 {{ selectedTableIds.length }} 个表节点</div>
      <div class="object-meta">批量操作与共同属性 · 当前 ER 图 {{ diagramStore.activeDiagram?.name ?? '-' }}</div>
    </div>

    <div class="section-title">共同属性（只读）</div>
    <el-form label-position="top">
      <el-form-item label="共同 Schema"><el-input :model-value="commonSchema" readonly /></el-form-item>
      <el-form-item label="共同表类型"><el-input :model-value="commonTableType" readonly /></el-form-item>
    </el-form>

    <div class="section-title">选中对象</div>
    <div v-for="table in selectedTables" :key="table.id" class="batch-item">
      <span>{{ table.name }}</span>
      <span class="object-meta">{{ table.comment || '无注释' }}</span>
    </div>

    <div class="section-title">批量操作</div>
    <div class="inline-actions">
      <el-button size="small" @click="align('left')">左对齐</el-button>
      <el-button size="small" @click="align('top')">顶对齐</el-button>
      <el-button size="small" :disabled="selectedTableIds.length < 3" @click="distribute('x')">横向分布</el-button>
      <el-button size="small" :disabled="selectedTableIds.length < 3" @click="distribute('y')">纵向分布</el-button>
      <el-button size="small" @click="copyTable">复制表</el-button>
      <el-button size="small" type="danger" @click="removeFromDiagram">从当前图移除</el-button>
    </div>
    <div class="source-note">批量操作只影响当前 ER 图布局；不会批量删除 PDM 表对象。</div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { createAlignNodesCommand, createDistributeNodesCommand, createRemoveTablesFromDiagramCommand } from '../../app/command'
import { createId } from '../../model/factory'
import type { Oid } from '../../model/types'
import { useCanvasStore } from '../../app/stores/canvas'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'

const project = useProjectStore()
const diagramStore = useDiagramStore()
const canvas = useCanvasStore()
const selection = useSelectionStore()

const selectedTableIds = computed<Oid[]>(() => selection.selectedTableIds)
const selectedTables = computed(() => project.model?.tables.filter((table) => selectedTableIds.value.includes(table.id)) ?? [])
const commonSchema = computed(() => {
  const values = [...new Set(selectedTables.value.map((table) => project.model?.schemas.find((schema) => schema.id === table.schemaId)?.name ?? '-'))]
  return values.length === 1 ? values[0] : '混合 Schema'
})
const commonTableType = computed(() => {
  const values = [...new Set(selectedTables.value.map((table) => table.tableType))]
  return values.length === 1 ? values[0] : '混合类型'
})

function align(alignment: 'left' | 'top'): void {
  if (!diagramStore.activeDiagramId) {
    return
  }
  project.execute(createAlignNodesCommand(createId(), diagramStore.activeDiagramId, selectedTableIds.value, alignment))
}

function distribute(axis: 'x' | 'y'): void {
  if (!diagramStore.activeDiagramId) {
    return
  }
  project.execute(createDistributeNodesCommand(createId(), diagramStore.activeDiagramId, selectedTableIds.value, axis))
}

function copyTable(): void {
  if (!diagramStore.activeDiagram || !project.model) {
    return
  }
  const tables = selectedTableIds.value.flatMap((tableId) => {
    const table = project.model?.tables.find((item) => item.id === tableId)
    const layout = diagramStore.activeDiagram?.nodeLayouts[tableId]
    return table && layout ? [{ tableId, name: table.name, layout }] : []
  })
  if (tables.length === 0) {
    return
  }
  canvas.copyTables(tables)
  ElMessage.success(`已复制 ${tables.length} 张表，可粘贴到当前 ER 图`)
}

async function removeFromDiagram(): Promise<void> {
  if (!diagramStore.activeDiagramId) {
    return
  }
  try {
    await ElMessageBox.confirm(`仅从当前 ER 图移除 ${selectedTableIds.value.length} 个节点引用，PDM 表对象不会删除。`, '批量移除节点', { confirmButtonText: '移除', cancelButtonText: '取消', type: 'info' })
    const result = project.execute(createRemoveTablesFromDiagramCommand(createId(), diagramStore.activeDiagramId, selectedTableIds.value))
    if (!result?.success) {
      ElMessage.warning(result?.issues[0]?.message ?? '批量移除失败。')
    }
  } catch {
    return
  }
}
</script>

<style scoped>
@import './inspector.css';
.batch-item { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); padding: var(--space-1) 0; border-bottom: 1px solid var(--border-color); font-size: 12px; }
</style>
