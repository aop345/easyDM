<template>
  <div class="property-panel">
    <template v-if="column && table">
      <el-button link size="small" class="back-link" @click="backToFields">
        <ArrowLeft :size="14" /> 返回字段列表
      </el-button>
      <div class="object-header">
        <div class="object-name">{{ column.name }}</div>
        <div class="object-meta">{{ table.name }} · ID {{ column.id.slice(0, 8) }}</div>
      </div>

      <el-form label-position="top">
        <el-form-item label="字段名称"><el-input v-model="nameDraft" @change="commitName" /></el-form-item>
        <el-form-item label="数据类型">
          <el-select :model-value="column.type.logicalType" @change="updateLogicalType">
            <el-option v-for="option in typeOptions" :key="option.logicalType" :label="option.logicalType === column.type.logicalType ? nativeTypeText(column.type) : option.nativeType" :value="option.logicalType" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="currentTypeOption?.supportsLength" label="长度">
          <el-input-number :model-value="column.type.length ?? 0" :min="0" @change="updateTypeParam('length', $event)" />
        </el-form-item>
        <el-form-item v-if="currentTypeOption?.supportsPrecision" label="精度">
          <el-input-number :model-value="column.type.precision ?? 0" :min="0" @change="updateTypeParam('precision', $event)" />
        </el-form-item>
        <el-form-item v-if="currentTypeOption?.supportsScale" label="小数位数">
          <el-input-number :model-value="column.type.scale ?? 0" :min="0" @change="updateTypeParam('scale', $event)" />
        </el-form-item>
        <el-form-item v-if="currentTypeOption?.supportsUnsigned" label="无符号">
          <el-switch :model-value="Boolean(column.type.unsigned)" @change="updateUnsigned" />
        </el-form-item>
        <el-form-item label="允许为空"><el-switch :model-value="column.nullable" @change="updateNullable" /></el-form-item>
        <el-form-item label="自增"><el-switch :model-value="column.autoIncrement" @change="updateAutoIncrement" /></el-form-item>
        <el-form-item label="默认值"><el-input v-model="defaultValueDraft" @change="commitDefaultValue" /></el-form-item>
        <el-form-item label="字段注释"><el-input v-model="commentDraft" type="textarea" :rows="3" @change="commitComment" /></el-form-item>
        <el-form-item label="主键约束"><el-switch :model-value="flags.primary" @change="togglePrimaryKey" /></el-form-item>
      </el-form>

      <div v-if="compatibilityIssue" class="warning-text">方言兼容性提示：{{ compatibilityIssue }}</div>

      <div v-if="primaryKey" class="pk-order">
        <div class="source-note">联合主键顺序：{{ columnNames(primaryKey.columnIds).join(' → ') }}</div>
        <div class="inline-actions">
          <el-button size="small" :disabled="primaryKey.columnIds[0] === columnId" @click="movePrimaryKey(-1)">上移</el-button>
          <el-button size="small" :disabled="primaryKey.columnIds[primaryKey.columnIds.length - 1] === columnId" @click="movePrimaryKey(1)">下移</el-button>
        </div>
      </div>

      <div class="section-title">外键引用</div>
      <div v-if="foreignReferences.length === 0" class="empty-state">该字段未被外键引用。</div>
      <div v-for="reference in foreignReferences" :key="reference.foreignKeyId" class="reference-item">
        <div>{{ reference.name }}</div>
        <div>目标：{{ reference.targetTableName }}.{{ reference.targetColumnName }}</div>
        <button type="button" class="link-button" @click="locateRelationship(reference.foreignKeyId)">查看关系</button>
        <button type="button" class="link-button" @click="locateTargetColumn(reference.targetTableId, reference.targetColumnId)">定位目标字段</button>
      </div>
    </template>
    <div v-else class="empty-state">字段对象不存在或已删除。</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft } from 'lucide-vue-next'
import { getColumnTypeCompatibilityIssue, getDatabaseDialect, getDefaultDialectId, getNativeType, getSupportedColumnTypes } from '../../model/dialect'
import { getColumnConstraintFlags } from '../../model/queries'
import { createId } from '../../model/factory'
import { createDeletePrimaryKeyCommand, createSetPrimaryKeyCommand, createUpdateColumnCommand } from '../../app/command'
import { createDebouncedCommit } from '../../app/services/input-commit'
import { LocatorService } from '../../app/services/locator-service'
import { createColumnType } from '../../model/factory'
import type { ColumnType, LogicalType, Oid } from '../../model/types'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'

const props = defineProps<{ tableId: Oid; columnId: Oid }>()

const project = useProjectStore()
const diagramStore = useDiagramStore()
const selection = useSelectionStore()
const locator = new LocatorService(() => project.diagrams)

function nativeTypeText(type: ColumnType): string {
  const dialectId = project.model?.dialectId ?? getDefaultDialectId(project.model?.databaseType ?? 'mysql')
  return getDatabaseDialect(dialectId).renderColumnType(type)
}

function backToFields(): void {
  diagramStore.setTableSection('fields')
  selection.selectTable(props.tableId)
}

const nameDraft = ref('')
const commentDraft = ref('')
const defaultValueDraft = ref('')

const table = computed(() => project.model?.tables.find((item) => item.id === props.tableId))
const column = computed(() => project.model?.columns.find((item) => item.id === props.columnId && item.tableId === props.tableId))
const typeOptions = computed(() => getSupportedColumnTypes(project.model?.databaseType ?? 'mysql'))
const currentTypeOption = computed(() => typeOptions.value.find((option) => option.logicalType === column.value?.type.logicalType))
const compatibilityIssue = computed(() => column.value && project.model ? getColumnTypeCompatibilityIssue(project.model.databaseType, column.value.type) : null)
const flags = computed(() => column.value && project.model ? getColumnConstraintFlags(project.model, column.value.id) : { primary: false, foreign: false, unique: false, indexed: false })
const primaryKey = computed(() => project.model?.primaryKeys.find((key) => key.tableId === props.tableId && key.columnIds.includes(props.columnId)))
const foreignReferences = computed(() => {
  return project.model?.foreignKeys
    .filter((fk) => fk.columnMappings.some((mapping) => mapping.sourceColumnId === props.columnId))
    .map((fk) => {
      const mapping = fk.columnMappings.find((item) => item.sourceColumnId === props.columnId)!
      const targetColumn = project.model?.columns.find((item) => item.id === mapping.targetColumnId)
      return {
        foreignKeyId: fk.id,
        name: fk.name,
        targetTableId: fk.targetTableId,
        targetColumnId: mapping.targetColumnId,
        targetTableName: project.model?.tables.find((item) => item.id === fk.targetTableId)?.name ?? '',
        targetColumnName: targetColumn?.name ?? ''
      }
    }) ?? []
})

function columnNames(columnIds: Oid[]): string[] {
  return columnIds.map((id) => project.model?.columns.find((column) => column.id === id)?.name ?? id.slice(0, 8))
}

function executePatch(patch: Parameters<typeof createUpdateColumnCommand>[3]): void {
  const result = project.execute(createUpdateColumnCommand(createId(), props.tableId, props.columnId, patch))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '字段属性更新失败。')
  }
}

const commitName = createDebouncedCommit(300, (value: string) => {
  if (column.value && value.trim() && value !== column.value.name) {
    executePatch({ name: value.trim() })
  }
})

const commitComment = createDebouncedCommit(300, (value: string) => {
  if (column.value && value !== column.value.comment) {
    executePatch({ comment: value })
  }
})

const commitDefaultValue = createDebouncedCommit(300, (value: string) => {
  if (column.value && value !== (column.value.defaultValue ?? '')) {
    executePatch({ defaultValue: value || null })
  }
})

watch(() => column.value?.name, (value) => { if (value !== undefined) { nameDraft.value = value } }, { immediate: true })
watch(() => column.value?.comment, (value) => { if (value !== undefined) { commentDraft.value = value } }, { immediate: true })
watch(() => column.value?.defaultValue, (value) => { defaultValueDraft.value = value ?? '' }, { immediate: true })
watch(nameDraft, (value) => commitName(value))
watch(commentDraft, (value) => commitComment(value))
watch(defaultValueDraft, (value) => commitDefaultValue(value))

function updateLogicalType(logicalType: LogicalType): void {
  if (!column.value) {
    return
  }
  const option = typeOptions.value.find((item) => item.logicalType === logicalType)
  const type = createColumnType(logicalType, getNativeType(project.model?.databaseType ?? 'mysql', logicalType), {
    length: option?.supportsLength ? column.value.type.length ?? 64 : undefined,
    precision: option?.supportsPrecision ? column.value.type.precision ?? 10 : undefined,
    scale: option?.supportsScale ? column.value.type.scale ?? 2 : undefined,
    unsigned: option?.supportsUnsigned ? column.value.type.unsigned : undefined
  })
  executePatch({ type })
}

function updateTypeParam(key: 'length' | 'precision' | 'scale', value: number): void {
  if (!column.value) {
    return
  }
  const type: ColumnType = { ...column.value.type, [key]: value > 0 ? value : undefined }
  executePatch({ type })
}

function updateUnsigned(value: boolean): void {
  if (column.value) {
    executePatch({ type: { ...column.value.type, unsigned: value } })
  }
}

function updateNullable(value: boolean): void {
  executePatch({ nullable: value })
}

function updateAutoIncrement(value: boolean): void {
  executePatch({ autoIncrement: value })
}

function togglePrimaryKey(): void {
  const key = primaryKey.value
  if (flags.value.primary && key) {
    project.execute(createDeletePrimaryKeyCommand(createId(), key.id))
    return
  }
  const columnIds = key ? [...key.columnIds, props.columnId] : [props.columnId]
  project.execute(createSetPrimaryKeyCommand(createId(), props.tableId, columnIds, key?.name))
}

function movePrimaryKey(delta: number): void {
  const key = primaryKey.value
  if (!key) {
    return
  }
  const ids = [...key.columnIds]
  const index = ids.indexOf(props.columnId)
  const target = index + delta
  if (index < 0 || target < 0 || target >= ids.length) {
    return
  }
  ids.splice(target, 0, ...ids.splice(index, 1))
  project.execute(createSetPrimaryKeyCommand(createId(), props.tableId, ids, key.name))
}

async function locateRelationship(foreignKeyId: Oid): Promise<void> {
  if (!project.model) {
    return
  }
  const fk = project.model.foreignKeys.find((item) => item.id === foreignKeyId)
  if (!fk) {
    return
  }
  const result = locator.locateRelationship(diagramStore.activeDiagramId, foreignKeyId, fk.sourceTableId)
  if (result.kind === 'switch-required') {
    try {
      await ElMessageBox.confirm(result.message, '跨图定位', { confirmButtonText: '切换', cancelButtonText: '取消', type: 'warning' })
      diagramStore.openDiagram(result.candidateDiagramIds[0])
    } catch {
      return
    }
  }
  selection.selectRelationship(foreignKeyId)
  diagramStore.setInspectorTab('properties')
}

async function locateTargetColumn(targetTableId: Oid, targetColumnId: Oid): Promise<void> {
  const result = locator.locateColumn(diagramStore.activeDiagramId, targetTableId, targetColumnId)
  if (result.kind === 'switch-required') {
    try {
      await ElMessageBox.confirm(result.message, '跨图定位', { confirmButtonText: '切换', cancelButtonText: '取消', type: 'warning' })
      diagramStore.openDiagram(result.candidateDiagramIds[0])
    } catch {
      return
    }
  } else if (result.kind === 'not-found') {
    ElMessage.warning(result.message)
    return
  }
  selection.selectColumn(targetTableId, targetColumnId)
  diagramStore.setInspectorTab('properties')
}
</script>

<style scoped>
@import './inspector.css';
.back-link { margin-bottom: var(--space-2); }
.pk-order { display: flex; flex-direction: column; gap: var(--space-1); }
.reference-item { display: flex; flex-direction: column; gap: 2px; padding: var(--space-1) 0; font-size: 12px; }
</style>
