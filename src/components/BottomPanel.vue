<template>
  <div class="panel-with-close">
    <el-tabs v-model="tab" class="bottom-tabs">
      <el-tab-pane name="problems">
        <template #label><span class="tab-label">{{ t('tab.problems') }} ({{ validation.errorCount + validation.warningCount }})</span></template>
        <div v-if="groupedIssues.length === 0" class="empty-wrap">
          <UiEmptyState compact :description="t('empty.noIssues')" />
        </div>
        <div v-for="group in groupedIssues" :key="group.level" class="issue-group">
          <div class="group-title" :class="group.level">{{ group.title }}</div>
          <div v-for="issue in group.issues" :key="issueKey(issue)" class="issue-row">
            <span class="issue-level" :class="issue.level">{{ issue.level.toUpperCase() }}</span>
            <span class="issue-object">{{ issueName(issue) }}</span>
            <span class="issue-message">{{ issue.message }}</span>
            <span class="issue-path mono">{{ issue.path ?? issue.objectType }}</span>
            <el-button link size="small" :disabled="!locatable(issue)" @click="locateIssue(issue)">定位</el-button>
          </div>
        </div>
      </el-tab-pane>

      <el-tab-pane name="sql">
        <template #label><span class="tab-label">{{ t('tab.sql') }}</span></template>
        <div class="sql-toolbar">
          <el-button size="small" :loading="sqlBusy" @click="generateSql">{{ t('common.refresh') }}</el-button>
          <el-button size="small" :disabled="!sqlText" @click="copySql">{{ t('common.copy') }}</el-button>
          <el-button size="small" :disabled="!sqlText" @click="exportSql">{{ t('common.exportSql') }}</el-button>
          <span class="text-secondary sql-note">{{ t('common.readOnly') }}</span>
        </div>
        <UiErrorState v-if="sqlError" title="SQL 预览失败" :reason="sqlError.reason" :location="sqlError.location" :handling="sqlError.handling" />
        <UiLoadingState v-else-if="sqlBusy" :message="t('loading.validate')" />
        <pre v-else-if="sqlText" class="mono sql-text">{{ sqlText }}</pre>
        <UiEmptyState v-else compact :description="t('empty.noSelectedTables')" />
      </el-tab-pane>

      <el-tab-pane name="logs">
        <template #label><span class="tab-label">{{ t('tab.logs') }} ({{ operationLog.count }})</span></template>
        <div class="log-toolbar">
          <span class="text-secondary">{{ t('common.logsReadOnly') }}</span>
          <el-button size="small" :disabled="operationLog.count === 0" @click="clearLogs">{{ t('common.clear') }}</el-button>
        </div>
        <div class="log-list">
          <div v-for="entry in operationLog.entries" :key="entry.id" class="log-item" :class="{ failed: !entry.success }">
            <span class="mono log-time">{{ formatLogTime(entry.timestamp) }}</span>
            <span class="log-label">{{ entry.label }}</span>
            <span class="text-secondary log-action">{{ entry.category }} · {{ entry.action }}</span>
            <span class="log-message">{{ entry.message ?? (entry.success ? '成功' : `失败（${entry.issueCount} 个问题）`) }}</span>
          </div>
          <UiEmptyState v-if="operationLog.count === 0" compact :description="t('empty.noLogs')" />
        </div>
      </el-tab-pane>

      <el-tab-pane name="aiLogs">
        <template #label><span class="tab-label">{{ t('tab.aiLogs') }} ({{ aiLog.count }})</span></template>
        <div class="log-toolbar">
          <span class="text-secondary">{{ t('common.logsReadOnly') }}</span>
          <el-button size="small" :disabled="aiLog.count === 0" @click="clearAiLogs">{{ t('common.clear') }}</el-button>
        </div>
        <div class="log-list">
          <div v-for="entry in aiLog.entries" :key="entry.id" class="log-item" :class="{ failed: !entry.success }">
            <span class="mono log-time">{{ formatLogTime(entry.timestamp) }}</span>
            <span class="log-label">{{ t(phaseKeys[entry.phase]) }}</span>
            <span class="text-secondary log-action">{{ entry.mode }} · {{ entry.scope }}</span>
            <div class="ai-log-detail">
              <span class="log-message" :class="{ expanded: expandedAiLogIds.has(entry.id) }">{{ entry.detail }}</span>
              <el-button v-if="entry.detail" link size="small" class="detail-toggle" @click="toggleAiLogDetail(entry.id)">
                {{ expandedAiLogIds.has(entry.id) ? t('common.collapse') : t('common.expand') }}
              </el-button>
            </div>
          </div>
          <UiEmptyState v-if="aiLog.count === 0" compact :description="t('empty.noAiLogs')" />
        </div>
      </el-tab-pane>
    </el-tabs>
    <el-button class="panel-close" link size="small" :title="t('common.close')" @click="layout.setBottomVisible(false)">
      <X :size="14" />
    </el-button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { X } from 'lucide-vue-next'
import { generateDDL } from '../model/ddl'
import { getDefaultDialectId } from '../model/dialects/registry'
import type { ValidationIssue } from '../model/types'
import { LocatorService } from '../app/services/locator-service'
import { useI18n } from '../app/i18n'
import type { TranslationKey } from '../app/i18n'
import { useAiOperationLogStore } from '../app/stores/aiOperationLog'
import type { AiLogPhase } from '../app/stores/aiOperationLog'
import { useDiagramStore } from '../app/stores/diagram'
import { useLayoutStore } from '../app/stores/layout'
import { useOperationLogStore } from '../app/stores/operationLog'
import { useProjectStore } from '../app/stores/project'
import { useSelectionStore } from '../app/stores/selection'
import { useValidationStore } from '../app/stores/validation'
import type { BottomPanelTab } from '../app/types'
import UiEmptyState from './common/UiEmptyState.vue'
import UiErrorState from './common/UiErrorState.vue'
import UiLoadingState from './common/UiLoadingState.vue'

const project = useProjectStore()
const diagramStore = useDiagramStore()
const layout = useLayoutStore()
const validation = useValidationStore()
const operationLog = useOperationLogStore()
const aiLog = useAiOperationLogStore()
const selection = useSelectionStore()
const { t } = useI18n()
const locator = new LocatorService(() => project.diagrams)

const phaseKeys: Record<AiLogPhase, TranslationKey> = {
  send: 'ai.logPhase.send',
  receive: 'ai.logPhase.receive',
  process: 'ai.logPhase.process',
  apply: 'ai.logPhase.apply',
  cancel: 'ai.logPhase.cancel',
  error: 'ai.logPhase.error'
}

const tab = computed<BottomPanelTab>({
  get: () => layout.bottomTab,
  set: (value) => layout.setBottomTab(value)
})

const sqlText = ref('')
const sqlBusy = ref(false)
const sqlError = ref<{ reason: string; location: string; handling: string } | null>(null)
const expandedAiLogIds = ref<Set<string>>(new Set())

const groupedIssues = computed(() => [
  { level: 'error', title: '错误', issues: validation.issues.filter((issue) => issue.level === 'error') },
  { level: 'warning', title: '警告', issues: validation.issues.filter((issue) => issue.level === 'warning') },
  { level: 'info', title: '信息', issues: validation.issues.filter((issue) => issue.level === 'info') }
].filter((group) => group.issues.length > 0))

watch(() => project.document, () => {
  if (layout.bottomTab === 'sql') {
    void generateSql()
  }
}, { deep: true })

watch(() => selection.selection, () => {
  if (layout.bottomTab === 'sql') {
    void generateSql()
  }
})

function formatLogTime(timestamp: string): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return timestamp
  }
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function issueKey(issue: ValidationIssue): string {
  return `${issue.code}-${issue.level}-${issue.objectId}-${issue.message}`
}

function issueName(issue: ValidationIssue): string {
  if (issue.objectName) {
    return issue.objectName
  }
  const tableId = issue.objectType === 'column'
    ? project.model?.columns.find((column) => column.id === issue.objectId)?.tableId
    : issue.objectId
  return project.model?.tables.find((table) => table.id === tableId)?.name ?? issue.objectId.slice(0, 8)
}

function locatable(issue: ValidationIssue): boolean {
  if (issue.objectType === 'table' || issue.objectType === 'column' || issue.objectType === 'foreignKey') {
    return true
  }
  return project.diagrams.some((diagram) => diagram.id === issue.objectId)
}

async function locateIssue(issue: ValidationIssue): Promise<void> {
  if (issue.objectType === 'diagram') {
    diagramStore.openDiagram(issue.objectId)
    return
  }
  const column = issue.objectType === 'column' ? project.model?.columns.find((item) => item.id === issue.objectId) : undefined
  const foreignKey = issue.objectType === 'foreignKey' ? project.model?.foreignKeys.find((item) => item.id === issue.objectId) : undefined
  const tableId = column?.tableId
    ?? foreignKey?.sourceTableId
    ?? (issue.objectType === 'table' ? issue.objectId : undefined)
  if (!tableId) {
    ElMessage.warning('该问题没有可直接定位的画布对象。')
    return
  }
  const result = column
    ? locator.locateColumn(diagramStore.activeDiagramId, tableId, column.id, issue)
    : foreignKey
      ? locator.locateRelationship(diagramStore.activeDiagramId, foreignKey.id, tableId, issue)
      : locator.locateTable(diagramStore.activeDiagramId, tableId, issue)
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
  if (result.selection) {
    selection.apply(result.selection)
  }
  layout.setRightVisible(true)
  diagramStore.setInspectorTab('properties')
}

async function generateSql(): Promise<void> {
  if (!project.model) {
    sqlText.value = ''
    return
  }
  sqlBusy.value = true
  sqlError.value = null
  try {
    const tableIds = selection.selectedTableIds
    if (tableIds.length === 0) {
      sqlText.value = ''
      return
    }
    const activeDiagram = diagramStore.activeDiagram
    const result = generateDDL(project.model, {
      dialectId: activeDiagram?.dialectId ?? project.model.dialectId ?? getDefaultDialectId(project.model.databaseType),
      schemaName: project.model.schemas.find((schema) => schema.id === activeDiagram?.schemaId)?.name,
      tableIds,
      includePrimaryKeys: true,
      includeForeignKeys: true,
      includeIndexes: true,
      includeUniqueConstraints: true,
      includeComments: true
    })
    sqlText.value = result.sql
  } catch (error) {
    sqlText.value = ''
    sqlError.value = {
      reason: error instanceof Error ? error.message : 'DDL 生成过程中发生未知错误。',
      location: '底部面板 / SQL 预览',
      handling: '请检查模型结构与方言设置，或重新执行模型校验。'
    }
  } finally {
    sqlBusy.value = false
  }
}

async function copySql(): Promise<void> {
  if (!sqlText.value) {
    return
  }
  try {
    await navigator.clipboard.writeText(sqlText.value)
    ElMessage.success('SQL 已复制到剪贴板')
  } catch {
    ElMessage.warning('复制失败，请手动选择 SQL 文本复制。')
  }
}

function exportSql(): void {
  if (!sqlText.value) {
    return
  }
  const blob = new Blob([sqlText.value], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${project.model?.name ?? 'easydm'}_selected_tables.sql`
  anchor.click()
  URL.revokeObjectURL(url)
  operationLog.appendMessage('engineering', 'export', '导出 SQL', `已导出 ${selection.selectedTableIds.length} 张选中表的 SQL；未执行 SQL。`)
}

async function clearLogs(): Promise<void> {
  try {
    await ElMessageBox.confirm('将清空当前会话的操作日志；撤销/重做历史不受影响。', '清空操作日志', { type: 'warning', confirmButtonText: '清空', cancelButtonText: '取消' })
  } catch {
    return
  }
  operationLog.clear()
  operationLog.appendMessage('log', 'clear', '清空操作日志', '操作日志已清空；撤销/重做历史未受影响。')
}

function clearAiLogs(): void {
  aiLog.clear()
  expandedAiLogIds.value = new Set()
}

function toggleAiLogDetail(id: string): void {
  const next = new Set(expandedAiLogIds.value)
  if (next.has(id)) {
    next.delete(id)
  } else {
    next.add(id)
  }
  expandedAiLogIds.value = next
}

watch(() => layout.bottomTab, (value) => {
  if (value === 'sql') {
    void generateSql()
  }
})
</script>

<style scoped>
.panel-with-close { position: relative; height: 100%; }
.bottom-tabs { height: 100%; display: flex; flex-direction: column; }
:deep(.el-tabs__header) { padding-right: 26px; }
.panel-close { position: absolute; top: 6px; right: 4px; z-index: 5; padding: 2px; }
:deep(.el-tabs__content) { flex: 1; min-height: 0; overflow: auto; padding: var(--space-2); }
.empty-wrap { min-height: 120px; display: flex; align-items: center; justify-content: center; }
.issue-group { margin-bottom: var(--space-2); }
.group-title { font-weight: 600; font-size: var(--font-small); margin-bottom: var(--space-1); }
.group-title.error, .issue-level.error { color: var(--error-color); }
.group-title.warning, .issue-level.warning { color: var(--warning-color); }
.group-title.info, .issue-level.info { color: var(--primary-color); }
.issue-row { display: grid; grid-template-columns: 56px 120px 1fr 140px 48px; align-items: center; gap: var(--space-2); padding: var(--space-1) 0; border-bottom: 1px solid var(--border-color); font-size: var(--font-small); }
.issue-object { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.issue-message, .issue-path { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sql-toolbar, .log-toolbar { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-2); }
.sql-note { font-size: var(--font-status); }
.sql-text { margin: 0; padding: var(--space-2); border: 1px solid var(--border-color); border-radius: var(--radius-sm); background: var(--app-bg); font-size: var(--font-code); line-height: 1.6; overflow: auto; }
.log-list { display: flex; flex-direction: column; gap: var(--space-1); }
.log-item { display: grid; grid-template-columns: 180px 120px 120px 1fr; gap: var(--space-2); font-size: var(--font-small); padding: var(--space-1) 0; border-bottom: 1px solid var(--border-color); }
.log-item.failed .log-label { color: var(--error-color); }
.log-message { color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai-log-detail { min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
.ai-log-detail .log-message { display: -webkit-box; max-width: 100%; -webkit-line-clamp: 2; -webkit-box-orient: vertical; white-space: pre-wrap; word-break: break-all; text-overflow: clip; }
.ai-log-detail .log-message.expanded { display: block; max-height: 220px; overflow: auto; }
.detail-toggle { height: 18px; margin-left: -4px; }
</style>
