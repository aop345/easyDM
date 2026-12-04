<template>
  <div class="property-panel">
    <template v-if="foreignKey">
      <div class="object-header">
        <div class="object-name">{{ foreignKey.name }}</div>
        <div class="object-meta">{{ sourceTable?.name ?? '-' }} → {{ targetTable?.name ?? '-' }} · ID {{ foreignKey.id.slice(0, 8) }}</div>
      </div>

      <el-form label-position="top">
        <el-form-item label="外键名称"><el-input v-model="nameDraft" @change="commitName" /></el-form-item>
        <el-form-item label="源表">
          <button type="button" class="link-button" @click="locateTable(foreignKey.sourceTableId)">{{ sourceTable?.name ?? foreignKey.sourceTableId }}</button>
        </el-form-item>
        <el-form-item label="目标表">
          <button type="button" class="link-button" @click="locateTable(foreignKey.targetTableId)">{{ targetTable?.name ?? foreignKey.targetTableId }}</button>
        </el-form-item>
        <el-form-item label="ON DELETE">
          <el-select :model-value="foreignKey.onDelete" @change="updateAction('onDelete', $event)">
            <el-option v-for="action in referentialActions" :key="action" :label="action" :value="action" />
          </el-select>
        </el-form-item>
        <el-form-item label="ON UPDATE">
          <el-select :model-value="foreignKey.onUpdate" @change="updateAction('onUpdate', $event)">
            <el-option v-for="action in referentialActions" :key="action" :label="action" :value="action" />
          </el-select>
        </el-form-item>
      </el-form>

      <div class="section-title">字段映射（顺序即联合外键顺序）</div>
      <div v-for="(mapping, index) in mappingRows" :key="`${mapping.sourceColumnId}-${mapping.targetColumnId}-${index}`" class="mapping-row">
        <button type="button" class="link-button" @click="locateColumn(foreignKey.sourceTableId, mapping.sourceColumnId)">{{ columnName(foreignKey.sourceTableId, mapping.sourceColumnId) }}</button>
        <span class="mapping-arrow">→</span>
        <button type="button" class="link-button" @click="locateColumn(foreignKey.targetTableId, mapping.targetColumnId)">{{ columnName(foreignKey.targetTableId, mapping.targetColumnId) }}</button>
        <div class="inline-actions">
          <el-button size="small" :disabled="index === 0" @click="moveMapping(index, -1)">↑</el-button>
          <el-button size="small" :disabled="index === mappingRows.length - 1" @click="moveMapping(index, 1)">↓</el-button>
          <el-button size="small" type="danger" @click="removeMapping(index)">删除</el-button>
        </div>
      </div>
      <div class="inline-actions">
        <el-select v-model="newSourceColumnId" size="small" placeholder="源字段">
          <el-option v-for="column in sourceColumns" :key="column.id" :label="column.name" :value="column.id" />
        </el-select>
        <el-select v-model="newTargetColumnId" size="small" placeholder="被引用字段">
          <el-option v-for="column in targetKeyColumns" :key="column.id" :label="column.name" :value="column.id" />
        </el-select>
        <el-button size="small" @click="addMapping">添加映射</el-button>
      </div>

      <div class="section-title">约束校验状态</div>
      <div v-if="issues.length === 0" class="source-note">当前外键校验通过，目标字段构成主键或唯一键，类型兼容。</div>
      <div v-for="issue in issues" :key="`${issue.code}-${issue.message}`" class="issue-row">
        <span :class="issue.level === 'error' ? 'error-text' : 'warning-text'">{{ issue.message }}</span>
        <el-button link size="small" @click="locateIssue(issue.objectId)">定位</el-button>
      </div>

      <div class="section-row">
        <span class="source-note">删除后所有相关 ER 图连线会自动消失。</span>
        <el-button size="small" type="danger" @click="deleteRelationship">删除关系</el-button>
      </div>
    </template>
    <div v-else class="empty-state">关系对象不存在或已删除。</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getSupportedReferentialActions } from '../../model/dialect'
import { validateModel } from '../../model/validation'
import { createId } from '../../model/factory'
import { createDeleteForeignKeyCommand, createUpdateForeignKeyCommand } from '../../app/command'
import { createDebouncedCommit } from '../../app/services/input-commit'
import { LocatorService } from '../../app/services/locator-service'
import { ConfirmationService } from '../../app/services/confirmation-service'
import type { ForeignKeyMappingInput } from '../../app/command'
import type { Oid, ReferentialAction as ModelReferentialAction } from '../../model/types'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'

const props = defineProps<{ foreignKeyId: Oid }>()

const project = useProjectStore()
const diagramStore = useDiagramStore()
const selection = useSelectionStore()
const locator = new LocatorService(() => project.diagrams)

const confirmation = new ConfirmationService({
  confirm: async (options) => {
    try {
      await ElMessageBox.confirm(options.message, options.title, { confirmButtonText: options.confirmText, cancelButtonText: options.cancelText, type: options.severity === 'danger' ? 'error' : options.severity === 'warning' ? 'warning' : 'info' })
      return true
    } catch {
      return false
    }
  }
})

const nameDraft = ref('')
const newSourceColumnId = ref<Oid>('')
const newTargetColumnId = ref<Oid>('')

const foreignKey = computed(() => project.model?.foreignKeys.find((item) => item.id === props.foreignKeyId))
const sourceTable = computed(() => project.model?.tables.find((item) => item.id === foreignKey.value?.sourceTableId))
const targetTable = computed(() => project.model?.tables.find((item) => item.id === foreignKey.value?.targetTableId))
const referentialActions = computed(() => getSupportedReferentialActions(project.model?.databaseType ?? 'mysql'))
const sourceColumns = computed(() => project.model?.columns.filter((column) => column.tableId === foreignKey.value?.sourceTableId) ?? [])
const targetKeyColumns = computed(() => {
  const targetId = foreignKey.value?.targetTableId
  if (!targetId || !project.model) {
    return []
  }
  const ids = [
    ...project.model.primaryKeys.filter((key) => key.tableId === targetId).flatMap((key) => key.columnIds),
    ...project.model.uniqueConstraints.filter((key) => key.tableId === targetId).flatMap((key) => key.columnIds)
  ]
  return [...new Set(ids)]
    .map((id) => project.model?.columns.find((column) => column.id === id))
    .filter((column): column is NonNullable<typeof column> => Boolean(column))
})
const mappingRows = computed<ForeignKeyMappingInput[]>(() => foreignKey.value?.columnMappings.map((mapping) => ({ sourceColumnId: mapping.sourceColumnId, targetColumnId: mapping.targetColumnId })) ?? [])
const issues = computed(() => validateModel(project.model ?? { id: '', name: '', description: '', databaseType: 'mysql', dialectId: 'mysql8', schemas: [], tables: [], columns: [], primaryKeys: [], foreignKeys: [], indexes: [], uniqueConstraints: [], createdAt: '', updatedAt: '' }).issues.filter((issue) => issue.objectId === props.foreignKeyId || issue.code.startsWith('FOREIGN_KEY')))

function columnName(tableId: Oid, columnId: Oid): string {
  return project.model?.columns.find((column) => column.id === columnId && column.tableId === tableId)?.name ?? columnId.slice(0, 8)
}

function executePatch(patch: Parameters<typeof createUpdateForeignKeyCommand>[2]): void {
  const result = project.execute(createUpdateForeignKeyCommand(createId(), props.foreignKeyId, patch))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '关系属性更新失败。')
  }
}

const commitName = createDebouncedCommit(300, (value: string) => {
  if (foreignKey.value && value.trim() && value !== foreignKey.value.name) {
    executePatch({ name: value.trim() })
  }
})

watch(() => foreignKey.value?.name, (value) => { if (value !== undefined) { nameDraft.value = value } }, { immediate: true })
watch(nameDraft, (value) => commitName(value))

function updateAction(key: 'onDelete' | 'onUpdate', value: ModelReferentialAction): void {
  executePatch({ [key]: value })
}

function addMapping(): void {
  if (!newSourceColumnId.value || !newTargetColumnId.value) {
    ElMessage.info('请先选择源字段与被引用字段。')
    return
  }
  executePatch({ columnMappings: [...mappingRows.value, { sourceColumnId: newSourceColumnId.value, targetColumnId: newTargetColumnId.value }] })
  newSourceColumnId.value = ''
  newTargetColumnId.value = ''
}

function removeMapping(index: number): void {
  const rows = mappingRows.value.filter((_, rowIndex) => rowIndex !== index)
  executePatch({ columnMappings: rows })
}

function moveMapping(index: number, delta: number): void {
  const rows = mappingRows.value.map((row) => ({ ...row }))
  const target = index + delta
  if (target < 0 || target >= rows.length) {
    return
  }
  rows.splice(target, 0, ...rows.splice(index, 1))
  executePatch({ columnMappings: rows })
}

async function locateTable(tableId: Oid): Promise<void> {
  const result = locator.locateTable(diagramStore.activeDiagramId, tableId)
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
  selection.selectTable(tableId)
  diagramStore.setInspectorTab('properties')
}

async function locateColumn(tableId: Oid, columnId: Oid): Promise<void> {
  const result = locator.locateColumn(diagramStore.activeDiagramId, tableId, columnId)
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
  selection.selectColumn(tableId, columnId)
  diagramStore.setInspectorTab('properties')
}

function locateIssue(objectId?: Oid): void {
  if (!objectId) {
    selection.selectRelationship(props.foreignKeyId)
    return
  }
  const column = project.model?.columns.find((item) => item.id === objectId)
  if (column) {
    void locateColumn(column.tableId, column.id)
    return
  }
  void locateTable(objectId)
}

async function deleteRelationship(): Promise<void> {
  if (!foreignKey.value) {
    return
  }
  const confirmed = await confirmation.confirmDeleteForeignKey(foreignKey.value.name)
  if (!confirmed) {
    return
  }
  project.execute(createDeleteForeignKeyCommand(createId(), props.foreignKeyId))
  selection.clear()
  ElMessage.success('关系已删除。')
}
</script>

<style scoped>
@import './inspector.css';
.mapping-row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-1); padding: var(--space-1) 0; border-bottom: 1px solid var(--border-color); }
.mapping-arrow { color: var(--text-secondary); }
.issue-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
</style>
