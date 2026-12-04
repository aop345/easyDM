<template>
  <el-dialog v-model="visible" :title="t('settings.title')" width="1040px" class="settings-dialog" @closed="onClosed">
    <div class="settings-layout">
      <nav class="category-nav">
        <button v-for="category in categories" :key="category.id" type="button" class="category-item" :class="{ active: activeCategory === category.id }" @click="activeCategory = category.id">{{ category.label }}</button>
      </nav>

      <div class="settings-content">
        <template v-if="activeCategory === 'general'">
          <div class="content-title">通用设置</div>
          <el-form label-position="top">
            <el-form-item label="启动时恢复上次项目"><el-switch v-model="draft.restoreLastProject" /></el-form-item>
            <el-form-item label="自动保存"><el-switch v-model="draft.autoSave" /></el-form-item>
            <el-form-item label="最近项目数量"><el-input-number v-model="draft.recentProjectCount" :min="1" :max="100" /></el-form-item>
            <el-form-item :label="t('settings.fontSize')"><el-input-number v-model="draft.fontSize" :min="11" :max="20" /></el-form-item>
          </el-form>
        </template>

        <template v-else-if="activeCategory === 'appearance'">
          <div class="content-title">外观设置</div>
          <el-form label-position="top">
            <el-form-item label="主题">
              <el-select v-model="draft.theme" style="width: 100%">
                <el-option :label="t('theme.light')" value="light" />
                <el-option :label="t('theme.dark')" value="dark" />
                <el-option :label="t('theme.system')" value="system" />
              </el-select>
            </el-form-item>
            <el-form-item label="默认 ER 图节点样式">
              <el-select v-model="draft.nodeStyle" style="width: 100%">
                <el-option label="经典" value="classic" />
                <el-option label="圆角" value="rounded" />
                <el-option label="紧凑" value="compact" />
              </el-select>
            </el-form-item>
            <el-form-item label="默认字段显示方式">
              <el-select v-model="draft.fieldDisplayMode" style="width: 100%">
                <el-option label="紧凑" value="compact" />
                <el-option label="平衡" value="balanced" />
                <el-option label="详细" value="detailed" />
              </el-select>
            </el-form-item>
          </el-form>
          <div class="inline-row">
            <span class="text-secondary">面板布局</span>
            <el-button @click="resetLayout">恢复默认布局</el-button>
          </div>
        </template>

        <template v-else-if="activeCategory === 'language'">
          <div class="content-title">语言设置</div>
          <el-form label-position="top">
            <el-form-item label="界面语言">
              <el-select v-model="draft.language" style="width: 100%">
                <el-option :label="t('language.zhCN')" value="zh-CN" />
                <el-option :label="t('language.enUS')" value="en-US" />
              </el-select>
            </el-form-item>
          </el-form>
          <div class="notice">语言切换会在保存后立即生效，无需重新打开项目；具体文案渲染由后续国际化阶段承接。</div>
        </template>

        <template v-else-if="activeCategory === 'database'">
          <div class="content-title">数据库设置</div>
          <div class="content-title sub-title connection-heading">
            <span>{{ connectionScope === 'project' ? '项目数据库链接（保存到 .pdmx）' : '数据库连接列表' }}</span>
            <el-button size="small" type="primary" @click="addConnection">添加连接</el-button>
          </div>
          <el-table :data="connectionRows" size="small" border class="connection-table" empty-text="暂无保存的连接。">
            <el-table-column prop="name" label="连接名称" min-width="120" />
            <el-table-column prop="databaseTypeLabel" label="数据库类型" min-width="120" />
            <el-table-column prop="host" label="主机" min-width="130" />
            <el-table-column prop="port" label="端口" width="90" />
            <el-table-column prop="database" label="数据库名" min-width="120" />
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button link size="small" @click="editConnection(row.connection)">编辑</el-button>
                <el-button link size="small" type="danger" @click="removeConnection(row.connection.id)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-form v-if="connectionFormVisible" label-position="top" class="connection-editor">
            <el-form-item label="连接名称"><el-input v-model="connectionForm.name" /></el-form-item>
            <el-form-item label="数据库类型">
              <el-select v-model="connectionForm.dialectId" style="width: 100%">
                <el-option v-for="dialect in dialects" :key="dialect.id" :label="dialect.label" :value="dialect.id" />
              </el-select>
            </el-form-item>
            <el-form-item label="主机"><el-input v-model="connectionForm.host" /></el-form-item>
            <el-form-item label="端口"><el-input-number v-model="connectionForm.port" :min="1" :max="65535" /></el-form-item>
            <el-form-item label="用户名"><el-input v-model="connectionForm.username" /></el-form-item>
            <el-form-item label="密码"><el-input v-model="connectionPassword" type="password" show-password /></el-form-item>
            <el-form-item label="数据库名"><el-input v-model="connectionForm.database" /></el-form-item>
          </el-form>
          <div v-if="connectionFormVisible" class="inline-row connection-actions">
            <el-button type="primary" @click="saveDatabaseConnection">保存连接</el-button>
            <el-button @click="cancelConnectionForm">取消</el-button>
            <span class="text-secondary">{{ credentialNote }}</span>
          </div>
        </template>

        <template v-else-if="activeCategory === 'llm'">
          <div class="content-title">{{ t('settings.llm') }}</div>
          <el-form label-position="top">
            <el-form-item label="API 地址"><el-input v-model="draft.llmEndpoint" placeholder="https://..." /></el-form-item>
            <el-form-item label="API Key"><el-input v-model="llmApiKey" type="password" show-password /></el-form-item>
            <el-form-item label="模型名称"><el-input v-model="draft.llmModel" /></el-form-item>
            <el-form-item label="请求超时（秒）"><el-input-number v-model="draft.llmTimeoutSeconds" :min="1" :max="600" /></el-form-item>
            <el-form-item :label="t('settings.aiOperationLog')"><el-switch v-model="draft.aiOperationLogEnabled" /></el-form-item>
            <el-form-item label="默认上下文范围">
              <el-select v-model="draft.llmContextScope" style="width: 100%">
                <el-option :label="t('ai.scopeCurrentTable')" value="currentTable" />
                <el-option :label="t('ai.scopeCurrentDiagram')" value="currentDiagram" />
              </el-select>
            </el-form-item>
          </el-form>
          <div class="inline-row">
            <el-button :loading="llmTesting" @click="testLlmConnection">测试连接</el-button>
            <span v-if="llmTestMessage" :class="llmTestSuccess ? 'success-note' : 'error-note'">{{ llmTestMessage }}</span>
          </div>
          <div class="notice">API Key 掩码显示，仅保存凭据引用；配置导出时不会包含凭据值。</div>
          <div class="notice">{{ t('settings.aiOperationLogNote') }}</div>
        </template>

        <template v-else>
          <div class="content-title">快捷键</div>
          <div class="shortcut-table">
            <div v-for="row in shortcutRows" :key="row.id" class="shortcut-row">
              <span>{{ row.label }}</span>
              <span class="mono">{{ row.shortcut }}</span>
              <el-button link size="small" @click="notifyCustomShortcut">自定义</el-button>
            </div>
          </div>
          <div class="notice">修饰符已按当前系统显示；当前版本不修改全局快捷键。</div>
        </template>

        <div v-if="issues.length > 0" class="error-note">
          <div v-for="issue in issues" :key="issue.field">{{ issue.message }}</div>
        </div>
      </div>
    </div>

    <template #footer>
      <span v-if="dirty" class="text-secondary">{{ t('settings.dirty') }}</span>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button @click="resetSettings">{{ t('settings.reset') }}</el-button>
      <el-button type="primary" :disabled="issues.length > 0" @click="save">{{ t('settings.save') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createId } from '../../model/factory'
import { getDatabaseDialect } from '../../model/dialect'
import { getDefaultDialectId, getSupportedDialects } from '../../model/dialects/registry'
import { createUpdateProjectConnectionsCommand } from '../../app/command'
import { deleteConnectionProfile, saveConnectionProfile } from '../../app/services/connection-profile-service'
import { createCredentialRef, getCredential, hasHostCredentialStore, saveCredential } from '../../app/services/credential-store'
import { loadSettings, validateSettings } from '../../app/services/settings-service'
import type { AppSettings } from '../../app/services/settings-service'
import { getDefaultShortcutRows } from '../../app/shortcut-catalog'
import type { DatabaseConnectionConfig, DatabaseDialectId } from '../../model/types'
import { useI18n } from '../../app/i18n'
import { useLayoutStore } from '../../app/stores/layout'
import { useProjectStore } from '../../app/stores/project'
import { useReverseEngineeringStore } from '../../app/stores/reverseEngineering'
import { useSettingsStore } from '../../app/stores/settings'

const settings = useSettingsStore()
const layout = useLayoutStore()
const project = useProjectStore()
const reverse = useReverseEngineeringStore()
const { t } = useI18n()

const visible = computed({
  get: () => settings.settingsWindowVisible,
  set: (value) => { settings.settingsWindowVisible = value }
})

const categories = computed(() => [
  { id: 'general', label: t('settings.general') },
  { id: 'appearance', label: t('settings.appearance') },
  { id: 'language', label: t('settings.language') },
  { id: 'database', label: t('settings.database') },
  { id: 'llm', label: t('settings.llm') },
  { id: 'shortcuts', label: t('settings.shortcuts') }
])

const DEFAULT_CONNECTION_TIMEOUT = 15

const activeCategory = ref('general')
const draft = reactive<AppSettings>(loadSettings())
const connectionFormVisible = ref(false)
const llmApiKey = ref('')
const llmTesting = ref(false)
const llmTestMessage = ref('')
const llmTestSuccess = ref(false)
const connectionForm = reactive({
  id: '',
  name: '',
  dialectId: 'mysql8' as DatabaseDialectId,
  host: '127.0.0.1',
  port: 3306,
  database: '',
  username: '',
  credentialRef: ''
})
const connectionPassword = ref('')

const connectionScope = computed(() => project.document ? 'project' as const : 'global' as const)
const visibleConnections = computed(() => connectionScope.value === 'project' ? project.document?.connections ?? [] : reverse.savedConnections)
const dialects = getSupportedDialects()
const dialectLabels = new Map(dialects.map((dialect) => [dialect.id, dialect.label]))
const connectionRows = computed(() => visibleConnections.value.map((connection) => {
  const dialectId = connection.dialectId ?? getDefaultDialectId(connection.databaseType)
  return { ...connection, connection, databaseTypeLabel: dialectLabels.get(dialectId) ?? connection.databaseType }
}))
const shortcutRows = getDefaultShortcutRows()
const issues = computed(() => validateSettings(draft))
const dirty = computed(() => JSON.stringify(draft) !== JSON.stringify(settings.currentSettings()))
const credentialNote = hasHostCredentialStore()
  ? '密码与 API Key 由操作系统凭据存储保存，配置文件仅保存引用。'
  : '当前为浏览器预览环境，凭据仅存进程内存，不写入配置文件。'

function resetConnectionForm(): void {
  Object.assign(connectionForm, { id: '', name: '', dialectId: 'mysql8' as DatabaseDialectId, host: '127.0.0.1', port: 3306, database: '', username: '', credentialRef: '' })
  connectionPassword.value = ''
}

function initializeDraft(): void {
  Object.assign(draft, settings.currentSettings())
  activeCategory.value = settings.settingsWindowCategory || 'general'
  cancelConnectionForm()
  llmTestMessage.value = ''
  void loadLlmApiKey()
}

async function loadLlmApiKey(): Promise<void> {
  llmApiKey.value = draft.llmApiKeyRef ? (await getCredential(draft.llmApiKeyRef)) ?? '' : ''
}

watch(() => settings.settingsWindowToken, (token) => {
  if (token > 0 && settings.settingsWindowVisible) {
    initializeDraft()
  }
}, { immediate: true })

function addConnection(): void {
  resetConnectionForm()
  connectionFormVisible.value = true
}

function cancelConnectionForm(): void {
  resetConnectionForm()
  connectionFormVisible.value = false
}

function resetLayout(): void {
  layout.reset()
  ElMessage.success('工作区布局已恢复默认')
}

function editConnection(connection: DatabaseConnectionConfig): void {
  Object.assign(connectionForm, {
    id: connection.id,
    name: connection.name,
    dialectId: connection.dialectId ?? getDefaultDialectId(connection.databaseType),
    host: connection.host,
    port: connection.port,
    database: connection.database,
    username: connection.username,
    credentialRef: connection.credentialRef
  })
  void getCredential(connection.credentialRef).then((password) => { connectionPassword.value = password ?? '' })
  connectionFormVisible.value = true
}

async function saveDatabaseConnection(): Promise<void> {
  if (!connectionForm.name.trim() || !connectionForm.database.trim()) {
    ElMessage.warning('请填写连接名称和数据库名。')
    return
  }
  const config: DatabaseConnectionConfig = {
    id: connectionForm.id || createId(),
    name: connectionForm.name,
    databaseType: getDatabaseDialect(connectionForm.dialectId).family,
    dialectId: connectionForm.dialectId,
    host: connectionForm.host,
    port: connectionForm.port,
    database: connectionForm.database,
    username: connectionForm.username,
    credentialRef: connectionForm.credentialRef || createCredentialRef(),
    ssl: false,
    timeoutSeconds: DEFAULT_CONNECTION_TIMEOUT
  }
  await saveCredential(config.credentialRef, connectionPassword.value)
  if (connectionScope.value === 'project') {
    const current = project.document?.connections ?? []
    const connections = current.some((item) => item.id === config.id)
      ? current.map((item) => item.id === config.id ? config : item)
      : [...current, config]
    const result = project.execute(createUpdateProjectConnectionsCommand(createId(), connections))
    if (!result?.success) {
      ElMessage.warning(result?.issues[0]?.message ?? '项目链接保存失败。')
      return
    }
  } else {
    await saveConnectionProfile(config, connectionPassword.value)
    reverse.refreshConnections()
  }
  cancelConnectionForm()
  ElMessage.success(connectionScope.value === 'project' ? '项目链接已保存，保存项目后写入 .pdmx。' : '数据库连接已保存，密码未写入配置文件。')
}

function removeConnection(id: string): void {
  if (connectionScope.value === 'project') {
    const connections = (project.document?.connections ?? []).filter((connection) => connection.id !== id)
    project.execute(createUpdateProjectConnectionsCommand(createId(), connections))
  } else {
    deleteConnectionProfile(id)
    reverse.refreshConnections()
  }
  if (connectionForm.id === id) {
    cancelConnectionForm()
  }
}

function notifyCustomShortcut(): void {
  ElMessage.info('快捷键自定义将在后续版本开放，当前可查看默认快捷键。')
}

async function testLlmConnection(): Promise<void> {
  llmTesting.value = true
  llmTestMessage.value = ''
  const bridge = (globalThis as unknown as { __EASYDM_LLM__?: { test?: (config: Record<string, unknown>) => Promise<{ success: boolean; message: string }> } }).__EASYDM_LLM__
  try {
    if (!bridge?.test) {
      llmTestMessage.value = '当前运行环境未提供 LLM 测试桥接，请在桌面客户端中运行连接测试。'
      llmTestSuccess.value = false
      return
    }
    const apiKey = draft.llmApiKeyRef ? (await getCredential(draft.llmApiKeyRef)) ?? '' : ''
    const result = await bridge.test({ endpoint: draft.llmEndpoint, model: draft.llmModel, apiKey, timeout: draft.llmTimeoutSeconds })
    llmTestMessage.value = result.message
    llmTestSuccess.value = result.success
  } catch (error) {
    llmTestMessage.value = error instanceof Error ? `连接测试失败：${error.message}` : '连接测试失败，请检查 API 地址、模型与网络。'
    llmTestSuccess.value = false
  } finally {
    llmTesting.value = false
  }
}

async function save(): Promise<void> {
  if (issues.value.length > 0) {
    return
  }
  const next: AppSettings = { ...draft, shortcutOverrides: { ...draft.shortcutOverrides } }
  if (llmApiKey.value) {
    next.llmApiKeyRef = draft.llmApiKeyRef || createCredentialRef()
    await saveCredential(next.llmApiKeyRef, llmApiKey.value)
  }
  settings.applySettings(next)
  ElMessage.success('系统设置已保存，语言与主题已即时生效。')
}

function resetSettings(): void {
  settings.reset()
  Object.assign(draft, settings.currentSettings())
  llmApiKey.value = ''
  ElMessage.success('已恢复默认设置。')
}

function onClosed(): void {
  cancelConnectionForm()
  llmApiKey.value = ''
  llmTestMessage.value = ''
}
</script>

<style scoped>
.settings-layout { display: grid; grid-template-columns: 180px 1fr; min-height: 480px; gap: var(--space-3); }
.category-nav { display: flex; flex-direction: column; gap: var(--space-1); padding-right: var(--space-2); border-right: 1px solid var(--border-color); }
.category-item { border: 0; background: transparent; text-align: left; padding: var(--space-2); border-radius: var(--radius-sm); cursor: pointer; }
.category-item.active { background: rgba(52, 120, 246, 0.08); color: var(--primary-color); font-weight: 600; }
.settings-content { min-width: 0; }
.content-title { font-weight: 600; margin-bottom: var(--space-2); }
.sub-title { margin-top: var(--space-3); }
.inline-row { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
.inline-actions { display: flex; gap: var(--space-1); }
.connection-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.connection-actions { margin-top: var(--space-2); }
.connection-table { width: 100%; }
.connection-editor { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0 var(--space-2); margin-top: var(--space-2); }
.shortcut-table { display: flex; flex-direction: column; max-height: 280px; overflow: auto; border: 1px solid var(--border-color); border-radius: var(--radius-sm); }
.shortcut-row { display: grid; grid-template-columns: 1fr 160px 80px; align-items: center; gap: var(--space-2); padding: var(--space-1) var(--space-2); border-bottom: 1px solid var(--border-color); font-size: 12px; }
.notice, .success-note, .error-note { font-size: 12px; line-height: 1.6; }
.success-note { color: var(--primary-color); }
.error-note { color: var(--error-color); }
</style>
