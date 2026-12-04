<template>
  <el-dialog v-model="visible" :title="t('export.sql.title')" width="560px">
    <div class="export-hint">{{ t('export.sql.selectHint') }}</div>
    <el-tree ref="treeRef" :data="treeData" show-checkbox node-key="id" default-expand-all class="export-tree" />
    <div class="fk-option">
      <el-switch v-model="includeForeignKeys" />
      <span>{{ t('export.sql.includeForeignKeys') }}</span>
    </div>
    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="busy" @click="exportSql">{{ t('common.export') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage, type ElTree } from 'element-plus'
import { generateDDL } from '../../model/ddl'
import { getDefaultDialectId } from '../../model/dialects/registry'
import { useI18n } from '../../app/i18n'
import { downloadBlob, fileTimestamp, projectBaseName } from '../../app/services/download'
import { useDiagramStore } from '../../app/stores/diagram'
import { useExportStore } from '../../app/stores/export'
import { useOperationLogStore } from '../../app/stores/operationLog'
import { useProjectStore } from '../../app/stores/project'

const { t } = useI18n()
const project = useProjectStore()
const diagramStore = useDiagramStore()
const exportStore = useExportStore()
const operationLog = useOperationLogStore()
const treeRef = ref<InstanceType<typeof ElTree> | null>(null)
const includeForeignKeys = ref(true)
const busy = ref(false)

const visible = computed({
  get: () => exportStore.sqlDialogVisible,
  set: (value: boolean) => { exportStore.sqlDialogVisible = value }
})

const treeData = computed(() => project.diagrams.map((diagram) => ({
  id: `diagram:${diagram.id}`,
  label: diagram.name,
  children: diagram.tableIds
    .map((tableId) => project.model?.tables.find((table) => table.id === tableId))
    .filter((table) => Boolean(table))
    .map((table) => ({ id: `table:${table!.id}`, label: table!.name }))
})))

function exportSql(): void {
  const checked = treeRef.value?.getCheckedKeys(true) ?? []
  const tableIds = checked.filter((key) => typeof key === 'string' && key.startsWith('table:')).map((key) => String(key).slice(6))
  if (tableIds.length === 0 || !project.model) {
    ElMessage.warning(t('export.sql.noTables'))
    return
  }
  busy.value = true
  try {
    const activeDiagram = diagramStore.activeDiagram
    const result = generateDDL(project.model, {
      dialectId: activeDiagram?.dialectId ?? project.model.dialectId ?? getDefaultDialectId(project.model.databaseType),
      schemaName: project.model.schemas.find((schema) => schema.id === activeDiagram?.schemaId)?.name,
      tableIds,
      includePrimaryKeys: true,
      includeForeignKeys: includeForeignKeys.value,
      includeIndexes: true,
      includeUniqueConstraints: true,
      includeComments: true
    })
    const fileName = `${projectBaseName(project.currentPath, project.model.name)}_${fileTimestamp()}.sql`
    downloadBlob(new Blob([result.sql], { type: 'text/plain;charset=utf-8' }), fileName)
    operationLog.appendMessage('engineering', 'export', '导出 SQL', `已导出 ${tableIds.length} 张表，外键约束：${includeForeignKeys.value ? '是' : '否'}`)
    ElMessage.success(t('export.sql.success'))
    visible.value = false
  } catch (error) {
    ElMessage.warning(error instanceof Error ? error.message : String(error))
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.export-hint { color: var(--text-secondary); font-size: var(--font-small); margin-bottom: var(--space-2); }
.export-tree { border: 1px solid var(--border-color); border-radius: var(--radius-sm); max-height: 320px; overflow: auto; padding: var(--space-1); }
.fk-option { display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-2); }
</style>
