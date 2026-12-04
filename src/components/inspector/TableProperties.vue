<template>
  <div class="property-panel">
    <template v-if="table">
      <div class="property-sections">
        <template v-if="section === 'basic'">
          <el-form label-position="top">
            <el-form-item label="表名"><el-input v-model="nameDraft" @change="commitName" /></el-form-item>
            <el-form-item :label="t('table.displayName')"><el-input v-model="displayNameDraft" @change="commitDisplayName" /></el-form-item>
            <el-form-item label="表注释"><el-input v-model="commentDraft" type="textarea" :rows="3" @change="commitComment" /></el-form-item>
            <el-form-item label="表类型">
              <el-select :model-value="table.tableType" @change="updateTableType">
                <el-option v-for="type in tableTypes" :key="type" :label="tableTypeLabel(type)" :value="type" />
              </el-select>
            </el-form-item>
            <el-form-item label="表颜色">
              <TableColorPicker :model-value="table.color ?? ''" @update:model-value="updateColor" />
            </el-form-item>
            <el-form-item label="内部 ID"><el-input :model-value="table.id" readonly class="mono" /></el-form-item>
          </el-form>
          <div class="source-note">表结构属于 PDM，模型来源：{{ project.model?.name }}。任意 ER 图修改后都会同步。</div>
        </template>

        <template v-if="section === 'fields'">
          <div class="inline-actions field-actions">
            <el-button size="small" type="primary" @click="openAddColumnDialog">{{ t('field.add.title') }}</el-button>
            <el-button size="small" :disabled="selectedColumnIds.length !== 1" @click="copyColumn">{{ t('action.copyField') }}</el-button>
            <el-button size="small" type="danger" :disabled="selectedColumnIds.length === 0" @click="deleteColumns">{{ t('common.delete') }}</el-button>
          </div>
          <div class="compact-table field-table">
            <div class="table-row header-row">
              <span></span><span>{{ t('field.name') }}</span><span>{{ t('field.type') }}</span><span>{{ t('field.marker') }}</span>
            </div>
            <div v-for="column in columns" :key="column.id" class="table-row" draggable="true" :class="{ 'drag-source': draggingColumnId === column.id }" @dragstart="onDragStart(column.id)" @dragover="onDragOver($event, column.id)" @drop="onDrop($event, column.id)" @click="editColumn(column.id)">
              <input type="checkbox" :checked="selectedColumnIds.includes(column.id)" @click.stop @change="toggleColumnSelection(column.id, $event)" />
              <span>{{ column.name }}</span>
              <span class="mono">{{ columnTypeText(column.type) }}</span>
              <span>
                <span v-if="flags(column.id).primary" class="marker pk">{{ t('field.marker.primary') }}</span>
                <span v-if="flags(column.id).foreign" class="marker">{{ t('field.marker.foreign') }}</span>
                <span v-if="!column.nullable" class="marker">{{ t('field.marker.notNull') }}</span>
                <span v-if="flags(column.id).unique" class="marker">{{ t('field.marker.unique') }}</span>
              </span>
            </div>
            <div v-if="columns.length === 0" class="empty-state">{{ t('field.noFields') }}</div>
          </div>
        </template>

        <template v-if="section === 'constraints'">
          <div class="constraint-section">
            <div class="section-row"><span class="section-title">Primary Keys</span><el-button size="small" @click="openConstraintDialog('primary')">编辑</el-button></div>
            <div v-for="key in primaryKeys" :key="key.id" class="constraint-item">
              <span>{{ key.name }} · {{ columnNames(key.columnIds).join(' → ') }}</span>
              <el-button link size="small" type="danger" @click="deletePrimaryKey(key.id)">删除</el-button>
            </div>
            <div v-if="primaryKeys.length === 0" class="empty-state">尚未设置主键。</div>
          </div>
          <div class="constraint-section">
            <div class="section-row"><span class="section-title">Foreign Keys</span><el-button size="small" @click="canvas.openRelationshipWizard()">新增</el-button></div>
            <div v-for="fk in foreignKeys" :key="fk.id" class="constraint-item">
              <span>{{ fk.name }} · {{ sourceTableName(fk.sourceTableId) }} → {{ sourceTableName(fk.targetTableId) }}</span>
              <span class="inline-actions">
                <el-button link size="small" @click="editRelationship(fk.id)">编辑</el-button>
                <el-button link size="small" type="danger" @click="deleteRelationship(fk.id)">删除</el-button>
              </span>
            </div>
          </div>
          <div class="constraint-section">
            <div class="section-row"><span class="section-title">Indexes</span><el-button size="small" @click="openConstraintDialog('index')">新增</el-button></div>
            <div v-for="index in indexes" :key="index.id" class="constraint-item">
              <span>{{ index.name }}{{ index.unique ? ' · UNIQUE' : '' }} · {{ index.columns.map((item) => columnName(item.columnId)).join(' → ') }}</span>
              <span class="inline-actions">
                <el-button link size="small" @click="openConstraintDialog('index', index.id)">编辑</el-button>
                <el-button link size="small" type="danger" @click="deleteIndex(index.id)">删除</el-button>
              </span>
            </div>
          </div>
          <div class="constraint-section">
            <div class="section-row"><span class="section-title">Unique Constraints</span><el-button size="small" @click="openConstraintDialog('unique')">新增</el-button></div>
            <div v-for="constraint in uniqueConstraints" :key="constraint.id" class="constraint-item">
              <span>{{ constraint.name }} · {{ columnNames(constraint.columnIds).join(' → ') }}</span>
              <span class="inline-actions">
                <el-button link size="small" @click="openConstraintDialog('unique', constraint.id)">编辑</el-button>
                <el-button link size="small" type="danger" @click="deleteUniqueConstraint(constraint.id)">删除</el-button>
              </span>
            </div>
          </div>
        </template>
      </div>

      <el-dialog v-model="addColumnDialog.visible" :title="t('field.add.title')" width="440px">
        <el-form label-position="top">
          <el-form-item :label="t('field.add.name')"><el-input v-model="addColumnDialog.name" :placeholder="t('field.add.namePlaceholder')" /></el-form-item>
          <el-form-item :label="t('field.add.type')">
            <el-select v-model="addColumnDialog.logicalType" style="width: 100%">
              <el-option v-for="option in typeOptions" :key="option.logicalType" :label="option.nativeType" :value="option.logicalType" />
            </el-select>
          </el-form-item>
          <el-form-item :label="t('field.add.nullable')"><el-switch v-model="addColumnDialog.nullable" /></el-form-item>
          <el-form-item :label="t('field.add.autoIncrement')"><el-switch v-model="addColumnDialog.autoIncrement" /></el-form-item>
          <el-form-item :label="t('field.add.defaultValue')"><el-input v-model="addColumnDialog.defaultValue" /></el-form-item>
          <el-form-item :label="t('field.add.comment')"><el-input v-model="addColumnDialog.comment" type="textarea" :rows="2" /></el-form-item>
          <el-form-item :label="t('field.add.primary')"><el-switch v-model="addColumnDialog.primary" /></el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="addColumnDialog.visible = false">{{ t('common.cancel') }}</el-button>
          <el-button type="primary" @click="submitAddColumn">{{ t('action.add') }}</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="constraintDialog.visible" :title="constraintDialogTitle" width="480px">
        <el-form label-position="top">
          <el-form-item label="名称"><el-input v-model="constraintDialog.name" /></el-form-item>
          <el-form-item v-if="constraintDialog.kind === 'index'" label="唯一索引"><el-switch v-model="constraintDialog.unique" /></el-form-item>
          <el-form-item label="字段（选择顺序即字段顺序）">
            <el-select v-model="constraintDialog.columnIds" multiple style="width: 100%">
              <el-option v-for="column in columns" :key="column.id" :label="column.name" :value="column.id" />
            </el-select>
          </el-form-item>
        </el-form>
        <template #footer><el-button @click="constraintDialog.visible = false">取消</el-button><el-button type="primary" @click="submitConstraint">保存</el-button></template>
      </el-dialog>
    </template>
    <div v-else class="empty-state">表对象不存在或已删除。</div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getNativeType, getSupportedColumnTypes, getSupportedTableTypes } from '../../model/dialect'
import { getColumnsByTable, getColumnConstraintFlags } from '../../model/queries'
import { createColumn, createColumnType, createId, createIndex, createIndexColumn, createUniqueConstraint } from '../../model/factory'
import { createAddColumnCommand, createAddIndexCommand, createAddUniqueConstraintCommand, createCopyColumnCommand, createDeleteColumnCommand, createDeleteForeignKeyCommand, createDeleteIndexCommand, createDeletePrimaryKeyCommand, createDeleteUniqueConstraintCommand, createReorderColumnsCommand, createSetPrimaryKeyCommand, createUpdateColumnCommand, createUpdateIndexCommand, createUpdateTableCommand, createUpdateUniqueConstraintCommand } from '../../app/command'
import { createDebouncedCommit } from '../../app/services/input-commit'
import { ConfirmationService } from '../../app/services/confirmation-service'
import { useI18n } from '../../app/i18n'
import type { Column, ColumnType, LogicalType, Oid } from '../../model/types'
import { useCanvasStore } from '../../app/stores/canvas'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'
import TableColorPicker from '../common/TableColorPicker.vue'

const props = withDefaults(defineProps<{ tableId: Oid; section?: 'basic' | 'fields' | 'constraints' }>(), { section: 'basic' })

const project = useProjectStore()
const diagramStore = useDiagramStore()
const canvas = useCanvasStore()
const selection = useSelectionStore()
const { language, t } = useI18n()

const TABLE_TYPE_NAMES: Record<string, string> = {
  'BASE TABLE': '基础表',
  VIEW: '视图',
  'PARTITIONED TABLE': '分区表'
}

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
const displayNameDraft = ref('')
const commentDraft = ref('')
const selectedColumnIds = ref<Oid[]>([])
const draggingColumnId = ref<Oid | null>(null)
const addColumnDialog = reactive({ visible: false, name: '', logicalType: 'varchar' as LogicalType, nullable: true, autoIncrement: false, defaultValue: '', comment: '', primary: false })
const constraintDialog = reactive({ visible: false, kind: 'index' as 'primary' | 'index' | 'unique', id: '' as Oid | '', name: '', unique: false, columnIds: [] as Oid[] })

const table = computed(() => project.model?.tables.find((item) => item.id === props.tableId))
const columns = computed(() => table.value && project.model ? getColumnsByTable(project.model, table.value.id) : [])
const tableTypes = computed(() => getSupportedTableTypes(project.model?.databaseType ?? 'mysql'))
const typeOptions = computed(() => getSupportedColumnTypes(project.model?.databaseType ?? 'mysql'))
const primaryKeys = computed(() => project.model?.primaryKeys.filter((key) => key.tableId === props.tableId) ?? [])
const foreignKeys = computed(() => project.model?.foreignKeys.filter((fk) => fk.sourceTableId === props.tableId || fk.targetTableId === props.tableId) ?? [])
const indexes = computed(() => project.model?.indexes.filter((index) => index.tableId === props.tableId) ?? [])
const uniqueConstraints = computed(() => project.model?.uniqueConstraints.filter((item) => item.tableId === props.tableId) ?? [])
const constraintDialogTitle = computed(() => constraintDialog.kind === 'primary' ? '编辑主键' : constraintDialog.kind === 'index' ? '编辑索引' : '编辑唯一约束')

function columnTypeText(type: ColumnType): string {
  const params = [type.length, type.precision, type.scale].filter((value) => value !== undefined)
  return params.length > 0 ? `${type.logicalType.toUpperCase()}(${params.join(',')})` : type.logicalType.toUpperCase()
}

function tableTypeLabel(type: string): string {
  const translated = language.value === 'zh-CN' ? TABLE_TYPE_NAMES[type] : undefined
  return translated ? `${type}（${translated}）` : type
}

function updateColor(value: string): void {
  if (table.value && value !== (table.value.color ?? '')) {
    project.execute(createUpdateTableCommand(createId(), props.tableId, { color: value }))
  }
}

function flags(columnId: Oid) {
  return project.model ? getColumnConstraintFlags(project.model, columnId) : { primary: false, foreign: false, unique: false, indexed: false }
}

function columnName(columnId: Oid): string {
  return project.model?.columns.find((column) => column.id === columnId)?.name ?? columnId.slice(0, 8)
}

function columnNames(columnIds: Oid[]): string[] {
  return columnIds.map(columnName)
}

function sourceTableName(tableId: Oid): string {
  return project.model?.tables.find((item) => item.id === tableId)?.name ?? tableId.slice(0, 8)
}

const commitName = createDebouncedCommit(300, (value: string) => {
  if (table.value && value.trim() && value !== table.value.name) {
    project.execute(createUpdateTableCommand(createId(), props.tableId, { name: value.trim() }))
  }
})

const commitDisplayName = createDebouncedCommit(300, (value: string) => {
  if (table.value && value !== (table.value.displayName ?? '')) {
    project.execute(createUpdateTableCommand(createId(), props.tableId, { displayName: value.trim() || undefined }))
  }
})

const commitComment = createDebouncedCommit(300, (value: string) => {
  if (table.value && value !== table.value.comment) {
    project.execute(createUpdateTableCommand(createId(), props.tableId, { comment: value }))
  }
})

watch(() => table.value?.name, (value) => { if (value !== undefined) { nameDraft.value = value } }, { immediate: true })
watch(() => table.value?.displayName, (value) => { displayNameDraft.value = value ?? '' }, { immediate: true })
watch(() => table.value?.comment, (value) => { if (value !== undefined) { commentDraft.value = value } }, { immediate: true })
watch(nameDraft, (value) => commitName(value))
watch(displayNameDraft, (value) => commitDisplayName(value))
watch(commentDraft, (value) => commitComment(value))

function updateTableType(tableType: string): void {
  project.execute(createUpdateTableCommand(createId(), props.tableId, { tableType }))
}

function toggleColumnSelection(columnId: Oid, event: Event): void {
  const checked = (event.target as HTMLInputElement).checked
  selectedColumnIds.value = checked ? [...selectedColumnIds.value, columnId] : selectedColumnIds.value.filter((id) => id !== columnId)
}

function editColumn(columnId: Oid): void {
  selection.selectColumn(props.tableId, columnId)
  diagramStore.setInspectorTab('properties')
}

function openAddColumnDialog(): void {
  Object.assign(addColumnDialog, { visible: true, name: '', logicalType: 'varchar', nullable: true, autoIncrement: false, defaultValue: '', comment: '', primary: false })
}

function submitAddColumn(): void {
  const name = addColumnDialog.name.trim()
  if (!name) {
    ElMessage.warning(t('field.add.namePlaceholder'))
    return
  }
  const databaseType = project.model?.databaseType ?? 'mysql'
  const option = typeOptions.value.find((item) => item.logicalType === addColumnDialog.logicalType)
  const type = createColumnType(addColumnDialog.logicalType, getNativeType(databaseType, addColumnDialog.logicalType), {
    length: option?.supportsLength ? 64 : undefined,
    precision: option?.supportsPrecision ? 10 : undefined,
    scale: option?.supportsScale ? 2 : undefined
  })
  const column = createColumn({
    tableId: props.tableId,
    name,
    type,
    nullable: addColumnDialog.nullable,
    autoIncrement: addColumnDialog.autoIncrement,
    defaultValue: addColumnDialog.defaultValue || null,
    comment: addColumnDialog.comment
  })
  const result = project.execute(createAddColumnCommand(createId(), props.tableId, column))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '新增字段失败。')
    return
  }
  if (addColumnDialog.primary) {
    const existing = project.model?.primaryKeys.find((key) => key.tableId === props.tableId)
    project.execute(createSetPrimaryKeyCommand(createId(), props.tableId, [...(existing?.columnIds ?? []), column.id], existing?.name))
  }
  addColumnDialog.visible = false
}

async function copyColumn(): Promise<void> {
  const sourceId = selectedColumnIds.value[0]
  const source = columns.value.find((column) => column.id === sourceId)
  if (!source) {
    return
  }
  try {
    const { value } = await ElMessageBox.prompt('请输入新字段名称', '复制字段', { confirmButtonText: '复制', cancelButtonText: '取消', inputValue: `${source.name}_copy` })
    const result = project.execute(createCopyColumnCommand(createId(), props.tableId, sourceId, value.trim()))
    if (!result?.success) {
      ElMessage.warning(result?.issues[0]?.message ?? '复制字段失败。')
    }
  } catch {
    return
  }
}

async function deleteColumns(): Promise<void> {
  const targets = columns.value.filter((column) => selectedColumnIds.value.includes(column.id))
  const confirmed = await confirmation.confirm({ title: '删除字段', message: `将删除 ${targets.length} 个字段，并清理相关约束、索引与外键映射。此操作可撤销。`, severity: 'danger', confirmText: '删除字段', cancelText: '取消' })
  if (!confirmed) {
    return
  }
  targets.forEach((column) => project.execute(createDeleteColumnCommand(createId(), props.tableId, column.id)))
  selectedColumnIds.value = []
  if (selection.selection.kind === 'column' && selectedColumnIds.value.includes(selection.selection.columnId)) {
    selection.clear()
  }
}

function onDragStart(columnId: Oid): void {
  draggingColumnId.value = columnId
}

function onDragOver(event: DragEvent, columnId: Oid): void {
  if (draggingColumnId.value && draggingColumnId.value !== columnId) {
    event.preventDefault()
  }
}

function onDrop(event: DragEvent, targetId: Oid): void {
  event.preventDefault()
  const sourceId = draggingColumnId.value
  draggingColumnId.value = null
  if (!sourceId || sourceId === targetId) {
    return
  }
  const ids = columns.value.map((column) => column.id)
  const from = ids.indexOf(sourceId)
  const to = ids.indexOf(targetId)
  if (from < 0 || to < 0) {
    return
  }
  ids.splice(to, 0, ...ids.splice(from, 1))
  project.execute(createReorderColumnsCommand(createId(), props.tableId, ids))
}

function openConstraintDialog(kind: 'primary' | 'index' | 'unique', id: Oid | '' = ''): void {
  constraintDialog.kind = kind
  constraintDialog.id = id
  if (kind === 'primary') {
    const key = primaryKeys.value[0]
    constraintDialog.name = key?.name ?? `PK_${props.tableId.slice(0, 8)}`
    constraintDialog.columnIds = key ? [...key.columnIds] : []
  } else if (kind === 'index') {
    const index = indexes.value.find((item) => item.id === id)
    constraintDialog.name = index?.name ?? `IDX_${props.tableId.slice(0, 8)}`
    constraintDialog.unique = index?.unique ?? false
    constraintDialog.columnIds = index?.columns.map((item) => item.columnId) ?? []
  } else {
    const constraint = uniqueConstraints.value.find((item) => item.id === id)
    constraintDialog.name = constraint?.name ?? `UQ_${props.tableId.slice(0, 8)}`
    constraintDialog.columnIds = constraint ? [...constraint.columnIds] : []
  }
  constraintDialog.visible = true
}

function submitConstraint(): void {
  let result
  if (constraintDialog.kind === 'primary') {
    result = project.execute(createSetPrimaryKeyCommand(createId(), props.tableId, constraintDialog.columnIds, constraintDialog.name))
  } else if (constraintDialog.kind === 'index') {
    const index = createIndex({ id: constraintDialog.id || createId(), tableId: props.tableId, name: constraintDialog.name, unique: constraintDialog.unique, columns: constraintDialog.columnIds.map((columnId) => createIndexColumn(columnId)) })
    result = project.execute(constraintDialog.id ? createUpdateIndexCommand(createId(), constraintDialog.id, { name: index.name, unique: index.unique, columns: index.columns }) : createAddIndexCommand(createId(), index))
  } else {
    const constraint = createUniqueConstraint({ id: constraintDialog.id || createId(), tableId: props.tableId, name: constraintDialog.name, columnIds: constraintDialog.columnIds })
    result = project.execute(constraintDialog.id ? createUpdateUniqueConstraintCommand(createId(), constraintDialog.id, { name: constraint.name, columnIds: constraint.columnIds }) : createAddUniqueConstraintCommand(createId(), constraint))
  }
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '保存约束失败。')
    return
  }
  constraintDialog.visible = false
  ElMessage.success('约束已保存。')
}

async function deletePrimaryKey(id: Oid): Promise<void> {
  const confirmed = await confirmation.confirm({ title: '删除主键', message: '将删除该表主键，相关关系校验可能失效。此操作可撤销。', severity: 'warning', confirmText: '删除主键', cancelText: '取消' })
  if (confirmed) {
    project.execute(createDeletePrimaryKeyCommand(createId(), id))
  }
}

async function deleteIndex(id: Oid): Promise<void> {
  const confirmed = await confirmation.confirm({ title: '删除索引', message: '将删除该索引定义，此操作可撤销。', severity: 'warning', confirmText: '删除索引', cancelText: '取消' })
  if (confirmed) {
    project.execute(createDeleteIndexCommand(createId(), id))
  }
}

async function deleteUniqueConstraint(id: Oid): Promise<void> {
  const confirmed = await confirmation.confirm({ title: '删除唯一约束', message: '将删除该唯一约束，依赖它的外键可能变为无效。此操作可撤销。', severity: 'danger', confirmText: '删除约束', cancelText: '取消' })
  if (confirmed) {
    project.execute(createDeleteUniqueConstraintCommand(createId(), id))
  }
}

function editRelationship(foreignKeyId: Oid): void {
  selection.selectRelationship(foreignKeyId)
  diagramStore.setInspectorTab('properties')
}

async function deleteRelationship(foreignKeyId: Oid): Promise<void> {
  const fk = project.model?.foreignKeys.find((item) => item.id === foreignKeyId)
  if (!fk) {
    return
  }
  const confirmed = await confirmation.confirm({ title: '删除外键关系', message: `将删除外键 ${fk.name}，相关连线会同步消失。此操作可撤销。`, severity: 'warning', confirmText: '删除关系', cancelText: '取消' })
  if (!confirmed) {
    return
  }
  project.execute(createDeleteForeignKeyCommand(createId(), foreignKeyId))
  if (selection.selection.kind === 'relationship' && selection.selection.foreignKeyId === foreignKeyId) {
    selection.clear()
  }
}
</script>

<style scoped>
@import './inspector.css';
.sub-tabs { display: flex; flex-direction: column; min-height: 0; }
.field-actions { gap: var(--space-3); margin-bottom: var(--space-2); }
.field-table { display: flex; flex-direction: column; max-height: 280px; overflow: auto; border: 1px solid var(--border-color); border-radius: var(--radius-sm); }
.table-row { display: grid; grid-template-columns: 24px 1fr 1.2fr 1fr; gap: var(--space-1); align-items: center; padding: 4px var(--space-2); border-bottom: 1px solid var(--border-color); cursor: pointer; }
.header-row { position: sticky; top: 0; background: var(--app-bg); font-weight: 600; cursor: default; }
.drag-source { opacity: 0.5; }
.constraint-section { display: flex; flex-direction: column; gap: var(--space-1); padding-bottom: var(--space-2); border-bottom: 1px solid var(--border-color); }
.constraint-item { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); padding: 2px 0; font-size: 12px; }
</style>
