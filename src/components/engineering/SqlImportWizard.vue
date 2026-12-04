<template>
  <el-dialog v-model="visible" :title="t('sqlImport.title')" width="760px" class="engineering-dialog" @closed="onClosed">
    <el-steps :active="step" finish-status="success" align-center class="wizard-steps">
      <el-step :title="t('sqlImport.stepFile')" />
      <el-step :title="t('sqlImport.stepPreview')" />
      <el-step :title="t('sqlImport.stepDone')" />
    </el-steps>

    <div class="wizard-body">
      <template v-if="step === 0">
        <el-form label-position="top">
          <el-form-item :label="t('sqlImport.file')">
            <el-upload :auto-upload="false" :show-file-list="false" accept=".sql,text/plain" @change="onFileChange">
              <el-button type="primary">{{ t('sqlImport.chooseFile') }}</el-button>
            </el-upload>
            <span v-if="fileName" class="file-name">{{ fileName }}</span>
          </el-form-item>
          <el-form-item :label="t('sqlImport.diagram')">
            <el-select v-model="diagramId" style="width: 100%">
              <el-option v-for="diagram in project.diagrams" :key="diagram.id" :label="diagram.name" :value="diagram.id" />
            </el-select>
          </el-form-item>
          <el-form-item :label="t('sqlImport.dialect')">
            <el-select v-model="dialectId" style="width: 100%">
              <el-option v-for="dialect in dialects" :key="dialect.id" :label="dialect.label" :value="dialect.id" />
            </el-select>
          </el-form-item>
        </el-form>
        <div v-if="parseError" class="error-note">{{ parseError }}</div>
      </template>

      <template v-else-if="step === 1">
        <div class="step-title">{{ t('sqlImport.previewTitle') }}</div>
        <div class="summary">
          <span>{{ t('sqlImport.tableCount', { count: preview.tables.length }) }}</span>
          <span>{{ t('sqlImport.columnCount', { count: preview.columns }) }}</span>
          <span>{{ t('sqlImport.pkCount', { count: preview.primaryKeys }) }}</span>
          <span>{{ t('sqlImport.fkCount', { count: preview.foreignKeys }) }}</span>
        </div>
        <div class="table-list">
          <div v-for="table in preview.tables" :key="table.name" class="table-row">
            <span class="mono">{{ table.name }}</span>
            <span class="text-secondary">{{ table.columnCount }}</span>
          </div>
        </div>
        <div v-for="warning in preview.warnings" :key="warning" class="warning-note">{{ warning }}</div>
        <div v-for="feature in preview.unsupported" :key="feature" class="warning-note">{{ feature }}</div>
        <div v-if="preview.tables.length === 0" class="empty-state">{{ t('sqlImport.empty') }}</div>
      </template>

      <template v-else>
        <div class="success-note">{{ t('sqlImport.success', { count: importedCount }) }}</div>
      </template>
    </div>

    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button v-if="step === 1" @click="step = 0">{{ t('common.previous') }}</el-button>
      <el-button v-if="step === 0" type="primary" :disabled="!canParse" @click="parse">{{ t('common.next') }}</el-button>
      <el-button v-else-if="step === 1" type="primary" :disabled="!canImport || importing" :loading="importing" @click="importTables">{{ t('sqlImport.import') }}</el-button>
      <el-button v-else type="primary" @click="visible = false">{{ t('common.close') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createImportSqlTablesCommand } from '../../app/command'
import { createId } from '../../model/factory'
import { useI18n } from '../../app/i18n'
import { buildImportedProject } from '../../model/reverse-engineering'
import { getDatabaseDialect } from '../../model/dialect'
import { getDefaultDialectId, getSupportedDialects } from '../../model/dialects/registry'
import { parseSqlDdl } from '../../model/sql-import'
import type { SqlImportResult } from '../../model/sql-import'
import type { DatabaseDialectId, Oid } from '../../model/types'
import { useDiagramStore } from '../../app/stores/diagram'
import { useOperationLogStore } from '../../app/stores/operationLog'
import { useProjectStore } from '../../app/stores/project'
import { useSqlImportStore } from '../../app/stores/sqlImport'

const { t } = useI18n()
const project = useProjectStore()
const diagramStore = useDiagramStore()
const sqlImport = useSqlImportStore()
const operationLog = useOperationLogStore()
const dialects = getSupportedDialects()
const step = ref(0)
const fileName = ref('')
const diagramId = ref<Oid>('')
const dialectId = ref<DatabaseDialectId>(getDefaultDialectId('mysql'))
const parseError = ref('')
const importing = ref(false)
const importedCount = ref(0)
const sqlText = ref('')
const parseResult = ref<SqlImportResult | null>(null)
const importedModel = reactive({ value: null as ReturnType<typeof buildImportedProject>['document']['model'] | null })

const visible = computed({
  get: () => sqlImport.wizardVisible,
  set: (value: boolean) => { sqlImport.wizardVisible = value }
})

const preview = computed(() => {
  const result = parseResult.value
  const tables = result?.schemas[0]?.tables ?? []
  return {
    tables: tables.map((table) => ({ name: table.name, columnCount: table.columns.length })),
    columns: tables.reduce((sum, table) => sum + table.columns.length, 0),
    primaryKeys: tables.reduce((sum, table) => sum + table.primaryKeys.length, 0),
    foreignKeys: tables.reduce((sum, table) => sum + table.foreignKeys.length, 0),
    warnings: result?.warnings ?? [],
    unsupported: result?.unsupportedFeatures ?? []
  }
})

const canParse = computed(() => Boolean(sqlText.value && diagramId.value))
const canImport = computed(() => preview.value.tables.length > 0)

function onFileChange(file: unknown): void {
  const raw = (file as { raw?: File } | null)?.raw
  if (!raw) {
    return
  }
  fileName.value = raw.name
  void raw.text().then((text) => {
    sqlText.value = text
    parseError.value = ''
  })
}

function parse(): void {
  try {
    const result = parseSqlDdl(sqlText.value)
    parseResult.value = result
    if (result.warnings.length > 0 && result.schemas[0].tables.length === 0) {
      parseError.value = result.warnings.join('；')
      return
    }
    const built = buildImportedProject({
      modelName: fileName.value.replace(/\.sql$/i, ''),
      databaseType: getDatabaseDialect(dialectId.value).family,
      dialectId: dialectId.value,
      schemas: result.schemas,
      warnings: result.warnings,
      unsupportedFeatures: result.unsupportedFeatures
    })
    importedModel.value = built.document.model
    step.value = 1
  } catch (error) {
    parseError.value = error instanceof Error ? error.message : String(error)
  }
}

function importTables(): void {
  if (!importedModel.value || !diagramId.value) {
    return
  }
  importing.value = true
  try {
    const result = project.execute(createImportSqlTablesCommand(createId(), diagramId.value, importedModel.value))
    if (!result?.success) {
      ElMessage.warning(result?.issues[0]?.message ?? t('sqlImport.failed'))
      return
    }
    importedCount.value = preview.value.tables.length
    operationLog.appendMessage('engineering', 'import', t('action.importSql'), t('sqlImport.logMessage', { count: importedCount.value }))
    step.value = 2
    ElMessage.success(t('sqlImport.success', { count: importedCount.value }))
  } finally {
    importing.value = false
  }
}

function reset(): void {
  step.value = 0
  fileName.value = ''
  diagramId.value = diagramStore.activeDiagramId ?? project.diagrams[0]?.id ?? ''
  dialectId.value = project.model?.dialectId ?? getDefaultDialectId('mysql')
  parseError.value = ''
  sqlText.value = ''
  parseResult.value = null
  importedModel.value = null
  importedCount.value = 0
}

function onClosed(): void {
  reset()
}

watch(() => sqlImport.wizardToken, () => { if (visible.value) { reset() } }, { immediate: true })
watch(() => sqlImport.wizardVisible, (value) => { if (value) { reset() } })
</script>

<style scoped>
.wizard-body { min-height: 320px; }
.step-title { font-weight: 600; margin-bottom: var(--space-2); }
.file-name { margin-left: var(--space-2); color: var(--text-secondary); }
.summary { display: flex; gap: var(--space-3); margin-bottom: var(--space-2); color: var(--text-secondary); }
.table-list { max-height: 240px; overflow: auto; border: 1px solid var(--border-color); border-radius: var(--radius-sm); }
.table-row { display: flex; justify-content: space-between; padding: var(--space-1) var(--space-2); border-bottom: 1px solid var(--border-color); }
.table-row:last-child { border-bottom: 0; }
.error-note, .warning-note, .success-note { font-size: 12px; line-height: 1.6; margin-top: var(--space-1); }
.error-note { color: var(--error-color); }
.warning-note { color: var(--warning-color); }
.success-note { color: var(--success-color); }
.empty-state { padding: var(--space-4); text-align: center; color: var(--text-secondary); }
</style>
