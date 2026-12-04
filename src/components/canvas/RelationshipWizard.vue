<template>
  <el-dialog v-model="visible" title="新建关系" width="640px" @closed="resetForm">
    <el-form label-position="top">
      <el-form-item label="源表">
        <el-select v-model="form.sourceTableId" style="width: 100%" @change="onTableChange">
          <el-option v-for="table in tables" :key="table.id" :label="table.name" :value="table.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="被引用表（目标表）">
        <el-select v-model="form.targetTableId" style="width: 100%" @change="onTableChange">
          <el-option v-for="table in tables" :key="table.id" :label="table.name" :value="table.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="被引用主键或唯一键">
        <el-select v-model="form.targetKeyId" style="width: 100%" @change="onKeyChange">
          <el-option v-for="key in candidateKeys" :key="key.id" :label="`${key.label} (${key.columnIds.length} 列)`" :value="key.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="字段映射">
        <div v-if="mappingRows.length === 0" class="wizard-hint">请先选择被引用键。</div>
        <div v-for="(row, index) in mappingRows" :key="`${row.targetColumnId}-${index}`" class="mapping-row">
          <span class="mapping-target mono">{{ row.targetName }}</span>
          <span class="mapping-arrow">←</span>
          <el-select v-model="row.sourceColumnId" size="small" style="flex: 1">
            <el-option v-for="column in sourceColumns" :key="column.id" :label="`${column.name} · ${typeText(column)}`" :value="column.id" />
          </el-select>
        </div>
      </el-form-item>
      <el-form-item label="外键名称">
        <el-input v-model="form.name" placeholder="例如 FK_orders_user_id" />
      </el-form-item>
      <el-form-item label="ON DELETE">
        <el-select v-model="form.onDelete" style="width: 100%">
          <el-option v-for="action in referentialActions" :key="action" :label="action" :value="action" />
        </el-select>
      </el-form-item>
      <el-form-item label="ON UPDATE">
        <el-select v-model="form.onUpdate" style="width: 100%">
          <el-option v-for="action in referentialActions" :key="action" :label="action" :value="action" />
        </el-select>
      </el-form-item>
    </el-form>
    <div v-if="errorMessage" class="wizard-error">{{ errorMessage }}</div>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :disabled="!canSubmit" @click="submit">创建关系</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { getSupportedReferentialActions } from '../../model/dialect'
import { createId } from '../../model/factory'
import type { Column, ReferentialAction } from '../../model/types'
import { createAddForeignKeyCommand } from '../../app/command'
import { useCanvasStore } from '../../app/stores/canvas'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'

interface MappingRow {
  sourceColumnId: string
  targetColumnId: string
  targetName: string
}

const project = useProjectStore()
const diagramStore = useDiagramStore()
const canvas = useCanvasStore()
const selection = useSelectionStore()

const visible = computed({
  get: () => canvas.relationshipWizardVisible,
  set: (value) => { canvas.relationshipWizardVisible = value }
})

const form = reactive({
  sourceTableId: '',
  targetTableId: '',
  targetKeyId: '',
  name: '',
  onDelete: 'RESTRICT' as ReferentialAction,
  onUpdate: 'RESTRICT' as ReferentialAction
})

const mappingRows = ref<MappingRow[]>([])
const errorMessage = ref('')

const tables = computed(() => project.model?.tables ?? [])
const referentialActions = computed(() => getSupportedReferentialActions(project.model?.databaseType ?? 'mysql'))
const sourceColumns = computed<Column[]>(() => project.model?.columns.filter((column) => column.tableId === form.sourceTableId) ?? [])
const candidateKeys = computed(() => {
  if (!form.targetTableId || !project.model) {
    return []
  }
  const primary = project.model.primaryKeys.filter((key) => key.tableId === form.targetTableId).map((key) => ({ id: key.id, label: `主键 ${key.name}`, columnIds: key.columnIds }))
  const unique = project.model.uniqueConstraints.filter((key) => key.tableId === form.targetTableId).map((key) => ({ id: key.id, label: `唯一约束 ${key.name}`, columnIds: key.columnIds }))
  return [...primary, ...unique]
})

const canSubmit = computed(() => Boolean(form.sourceTableId && form.targetTableId && form.targetKeyId && form.name.trim() && mappingRows.value.length > 0 && mappingRows.value.every((row) => row.sourceColumnId)))

function typeText(column: Column): string {
  const params = [column.type.length, column.type.precision, column.type.scale].filter((value) => value !== undefined)
  return params.length > 0 ? `${column.type.logicalType.toUpperCase()}(${params.join(',')})` : column.type.logicalType.toUpperCase()
}

function resetForm(): void {
  form.sourceTableId = ''
  form.targetTableId = ''
  form.targetKeyId = ''
  form.name = ''
  form.onDelete = 'RESTRICT'
  form.onUpdate = 'RESTRICT'
  mappingRows.value = []
  errorMessage.value = ''
}

function onTableChange(): void {
  form.targetKeyId = ''
  mappingRows.value = []
  errorMessage.value = ''
}

function onKeyChange(): void {
  const key = candidateKeys.value.find((item) => item.id === form.targetKeyId)
  if (!key) {
    mappingRows.value = []
    return
  }
  mappingRows.value = key.columnIds.map((columnId, index) => {
    const target = project.model?.columns.find((column) => column.id === columnId)
    const source = sourceColumns.value[index]
    return { sourceColumnId: source?.id ?? '', targetColumnId: columnId, targetName: target?.name ?? columnId }
  })
  if (!form.name && form.sourceTableId && form.targetTableId) {
    const source = tables.value.find((table) => table.id === form.sourceTableId)
    const target = tables.value.find((table) => table.id === form.targetTableId)
    form.name = `FK_${source?.name ?? 'source'}_${target?.name ?? 'target'}`
  }
  errorMessage.value = ''
}

function submit(): void {
  const result = project.execute(createAddForeignKeyCommand(createId(), {
    foreignKeyId: createId(),
    name: form.name,
    sourceTableId: form.sourceTableId,
    targetTableId: form.targetTableId,
    targetColumnIds: mappingRows.value.map((row) => row.targetColumnId),
    mappings: mappingRows.value.map((row) => ({ sourceColumnId: row.sourceColumnId, targetColumnId: row.targetColumnId })),
    onDelete: form.onDelete,
    onUpdate: form.onUpdate
  }))
  if (!result?.success) {
    errorMessage.value = result?.issues[0]?.message ?? '创建关系失败。'
    return
  }
  const foreignKeyId = (result.snapshot.model.foreignKeys[result.snapshot.model.foreignKeys.length - 1]).id
  selection.selectRelationship(foreignKeyId)
  diagramStore.setInspectorTab('properties')
  visible.value = false
  ElMessage.success('关系已创建，相关 ER 图连线已刷新。')
}

watch(() => canvas.relationshipWizardToken, async () => {
  if (canvas.relationshipWizardToken === 0) {
    return
  }
  resetForm()
  const prefill = canvas.relationshipWizardPrefill
  form.sourceTableId = prefill.sourceTableId ?? tables.value[0]?.id ?? ''
  form.targetTableId = prefill.targetTableId ?? tables.value.find((table) => table.id !== form.sourceTableId)?.id ?? ''
  if (prefill.targetColumnId) {
    const key = candidateKeys.value.find((item) => item.columnIds.includes(prefill.targetColumnId!))
    if (key) {
      form.targetKeyId = key.id
      onKeyChange()
    }
  }
  if (prefill.sourceColumnId && mappingRows.value.length > 0) {
    mappingRows.value[0].sourceColumnId = prefill.sourceColumnId
  }
}, { immediate: true })
</script>

<style scoped>
.wizard-hint, .wizard-error { color: var(--text-secondary); font-size: 12px; }
.wizard-error { color: var(--error-color); margin-top: var(--space-2); }
.mapping-row { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-1); }
.mapping-target { min-width: 120px; }
.mapping-arrow { color: var(--text-secondary); }
</style>
