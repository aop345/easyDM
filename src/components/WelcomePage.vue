<template>
  <div class="welcome-page">
    <div class="welcome-inner">
      <div class="brand">easyDM</div>
      <h1>{{ t('welcome.title') }}</h1>
      <p class="subtitle">{{ t('welcome.subtitle') }}</p>

      <section v-if="firstUse" class="first-use ui-panel">
        <div class="section-title">{{ t('welcome.firstTitle') }}</div>
        <p class="text-secondary">{{ t('welcome.firstDesc') }}</p>
        <div class="guide-actions">
          <el-button type="primary" :loading="isBusy" @click="createBlank">{{ t('welcome.newBlank') }}</el-button>
          <el-button :loading="isBusy" @click="importFromDatabase">{{ t('welcome.importFromDb') }}</el-button>
          <el-button :loading="isBusy" @click="openProject">{{ t('welcome.openExisting') }}</el-button>
        </div>
      </section>

      <section class="quick-actions">
        <button type="button" class="action-tile ui-panel" :disabled="isBusy" @click="createBlank">
          <component :is="ICON_TOKENS.projectNew" :size="22" />
          <span>{{ t('welcome.newBlank') }}</span>
        </button>
        <button type="button" class="action-tile ui-panel" :disabled="isBusy" @click="openProject">
          <component :is="ICON_TOKENS.projectOpen" :size="22" />
          <span>{{ t('welcome.openExisting') }}</span>
        </button>
        <button type="button" class="action-tile ui-panel" :disabled="isBusy" @click="importFromDatabase">
          <component :is="ICON_TOKENS.database" :size="22" />
          <span>{{ t('welcome.importFromDb') }}</span>
        </button>
      </section>

      <div class="lists">
        <section class="ui-panel list-panel">
          <div class="section-title">{{ t('welcome.recentProjects') }}</div>
          <div v-if="recentProjects.length === 0" class="list-empty">
            <UiEmptyState compact :description="t('welcome.emptyRecent')" />
          </div>
          <button v-for="path in recentProjects" :key="path" type="button" class="list-row" :disabled="isBusy" @click="openRecent(path)">
            <span class="row-name">{{ projectDisplayName(path) }}</span>
            <span class="row-path mono">{{ path }}</span>
          </button>
        </section>

        <section class="ui-panel list-panel">
          <div class="section-title">{{ t('welcome.recentConnections') }}</div>
          <div v-if="reverse.savedConnections.length === 0" class="list-empty">
            <UiEmptyState compact :description="t('welcome.emptyConnections')" />
          </div>
          <button v-for="connection in reverse.savedConnections" :key="connection.id" type="button" class="list-row" @click="useConnection(connection.id)">
            <span class="row-name">{{ connection.name }}</span>
            <span class="row-path mono">{{ connection.databaseType }} · {{ connection.host }}:{{ connection.port }}</span>
          </button>
          <div class="text-secondary credential-note">{{ t('welcome.credentialsNote') }}</div>
        </section>
      </div>
    </div>

    <UiLoadingState v-if="busy" :message="busy" overlay />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { ICON_TOKENS } from '../app/design-tokens'
import { useI18n } from '../app/i18n'
import { createBlankProject, openProjectAtPath, openProjectByDialog } from '../app/services/project-actions'
import { projectDisplayName } from '../app/services/project-runtime'
import { useReverseEngineeringStore } from '../app/stores/reverseEngineering'
import { useSettingsStore } from '../app/stores/settings'
import UiEmptyState from './common/UiEmptyState.vue'
import UiLoadingState from './common/UiLoadingState.vue'

const settings = useSettingsStore()
const reverse = useReverseEngineeringStore()
const { t } = useI18n()
const busy = ref('')

const isBusy = computed(() => busy.value.length > 0)
const recentProjects = computed(() => settings.recentProjects.slice(0, settings.recentProjectCount))
const firstUse = computed(() => settings.recentProjects.length === 0 && reverse.savedConnections.length === 0)

async function run(label: string, task: () => Promise<{ success: boolean; message: string }>): Promise<void> {
  busy.value = label
  try {
    const result = await task()
    if (result.success) {
      ElMessage.success(result.message)
    } else if (!result.message.includes('取消')) {
      ElMessage.warning(result.message)
    }
  } finally {
    busy.value = ''
  }
}

function createBlank(): void {
  void run(t('welcome.opening'), () => createBlankProject())
}

function openProject(): void {
  void run(t('welcome.opening'), openProjectByDialog)
}

function openRecent(path: string): void {
  void run(t('welcome.opening'), () => openProjectAtPath(path))
}

function importFromDatabase(): void {
  reverse.openWizard()
}

function useConnection(id: string): void {
  reverse.openWizard(id)
}
</script>

<style scoped>
.welcome-page { position: relative; height: 100%; overflow: auto; background: var(--canvas-bg); }
.welcome-inner { max-width: 920px; margin: 0 auto; padding: var(--space-6); display: flex; flex-direction: column; gap: var(--space-4); }
.brand { font-weight: 700; color: var(--primary-color); letter-spacing: 0.06em; }
h1 { margin: 0; font-size: 28px; }
.subtitle { margin: 0; color: var(--text-secondary); }
.section-title { font-weight: 600; margin-bottom: var(--space-2); }
.first-use { padding: var(--space-4); }
.guide-actions, .quick-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); }
.action-tile { min-width: 180px; min-height: 88px; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: var(--space-2); padding: var(--space-3); border: 1px solid var(--border-color); color: var(--text-primary); cursor: pointer; }
.action-tile:hover:not(:disabled) { border-color: var(--primary-color); color: var(--primary-color); }
.action-tile:disabled { opacity: 0.6; cursor: not-allowed; }
.lists { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
.list-panel { padding: var(--space-3); min-height: 200px; }
.list-empty { padding: var(--space-2) 0; }
.list-row { width: 100%; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: var(--space-2); border: 0; border-bottom: 1px solid var(--border-color); background: transparent; color: var(--text-primary); text-align: left; cursor: pointer; }
.list-row:hover:not(:disabled) { background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
.row-name { font-weight: 600; }
.row-path { color: var(--text-secondary); font-size: var(--font-status); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.credential-note { margin-top: var(--space-2); font-size: var(--font-status); }
</style>
