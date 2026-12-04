<template>
  <nav class="menu-bar">
    <template v-for="menu in menus" :key="menu.id">
      <button v-if="menu.items.length === 0" type="button" class="menu-trigger menu-action" :class="{ 'menu-donate': menu.id === 'donate' }" @click="runAction(menu.id)">
        <component v-if="topLevelIcon(menu.id)" :is="topLevelIcon(menu.id)" :size="14" />
        <span>{{ menu.label }}</span>
      </button>
      <el-dropdown v-else trigger="click" popper-class="app-dropdown-popper" :popper-options="{ modifiers: [{ name: 'offset', options: { offset: [0, 8] } }] }" @command="runAction">
        <span class="menu-trigger">{{ menu.label }}</span>
        <template #dropdown>
          <el-dropdown-menu>
            <template v-for="item in menu.items" :key="item.id">
              <el-dropdown-item v-if="item.id !== 'recentProjects'" :command="item.id" :disabled="actions[item.id].disabled" :divided="item.divided">
                <span class="menu-item">
                  <component :is="actions[item.id].icon" :size="14" />
                  <span class="menu-label">{{ actions[item.id].checked ? '✓ ' : '' }}{{ actions[item.id].label }}</span>
                  <span v-if="actions[item.id].shortcut" class="shortcut">{{ actions[item.id].shortcut }}</span>
                </span>
              </el-dropdown-item>
              <el-dropdown-item v-else :command="item.id" :disabled="actions[item.id].disabled" :divided="item.divided">
                <el-dropdown trigger="hover" placement="right-start" popper-class="app-dropdown-popper" @command="runAction">
                  <span class="menu-item">
                    <component :is="actions[item.id].icon" :size="14" />
                    <span class="menu-label">{{ actions[item.id].label }}</span>
                  </span>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item v-for="path in recentProjects" :key="path" :command="`openRecent:${path}`">{{ projectDisplayName(path) }}</el-dropdown-item>
                      <el-dropdown-item v-if="recentProjects.length === 0" disabled>暂无最近项目</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </el-dropdown-item>
            </template>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </template>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { projectDisplayName } from '../app/services/project-runtime'
import { useSettingsStore } from '../app/stores/settings'
import { useWorkspaceActions, type ActionId } from '../app/workspace-actions'

const { actions, menus, runAction } = useWorkspaceActions()
const settings = useSettingsStore()
const recentProjects = computed(() => settings.recentProjects)
const topLevelIcon = (id: string) => actions.value[id as ActionId]?.icon
</script>

<style scoped>
.menu-bar { height: var(--menu-bar-height, 32px); display: flex; align-items: center; gap: var(--space-2); padding: 0 var(--space-3); border-bottom: 1px solid var(--border-color); background: var(--panel-bg); }
.menu-trigger {
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  cursor: pointer;
  user-select: none;
}
.menu-trigger:hover { background: var(--app-bg); }
.menu-action { display: inline-flex; align-items: center; gap: var(--space-1); border: 0; background: transparent; color: inherit; font: inherit; line-height: inherit; }
.menu-donate { position: relative; color: #e6a23c; }
.menu-donate::after { content: ''; position: absolute; inset: 0; border-radius: var(--radius-sm); pointer-events: none; animation: donate-pulse 2.4s ease-out infinite; }
.menu-donate:hover { background: rgba(230, 162, 60, .12); }
.menu-donate:hover svg { animation: donate-beat .8s ease-in-out infinite; }
@keyframes donate-pulse {
  0% { box-shadow: 0 0 0 0 rgba(230, 162, 60, .5); }
  70% { box-shadow: 0 0 0 8px rgba(230, 162, 60, 0); }
  100% { box-shadow: 0 0 0 0 rgba(230, 162, 60, 0); }
}
@keyframes donate-beat {
  0%, 100% { transform: scale(1); }
  40% { transform: scale(1.25); }
  60% { transform: scale(.95); }
}
.menu-item { display: flex; align-items: center; gap: var(--space-2); min-width: 220px; padding: 0 var(--space-1); }
.menu-label { flex: 1; }
.shortcut { color: var(--text-secondary); font-size: 12px; }
</style>
