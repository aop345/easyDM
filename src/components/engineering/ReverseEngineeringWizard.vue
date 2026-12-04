<template>
  <el-dialog v-model="visible" title="逆向工程：从数据库导入模型" width="960px" class="reverse-dialog" @closed="onClosed">
    <el-steps :active="step" finish-status="success" align-center class="wizard-steps">
      <el-step title="连接配置" />
      <el-step title="对象选择" />
      <el-step title="导入预览" />
      <el-step title="导入完成" />
    </el-steps>

    <div v-loading="busy" class="wizard-body">
      <template v-if="step === 0">
        <div class="step-title">选择方言并连接真实数据库</div>
        <div class="saved-row">
          <el-select :model-value="activeConnectionId" placeholder="使用已有连接（可选）" clearable style="width: 320px" @change="applySavedConnection">
            <el-option v-for="connection in reverse.connections" :key="connection.id" :label="connection.name" :value="connection.id" />
          </el-select>
          <el-button size="small" @click="saveConnection">{{ t('wizard.saveConnection') }}</el-button>
        </div>
        <el-form label-position="top" class="connection-form">
          <el-form-item label="连接名称"><el-input v-model="form.name" /></el-form-item>
          <el-form-item label="数据库类型">
            <el-select v-model="form.dialectId" style="width: 100%">
              <el-option v-for="dialect in dialects" :key="dialect.id" :label="dialect.label" :value="dialect.id" />
            </el-select>
          </el-form-item>
          <template v-if="isSqlite">
            <el-form-item :label="t('wizard.sqliteFile')">
              <div class="inline-row">
                <el-input v-model="form.filePath" :placeholder="t('wizard.sqliteFilePlaceholder')" />
                <el-button @click="chooseSqliteFile">{{ t('wizard.chooseFile') }}</el-button>
              </div>
            </el-form-item>
          </template>
          <template v-else>
            <el-form-item label="主机"><el-input v-model="form.host" /></el-form-item>
            <el-form-item label="端口"><el-input-number v-model="form.port" :min="1" :max="65535" /></el-form-item>
            <el-form-item label="数据库名"><el-input v-model="form.database" /></el-form-item>
            <el-form-item label="连接超时（秒）"><el-input-number v-model="form.timeoutSeconds" :min="1" :max="300" /></el-form-item>
            <el-form-item label="用户名"><el-input v-model="form.username" /></el-form-item>
            <el-form-item label="密码"><el-input v-model="password" type="password" show-password autocomplete="off" /></el-form-item>
            <el-form-item label="SSL">
              <el-switch v-model="form.ssl" />
            </el-form-item>
          </template>
        </el-form>
        <div class="notice">{{ credentialNote }}</div>
        <div v-if="testResult" :class="testResult.success ? 'success-note' : 'error-note'">
          {{ testResult.message }}
          <span v-if="testResult.latencyMs !== undefined" class="text-secondary">{{ t('wizard.latency', { ms: testResult.latencyMs }) }}</span>
        </div>
        <div class="step-actions">
          <el-button :loading="busy" @click="testConnection">{{ t('wizard.testConnection') }}</el-button>
        </div>
      </template>

      <template v-else-if="step === 1">
        <div class="step-title">选择 Database / Schema 与表</div>
        <div class="search-row">
          <el-input v-model="tableSearch" placeholder="搜索表名" clearable style="width: 280px" />
          <el-button size="small" @click="selectAllVisible(true)">全选可见</el-button>
          <el-button size="small" @click="selectAllVisible(false)">取消全选</el-button>
          <span class="text-secondary">已选 {{ selectedTableCount }} 张表</span>
        </div>
        <div class="schema-list">
          <div v-for="schema in filteredSchemas" :key="schema.name" class="schema-block">
            <div class="schema-name">{{ schema.name }}（{{ schema.tables.length }}）</div>
            <el-checkbox-group v-model="selectedTables[schema.name]" class="table-grid">
              <el-checkbox v-for="table in schema.tables" :key="table.name" :value="table.name">{{ table.name }}</el-checkbox>
            </el-checkbox-group>
            <div v-if="schema.tables.length === 0" class="text-secondary">没有匹配的表。</div>
          </div>
          <div v-if="filteredSchemas.length === 0" class="empty-state">未读取到可用 Schema，请返回检查连接配置。</div>
        </div>
        <div v-if="inspection?.warnings.length" class="warning-note">元数据警告：{{ inspection.warnings.join('；') }}</div>
        <div v-if="inspection?.unsupportedFeatures.length" class="warning-note">不支持特性：{{ inspection.unsupportedFeatures.join('；') }}</div>
      </template>

      <template v-else-if="step === 2">
        <div class="step-title">导入预览与校验</div>
        <div v-if="previewError" class="error-note">{{ previewError }}</div>
        <div v-if="preview?.result" class="stats-grid">
          <div>表：<b>{{ preview.result.stats.tables }}</b></div>
          <div>字段：<b>{{ preview.result.stats.columns }}</b></div>
          <div>主键：<b>{{ preview.result.stats.primaryKeys }}</b></div>
          <div>外键：<b>{{ preview.result.stats.foreignKeys }}</b></div>
          <div>索引：<b>{{ preview.result.stats.indexes }}</b></div>
        </div>
        <div v-if="preview?.result?.warnings.length" class="warning-note">类型转换与元数据警告：{{ preview.result?.warnings.join('；') }}</div>
        <div v-if="preview?.issues.length" class="issue-list">
          <div v-for="issue in preview.issues" :key="`${issue.code}-${issue.objectId}-${issue.message}`" class="issue-row">
            <span class="text-secondary">{{ issue.level }} · {{ issue.message }}</span>
          </div>
        </div>
        <div class="structure-list">
          <div v-for="table in selectedTableMetadata" :key="table.name" class="structure-item">
            <button type="button" class="link-button" @click="toggleStructure(table.name)">{{ table.name }}</button>
            <span class="text-secondary">{{ table.columns.length }} 字段 · {{ table.primaryKeys.length }} 主键 · {{ table.foreignKeys.length }} 外键 · {{ table.indexes.length }} 索引</span>
            <div v-if="expandedTables.includes(table.name)" class="field-list">
              <div v-for="column in table.columns" :key="column.name" class="field-row">
                <span>{{ column.name }}</span>
                <span class="mono">{{ column.nativeType }}</span>
                <span class="text-secondary">{{ column.nullable ? 'NULL' : 'NOT NULL' }}</span>
                <span v-if="column.comment" class="text-secondary">{{ column.comment }}</span>
              </div>
            </div>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="step-title">导入完成</div>
        <div v-if="saveMessage" class="success-note">{{ saveMessage }}</div>
        <div class="notice">{{ t('wizard.importModeNotice') }}</div>
        <el-form label-position="top" class="model-name-form">
          <el-form-item :label="t('wizard.newDiagramName')"><el-input v-model="diagramName" /></el-form-item>
        </el-form>
        <div class="step-actions">
          <el-button type="primary" :disabled="!preview?.success" @click="importIntoCurrentProject">{{ t('wizard.importIntoCurrent') }}</el-button>
          <el-button :disabled="!preview?.success" @click="saveProject">{{ t('wizard.saveAsNewProject') }}</el-button>
        </div>
      </template>
    </div>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button v-if="step > 0" :disabled="busy" @click="step -= 1">上一步</el-button>
      <el-button v-if="step < 3" type="primary" :disabled="busy || !canContinue" @click="nextStep">下一步</el-button>
      <el-button v-else @click="visible = false">完成</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createImportReverseTablesCommand } from '../../app/command'
import { useI18n } from '../../app/i18n'
import { getCredential } from '../../app/services/credential-store'
import { credentialStorageNote, saveConnectionProfile } from '../../app/services/connection-profile-service'
import { chooseDatabaseFilePath } from '../../app/services/project-runtime'
import { buildReverseImportPreview, inspectDatabaseSchema, saveImportedProject, testDatabaseConnection } from '../../app/services/reverse-engineering-service'
import type { DatabaseConnectionConfig, DatabaseTestResult, SchemaInspectionResult, TableMetadata } from '../../model/reverse-engineering'
import { DEFAULT_CONNECTION_PORTS } from '../../model/constants'
import { createId } from '../../model/factory'
import { getDatabaseDialect, getDefaultDialectId, getSupportedDialects } from '../../model/dialects/registry'
import type { DatabaseDialectId } from '../../model/types'
import { useDiagramStore } from '../../app/stores/diagram'
import { useOperationLogStore } from '../../app/stores/operationLog'
import { useProjectStore } from '../../app/stores/project'
import { useReverseEngineeringStore } from '../../app/stores/reverseEngineering'

const { t } = useI18n()
const project = useProjectStore()
const diagramStore = useDiagramStore()
const reverse = useReverseEngineeringStore()
const operationLog = useOperationLogStore()

const visible = computed({
  get: () => reverse.wizardVisible,
  set: (value) => { reverse.wizardVisible = value }
})

const step = ref(0)
const busy = ref(false)
const password = ref('')
const activeConnectionId = ref('')
const testResult = ref<DatabaseTestResult | null>(null)
const inspection = ref<SchemaInspectionResult | null>(null)
const selectedTables = reactive<Record<string, string[]>>({})
const tableSearch = ref('')
const modelName = ref(t('wizard.defaultModelName'))
const diagramName = ref(t('wizard.defaultDiagramName', { name: t('wizard.defaultModelName') }))
const expandedTables = ref<string[]>([])
const previewError = ref('')
const saveMessage = ref('')
const saved = ref(false)
const credentialNote = credentialStorageNote()
const dialects = getSupportedDialects()

const form = reactive({
  id: '',
  name: 'MySQL 连接',
  dialectId: 'mysql8' as DatabaseDialectId,
  host: '127.0.0.1',
  port: DEFAULT_CONNECTION_PORTS.mysql8,
  database: '',
  username: '',
  ssl: false,
  timeoutSeconds: 15,
  filePath: ''
})

const isSqlite = computed(() => form.dialectId === 'sqlite')

watch(() => form.dialectId, (dialectId) => {
  if (dialectId !== 'sqlite') {
    form.port = DEFAULT_CONNECTION_PORTS[dialectId]
  }
})

const preview = computed(() => reverse.lastPreview)
const filteredSchemas = computed(() => {
  const keyword = tableSearch.value.trim().toLowerCase()
  return (inspection.value?.schemas ?? []).map((schema) => ({
    ...schema,
    tables: schema.tables.filter((table) => table.name.toLowerCase().includes(keyword))
  }))
})
const selectedTableCount = computed(() => Object.values(selectedTables).reduce((sum, ids) => sum + ids.length, 0))
const selectedTableMetadata = computed<TableMetadata[]>(() => {
  return (inspection.value?.schemas ?? []).flatMap((schema) => schema.tables.filter((table) => (selectedTables[schema.name] ?? []).includes(table.name)))
})
const canContinue = computed(() => {
  if (step.value === 0) {
    return Boolean(testResult.value?.success)
  }
  if (step.value === 1) {
    return selectedTableCount.value > 0
  }
  if (step.value === 2) {
    return Boolean(preview.value?.success)
  }
  return true
})

function buildConfig(): DatabaseConnectionConfig {
  return {
    id: form.id || createId(),
    name: form.name,
    databaseType: getDatabaseDialect(form.dialectId).family,
    dialectId: form.dialectId,
    host: form.host,
    port: form.port,
    database: form.database,
    username: form.username,
    credentialRef: activeConnectionId.value ? reverse.connections.find((item) => item.id === activeConnectionId.value)?.credentialRef ?? '' : '',
    ssl: form.ssl,
    timeoutSeconds: form.timeoutSeconds,
    filePath: isSqlite.value ? form.filePath || undefined : undefined
  }
}

function resetWizard(): void {
  step.value = 0
  password.value = ''
  activeConnectionId.value = ''
  testResult.value = null
  inspection.value = null
  Object.keys(selectedTables).forEach((key) => delete selectedTables[key])
  tableSearch.value = ''
  form.filePath = ''
  form.dialectId = project.model?.dialectId ?? 'mysql8'
  form.port = DEFAULT_CONNECTION_PORTS[form.dialectId]
  modelName.value = t('wizard.defaultModelName')
  diagramName.value = t('wizard.defaultDiagramName', { name: t('wizard.defaultModelName') })
  expandedTables.value = []
  previewError.value = ''
  saveMessage.value = ''
  saved.value = false
  reverse.clearPreview()
  reverse.refreshConnections()
}

watch(() => reverse.wizardToken, (token) => {
  if (token > 0 && reverse.wizardVisible) {
    resetWizard()
    if (reverse.preselectedConnectionId) {
      void applySavedConnection(reverse.preselectedConnectionId)
    }
  }
}, { immediate: true })

async function applySavedConnection(id: string): Promise<void> {
  activeConnectionId.value = id
  const config = reverse.connections.find((item) => item.id === id)
  if (!config) {
    return
  }
  Object.assign(form, {
    id: config.id,
    name: config.name,
    dialectId: config.dialectId ?? getDefaultDialectId(config.databaseType),
    host: config.host,
    port: config.port,
    database: config.database,
    username: config.username,
    ssl: config.ssl,
    timeoutSeconds: config.timeoutSeconds,
    filePath: config.filePath ?? ''
  })
  if (config.credentialRef) {
    password.value = (await getCredential(config.credentialRef)) ?? ''
  }
  testResult.value = null
  inspection.value = null
}

async function chooseSqliteFile(): Promise<void> {
  const filePath = await chooseDatabaseFilePath()
  if (!filePath) return
  form.filePath = filePath
  testResult.value = null
}

async function saveConnection(): Promise<void> {
  const config = buildConfig()
  if (!isSqlite.value && !password.value) {
    ElMessage.warning(t('wizard.connectionPasswordRequired'))
    return
  }
  const savedConfig = await saveConnectionProfile(config, isSqlite.value ? '' : password.value)
  activeConnectionId.value = savedConfig.id
  reverse.refreshConnections()
  ElMessage.success(t('wizard.connectionSaved'))
}

async function testConnection(): Promise<void> {
  busy.value = true
  testResult.value = await testDatabaseConnection(buildConfig(), password.value)
  busy.value = false
  if (testResult.value.success) {
    ElMessage.success(t('wizard.connectionSuccess'))
  } else {
    ElMessage.warning(t('wizard.connectionFailed'))
  }
}

async function inspectSchemas(): Promise<void> {
  busy.value = true
  try {
    inspection.value = await inspectDatabaseSchema(buildConfig(), password.value)
    inspection.value.schemas.forEach((schema) => {
      selectedTables[schema.name] = []
    })
  } catch (error) {
    ElMessage.warning(error instanceof Error ? error.message : '元数据读取失败，请检查连接与权限。')
  } finally {
    busy.value = false
  }
}

function selectAllVisible(checked: boolean): void {
  filteredSchemas.value.forEach((schema) => {
    selectedTables[schema.name] = checked ? schema.tables.map((table) => table.name) : []
  })
}

function toggleStructure(tableName: string): void {
  expandedTables.value = expandedTables.value.includes(tableName)
    ? expandedTables.value.filter((name) => name !== tableName)
    : [...expandedTables.value, tableName]
}

function buildPreview(): void {
  if (!inspection.value) {
    return
  }
  const name = modelName.value.trim() || t('wizard.defaultModelName')
  const result = buildReverseImportPreview(inspection.value, selectedTables, name, form.dialectId, operationLog)
  reverse.setPreview(result)
  previewError.value = result.message ?? ''
  if (result.success) {
    diagramName.value = t('wizard.defaultDiagramName', { name })
  }
}

async function nextStep(): Promise<void> {
  if (step.value === 0) {
    await inspectSchemas()
    if (!inspection.value) {
      return
    }
  }
  if (step.value === 1) {
    buildPreview()
    if (!preview.value?.success) {
      return
    }
  }
  step.value += 1
}

function saveProject(): void {
  if (!preview.value) {
    return
  }
  const result = saveImportedProject(preview.value, modelName.value.trim() || t('wizard.defaultModelName'), operationLog)
  if (result.success) {
    saved.value = true
    saveMessage.value = result.message
    ElMessage.success(result.message)
  } else {
    ElMessage.warning(result.message)
  }
}

function importIntoCurrentProject(): void {
  const document = preview.value?.document
  if (!document || !project.model) {
    ElMessage.warning(t('wizard.noOpenProject'))
    return
  }
  const name = diagramName.value.trim() || t('wizard.defaultDiagramName', { name: modelName.value.trim() || t('wizard.defaultModelName') })
  const result = project.execute(createImportReverseTablesCommand(createId(), document.model, name))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? t('wizard.importIntoCurrentFailed'))
    return
  }
  const created = result.snapshot.diagrams[result.snapshot.diagrams.length - 1]
  if (created) {
    diagramStore.openDiagram(created.id)
  }
  const count = preview.value?.result?.stats.tables ?? document.model.tables.length
  const message = t('wizard.importIntoCurrentSuccess', { count, diagram: name })
  operationLog.appendMessage('engineering', 'reverseEngineering', t('action.reverseEngineering'), message)
  ElMessage.success(message)
  visible.value = false
}

function onClosed(): void {
  busy.value = false
}
</script>

<style scoped>
.wizard-steps { margin-bottom: var(--space-3); }
.wizard-body { min-height: 380px; }
.step-title { font-weight: 600; margin-bottom: var(--space-2); }
.saved-row, .search-row, .step-actions, .inline-row { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-2); }
.connection-form { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 var(--space-2); }
.model-name-form { max-width: 420px; }
.notice, .success-note, .error-note, .warning-note { font-size: 12px; line-height: 1.6; margin: var(--space-2) 0; }
.notice { color: var(--text-secondary); }
.success-note { color: var(--primary-color); }
.error-note { color: var(--error-color); }
.warning-note { color: var(--warning-color); }
.schema-list { max-height: 260px; overflow: auto; display: flex; flex-direction: column; gap: var(--space-2); }
.schema-block { border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: var(--space-2); }
.schema-name { font-weight: 600; margin-bottom: var(--space-1); }
.table-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-1); }
.stats-grid { display: flex; gap: var(--space-4); flex-wrap: wrap; padding: var(--space-2); border-radius: var(--radius-sm); background: var(--app-bg); }
.issue-list, .structure-list { max-height: 180px; overflow: auto; display: flex; flex-direction: column; gap: var(--space-1); }
.issue-row, .structure-item { font-size: 12px; }
.field-list { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--space-1); margin-top: var(--space-1); }
.field-row { display: flex; gap: var(--space-2); font-size: 11px; }
</style>
