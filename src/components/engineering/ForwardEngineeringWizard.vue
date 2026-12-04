<template>
  <el-dialog v-model="visible" title="正向工程：生成 SQL" width="900px" class="engineering-dialog" @closed="onClosed">
    <el-steps :active="step" finish-status="success" align-center class="wizard-steps">
      <el-step title="数据库配置" />
      <el-step title="生成范围" />
      <el-step title="模型校验" />
      <el-step title="SQL 预览" />
    </el-steps>

    <div class="wizard-body">
      <template v-if="step === 0">
        <div class="step-title">选择本次生成的数据库方言</div>
        <el-form label-position="top">
          <el-form-item label="目标数据库方言">
            <el-select v-model="form.dialectId" style="width: 100%">
              <el-option v-for="dialect in dialects" :key="dialect.id" :label="dialect.label" :value="dialect.id" />
            </el-select>
          </el-form-item>
        </el-form>
        <div class="notice">默认取当前 PDM 的 {{ project.model?.databaseType ?? '-' }}；此处修改仅影响本次 SQL 生成，不会改变 PDM 模型默认类型。</div>
      </template>

      <template v-else-if="step === 1">
        <div class="step-title">选择生成范围与包含对象</div>
        <el-radio-group v-model="form.scope" class="scope-group">
          <el-radio value="all">全部表（{{ project.model?.tables.length ?? 0 }}）</el-radio>
          <el-radio value="selected">指定表</el-radio>
        </el-radio-group>
        <div v-if="form.scope === 'selected'" class="table-picker">
          <el-checkbox v-for="table in project.model?.tables ?? []" :key="table.id" v-model="form.selectedTableIds" :value="table.id">{{ table.name }}</el-checkbox>
          <div v-if="(project.model?.tables.length ?? 0) === 0" class="notice">当前模型尚无表对象。</div>
        </div>
        <div class="option-grid">
          <el-checkbox v-model="form.includePrimaryKeys">主键</el-checkbox>
          <el-checkbox v-model="form.includeForeignKeys">外键</el-checkbox>
          <el-checkbox v-model="form.includeIndexes">索引</el-checkbox>
          <el-checkbox v-model="form.includeUniqueConstraints">唯一约束</el-checkbox>
          <el-checkbox v-model="form.includeComments">表和字段注释</el-checkbox>
        </div>
      </template>

      <template v-else-if="step === 2">
        <div class="step-title">生成前模型校验</div>
        <div v-if="blockingIssues.length === 0 && warningIssues.length === 0" class="success-note">模型校验通过，可以继续生成 SQL。</div>
        <div v-if="blockingIssues.length > 0" class="error-note">存在 {{ blockingIssues.length }} 个阻断性错误，必须处理后才能生成 SQL。</div>
        <div v-if="warningIssues.length > 0" class="warning-note">存在 {{ warningIssues.length }} 个警告，查看详情后可继续生成。</div>
        <div class="issue-list">
          <div v-for="issue in validationIssues" :key="`${issue.code}-${issue.objectId}-${issue.message}`" class="issue-row">
            <span :class="issue.level === 'error' ? 'error-text' : issue.level === 'warning' ? 'warning-text' : 'text-secondary'">{{ issue.code }} · {{ issue.message }}</span>
            <el-button link size="small" @click="locateIssue(issue)">定位</el-button>
          </div>
        </div>
        <div v-if="warningIssues.length > 0" class="warning-ack">
          <el-checkbox v-model="warningsAcknowledged">我已查看警告详情，仍继续生成。</el-checkbox>
        </div>
      </template>

      <template v-else>
        <div class="step-title">SQL 预览（只读，绝不执行）</div>
        <div class="preview-toolbar">
          <span class="text-secondary">{{ result ? `${result.orderedTableIds.length} 张表 · ${result.dialectId}` : '尚未生成' }}</span>
          <el-button size="small" :loading="loading" @click="generateSql(true)">{{ result ? '重新生成' : '生成 SQL' }}</el-button>
          <el-button size="small" :disabled="!result" @click="copySql">复制</el-button>
          <el-button size="small" :disabled="!result" @click="exportSql">导出</el-button>
        </div>
        <div v-if="staleResult" class="warning-note">配置已变化，当前结果基于旧配置，请点击「重新生成」。</div>
        <div v-if="generationError" class="error-note">{{ generationError }}</div>
        <div v-if="result?.warnings.length" class="warning-note">生成提示：{{ result.warnings.join('；') }}</div>
        <pre v-if="result" class="sql-preview mono" v-html="highlightedSql"></pre>
        <div v-else class="empty-state mono">配置完成后点击「生成 SQL」预览，本向导不会执行任何 SQL。</div>
      </template>
    </div>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button v-if="step > 0" :disabled="loading" @click="step -= 1">上一步</el-button>
      <el-button v-if="step < 3" type="primary" :disabled="!canContinue" @click="nextStep">下一步</el-button>
      <el-button v-else type="primary" :disabled="!result || loading" @click="exportSql">导出 SQL</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { createDdlGenerationIssueReport } from '../../model/ddl'
import type { DdlGenerationOptions } from '../../model/ddl'
import { getDefaultDialectId, getSupportedDialects } from '../../model/dialects/registry'
import { validateModel } from '../../model/validation'
import type { DatabaseDialectId, Oid, ValidationIssue } from '../../model/types'
import { generateForwardEngineering } from '../../app/services/forward-engineering-service'
import { LocatorService } from '../../app/services/locator-service'
import { useDiagramStore } from '../../app/stores/diagram'
import { useEngineeringStore } from '../../app/stores/engineering'
import { useOperationLogStore } from '../../app/stores/operationLog'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'
import { useValidationStore } from '../../app/stores/validation'

const project = useProjectStore()
const diagramStore = useDiagramStore()
const engineering = useEngineeringStore()
const operationLog = useOperationLogStore()
const selection = useSelectionStore()
const validation = useValidationStore()
const locator = new LocatorService(() => project.diagrams)

const visible = computed({
  get: () => engineering.wizardVisible,
  set: (value) => { engineering.wizardVisible = value }
})

const dialects = getSupportedDialects()
const step = ref(0)
const loading = ref(false)
const generationError = ref('')
const warningsAcknowledged = ref(false)
const validationIssues = ref<ValidationIssue[]>([])
const form = reactive({
  dialectId: 'mysql8' as DatabaseDialectId,
  scope: 'all' as 'all' | 'selected',
  selectedTableIds: [] as Oid[],
  includePrimaryKeys: true,
  includeForeignKeys: true,
  includeIndexes: true,
  includeUniqueConstraints: true,
  includeComments: true
})

const blockingIssues = computed(() => validationIssues.value.filter((issue) => issue.level === 'error'))
const warningIssues = computed(() => validationIssues.value.filter((issue) => issue.level === 'warning'))

const activeSchemaName = computed(() => {
  const schemaId = diagramStore.activeDiagram?.schemaId
  return project.model?.schemas.find((schema) => schema.id === schemaId)?.name
})

const options = computed<DdlGenerationOptions>(() => ({
  dialectId: form.dialectId,
  schemaName: activeSchemaName.value,
  tableIds: form.scope === 'selected' ? [...form.selectedTableIds] : undefined,
  includePrimaryKeys: form.includePrimaryKeys,
  includeForeignKeys: form.includeForeignKeys,
  includeIndexes: form.includeIndexes,
  includeUniqueConstraints: form.includeUniqueConstraints,
  includeComments: form.includeComments
}))

/**
 * 配置指纹用于复用 DDL 结果，避免重复生成。
 */
const fingerprint = computed(() => JSON.stringify(options.value))
const result = computed(() => engineering.lastFingerprint === fingerprint.value ? engineering.lastResult : null)
const staleResult = computed(() => Boolean(engineering.lastResult && engineering.lastFingerprint !== fingerprint.value))
const canContinue = computed(() => {
  if (step.value === 0) {
    return Boolean(form.dialectId)
  }
  if (step.value === 1) {
    return form.scope === 'all' || form.selectedTableIds.length > 0
  }
  if (step.value === 2) {
    return blockingIssues.value.length === 0 && (warningIssues.value.length === 0 || warningsAcknowledged.value)
  }
  return Boolean(result.value)
})

const highlightedSql = computed(() => renderHighlightedSql(result.value?.sql ?? ''))

/**
 * SQL 预览按 HTML 转义，避免高亮渲染注入。
 */
function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function renderHighlightedSql(sql: string): string {
  return escapeHtml(sql).split('\n').map((line) => {
    if (line.trim().startsWith('--')) {
      return `<span class="sql-comment">${line}</span>`
    }
    const placeholders: string[] = []
    let output = line.replace(/('(?:''|[^'])*')/g, (match) => {
      placeholders.push(match)
      return `\u0000${placeholders.length - 1}\u0000`
    })
    output = output.replace(/\b(CREATE|TABLE|ALTER|ADD|CONSTRAINT|FOREIGN|KEY|PRIMARY|UNIQUE|INDEX|ON|DELETE|UPDATE|REFERENCES|NOT|NULL|COMMENT|IS|CASCADE|RESTRICT|DEFAULT|GENERATED|IDENTITY|AUTOINCREMENT)\b/g, '<span class="sql-keyword">$1</span>')
    output = output.replace(/\u0000(\d+)\u0000/g, (_match, index) => `<span class="sql-string">${placeholders[Number(index)]}</span>`)
    return output
  }).join('\n')
}

function resetWizard(): void {
  step.value = 0
  loading.value = false
  generationError.value = ''
  warningsAcknowledged.value = false
  form.dialectId = diagramStore.activeDiagram?.dialectId ?? project.model?.dialectId ?? getDefaultDialectId(project.model?.databaseType ?? 'mysql')
  form.scope = 'all'
  form.selectedTableIds = []
  form.includePrimaryKeys = true
  form.includeForeignKeys = true
  form.includeIndexes = true
  form.includeUniqueConstraints = true
  form.includeComments = true
  validationIssues.value = []
}

watch(() => engineering.wizardToken, (token) => {
  if (token > 0 && engineering.wizardVisible) {
    resetWizard()
  }
}, { immediate: true })

function runValidation(): void {
  validation.refreshModel(project.model!)
  validationIssues.value = [...validation.issues]
  warningsAcknowledged.value = false
}

async function locateIssue(issue: ValidationIssue): Promise<void> {
  const column = project.model?.columns.find((item) => item.id === issue.objectId)
  const foreignKey = project.model?.foreignKeys.find((item) => item.id === issue.objectId)
  const table = project.model?.tables.find((item) => item.id === issue.objectId)
    ?? (column ? project.model?.tables.find((item) => item.id === column.tableId) : undefined)
    ?? (foreignKey ? project.model?.tables.find((item) => item.id === foreignKey.sourceTableId) : undefined)
  if (!table) {
    ElMessage.warning('该问题没有可直接定位的画布对象。')
    return
  }
  const locate = column
    ? locator.locateColumn(diagramStore.activeDiagramId, table.id, column.id, issue)
    : locator.locateTable(diagramStore.activeDiagramId, table.id, issue)
  if (locate.kind === 'switch-required') {
    try {
      await ElMessageBox.confirm(locate.message, '跨图定位', { confirmButtonText: '切换', cancelButtonText: '取消', type: 'warning' })
      diagramStore.openDiagram(locate.candidateDiagramIds[0])
    } catch {
      return
    }
  } else if (locate.kind === 'not-found') {
    ElMessage.warning(locate.message)
    return
  }
  if (column) {
    selection.selectColumn(table.id, column.id)
  } else {
    selection.selectTable(table.id)
  }
  diagramStore.setInspectorTab('properties')
}

/**
 * 生成只输出 SQL；失败不保留半截结果，导出不执行任何语句。
 */
async function generateSql(force = false): Promise<void> {
  if (!project.model) {
    return
  }
  if (!force && result.value) {
    return
  }
  loading.value = true
  generationError.value = ''
  await new Promise((resolve) => setTimeout(resolve, 0))
  const generated = generateForwardEngineering(project.model, options.value, operationLog)
  if (generated.success && generated.result) {
    engineering.setResult(generated.result, fingerprint.value)
    validationIssues.value = generated.issues
  } else {
    generationError.value = generated.message ?? '生成失败，请检查模型。'
    engineering.clearResult()
  }
  loading.value = false
}

async function nextStep(): Promise<void> {
  if (step.value === 1) {
    runValidation()
  }
  if (step.value === 2) {
    const { blocking } = createDdlGenerationIssueReport(validationIssues.value)
    if (blocking.length > 0) {
      ElMessage.warning('存在阻断性错误，无法进入 SQL 预览。')
      return
    }
    await generateSql()
  }
  step.value += 1
}

async function copySql(): Promise<void> {
  if (!result.value) {
    return
  }
  try {
    await navigator.clipboard.writeText(result.value.sql)
    ElMessage.success('SQL 已复制到剪贴板')
  } catch {
    ElMessage.warning('复制失败，请手动选择 SQL 文本复制。')
  }
}

function exportSql(): void {
  if (!result.value) {
    return
  }
  const blob = new Blob([result.value.sql], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${project.model?.name ?? 'easydm'}_${result.value.dialect}.sql`
  anchor.click()
  URL.revokeObjectURL(url)
  operationLog.appendMessage('engineering', 'export', '导出 SQL', `已导出 ${result.value.dialect} SQL 文件；未执行 SQL。`)
  ElMessage.success('SQL 文件已导出，未执行 SQL。')
}

function onClosed(): void {
  loading.value = false
}
</script>

<style scoped>
.wizard-steps { margin-bottom: var(--space-3); }
.wizard-body { min-height: 340px; }
.step-title { font-weight: 600; margin-bottom: var(--space-2); }
.notice { color: var(--text-secondary); font-size: 12px; line-height: 1.6; padding: var(--space-2); border-radius: var(--radius-sm); background: var(--app-bg); }
.scope-group { display: flex; gap: var(--space-3); }
.table-picker { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-1); padding: var(--space-2) 0; }
.option-grid { display: flex; flex-wrap: wrap; gap: var(--space-3); padding-top: var(--space-2); border-top: 1px solid var(--border-color); }
.success-note, .error-note, .warning-note { margin-bottom: var(--space-2); font-size: 12px; line-height: 1.6; }
.success-note { color: var(--primary-color); }
.error-note { color: var(--error-color); }
.warning-note { color: var(--warning-color); }
.issue-list { display: flex; flex-direction: column; gap: var(--space-1); max-height: 180px; overflow: auto; }
.issue-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); font-size: 12px; }
.warning-ack { margin-top: var(--space-2); }
.preview-toolbar { display: flex; align-items: center; gap: var(--space-1); margin-bottom: var(--space-2); }
.sql-preview { max-height: 320px; overflow: auto; margin: 0; padding: var(--space-3); border: 1px solid var(--border-color); border-radius: var(--radius-md); background: var(--code-bg, var(--app-bg)); font-size: 12px; line-height: 1.6; white-space: pre; }
:deep(.sql-keyword) { color: var(--sql-keyword); font-weight: 600; }
:deep(.sql-string) { color: var(--sql-string); }
:deep(.sql-comment) { color: var(--sql-comment); }
</style>
