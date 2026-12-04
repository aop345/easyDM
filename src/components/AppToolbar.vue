<template>
  <div class="toolbar">
    <template v-for="(group, index) in TOOLBAR_GROUPS" :key="group.id">
      <span v-if="index > 0" class="toolbar-divider" />
      <el-tooltip v-for="id in group.actions" :key="id" :content="tooltip(id)" placement="bottom">
        <el-button size="small" :disabled="actions[id].disabled" @click="runAction(id)">
          <component :is="actions[id].icon" :size="15" />
          <span v-if="showLabel.has(id)" class="button-label">{{ actions[id].label }}</span>
        </el-button>
      </el-tooltip>
    </template>
    <span class="toolbar-spacer" />
    <el-tooltip v-for="id in PANEL_ACTIONS" :key="id" :content="tooltip(id)" placement="bottom">
      <el-button size="small" :class="{ 'panel-active': actions[id].checked }" @click="runAction(id)">
        <component :is="actions[id].icon" :size="15" />
      </el-button>
    </el-tooltip>
  </div>
</template>

<script setup lang="ts">
import { TOOLBAR_GROUPS, useWorkspaceActions } from '../app/workspace-actions'
import type { ActionId } from '../app/workspace-actions'

const { actions, runAction } = useWorkspaceActions()

const showLabel = new Set<ActionId>([
  'saveProject',
  'undo',
  'redo',
  'newTable',
  'newRelationship',
  'fitCanvas'
])

const PANEL_ACTIONS: ActionId[] = ['toggleLeft', 'toggleBottom','toggleRight']

function tooltip(id: ActionId): string {
  const action = actions.value[id]
  return action.shortcut ? `${action.label} (${action.shortcut})` : action.label
}
</script>

<style scoped>
.toolbar { height: var(--toolbar-height, 40px); display: flex; align-items: center; gap: var(--space-1); padding: 0 var(--space-2); border-bottom: 1px solid var(--border-color); background: var(--panel-bg); }
.toolbar-divider { width: 1px; height: 20px; margin: 0 var(--space-1); background: var(--border-color); }
.toolbar-spacer { flex: 1; }
.panel-active { color: var(--primary-color); }
.button-label { margin-left: var(--space-1); }
:deep(.el-button) { display: inline-flex; align-items: center; gap: var(--space-1); }
</style>
