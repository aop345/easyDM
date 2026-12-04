<template>
  <div class="project-tree">
    <DiagramList v-if="project.document" />
    <div v-else class="tree-empty">未打开项目，请先新建或打开项目。</div>
  </div>
</template>

<script setup lang="ts">
import { watch } from 'vue'
import { useExplorerStore } from '../../app/stores/explorer'
import { useProjectStore } from '../../app/stores/project'
import DiagramList from './DiagramList.vue'

const project = useProjectStore()
const explorer = useExplorerStore()

watch(() => project.document?.model.id, () => {
  explorer.resetTreeState()
})
</script>

<style scoped>
.project-tree { display: flex; flex-direction: column; gap: 2px; }
.tree-empty { padding: var(--space-3); color: var(--text-secondary); }
</style>
