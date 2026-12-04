<template>
  <footer class="status-bar">
    <SaveStatusIndicator :status="project.saveStatus" :last-saved-at="project.lastSavedAt" />
    <span class="divider">|</span>
    <span>{{ databaseType }}</span>
    <span class="divider">|</span>
    <span>{{ activeDiagramName }}</span>
    <span class="divider">|</span>
    <span>{{ t('status.diagrams') }}: {{ diagramCount }}</span>
    <span class="divider">|</span>
    <span>{{ t('status.tables') }}: {{ tableCount }}</span>
    <span class="divider">|</span>
    <span>{{ t('status.relationships') }}: {{ relationshipCount }}</span>
    <span class="divider">|</span>
    <span>{{ t('status.problems') }}: {{ problemCount }}</span>
    <span class="divider">|</span>
    <span>{{ zoom }}%</span>
  </footer>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '../app/i18n'
import { useDiagramStore } from '../app/stores/diagram'
import { useProjectStore } from '../app/stores/project'
import { useValidationStore } from '../app/stores/validation'
import SaveStatusIndicator from './common/SaveStatusIndicator.vue'

const project = useProjectStore()
const diagramStore = useDiagramStore()
const validation = useValidationStore()
const { t } = useI18n()

const databaseType = computed(() => project.model?.databaseType ?? t('status.noProject'))
const activeDiagramName = computed(() => diagramStore.activeDiagram?.name ?? t('status.noDiagram'))
const diagramCount = computed(() => project.diagrams.length)
const tableCount = computed(() => project.model?.tables.length ?? 0)
const relationshipCount = computed(() => project.model?.foreignKeys.length ?? 0)
const problemCount = computed(() => validation.errorCount + validation.warningCount)
const zoom = computed(() => diagramStore.activeDiagram ? Math.round(diagramStore.activeDiagram.viewport.zoom * 100) : 100)
</script>

<style scoped>
.status-bar { height: var(--status-bar-height, 24px); display: flex; align-items: center; gap: var(--space-2); padding: 0 var(--space-3); border-top: 1px solid var(--border-color); background: var(--panel-bg); color: var(--text-secondary); font-size: 11px; }
.divider { color: var(--border-color); }
</style>
