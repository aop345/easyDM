<template>
  <header class="title-bar">
    <div class="title-left">
      <span class="app-name">easyDM</span>
      <span class="project-name">{{ projectName }}</span>
      <span v-if="project.isDirty" class="dirty-mark" :title="t('settings.dirty')">•</span>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '../app/i18n'
import { projectDisplayName } from '../app/services/project-runtime'
import { useProjectStore } from '../app/stores/project'

const project = useProjectStore()
const { t } = useI18n()

const projectName = computed(() => {
  if (!project.document) {
    return t('common.noProjectOpen')
  }
  return project.currentPath ? projectDisplayName(project.currentPath) : `${project.document.model.name}.pdmx`
})
</script>

<style scoped>
.title-bar { height: var(--title-bar-height, 32px); display: flex; align-items: center; justify-content: space-between; padding: 0 var(--space-3); border-bottom: 1px solid var(--border-color); background: var(--panel-bg); }
.title-left { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
.app-name { font-weight: 600; }
.project-name { color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dirty-mark { color: var(--primary-color); font-size: 18px; line-height: 1; }
</style>
