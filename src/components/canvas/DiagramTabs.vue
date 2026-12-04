<template>
  <div class="diagram-tabs">
    <el-dropdown v-for="diagram in diagramStore.openDiagrams" :key="diagram.id" trigger="contextmenu" :trigger-keys="[]" popper-class="app-dropdown-popper" @command="(command: string) => onCommand(command, diagram.id)">
      <button type="button" class="diagram-tab" :class="{ active: diagram.id === diagramStore.activeDiagramId }" @click="diagramStore.setActiveDiagram(diagram.id)">
        <span class="tab-name">{{ diagram.name }}</span>
        <span v-if="project.isDirty" class="dirty-mark" title="有未保存修改">•</span>
        <span class="tab-close" role="button" aria-label="关闭标签" @click.stop="diagramStore.closeDiagram(diagram.id)">×</span>
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item command="close">关闭</el-dropdown-item>
          <el-dropdown-item command="rename">重命名</el-dropdown-item>
          <el-dropdown-item command="copy">复制</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <el-dropdown trigger="click" popper-class="app-dropdown-popper" @command="openDiagram">
      <button type="button" class="add-tab" title="打开 ER 图">+</button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-for="diagram in unopenedDiagrams" :key="diagram.id" :command="diagram.id">{{ diagram.name }}</el-dropdown-item>
          <el-dropdown-item v-if="unopenedDiagrams.length === 0" disabled>没有更多 ER 图</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { createCopyDiagramCommand, createRenameDiagramCommand } from '../../app/command'
import { createId } from '../../model/factory'
import type { Oid } from '../../model/types'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'

const project = useProjectStore()
const diagramStore = useDiagramStore()

const unopenedDiagrams = computed(() => project.diagrams.filter((diagram) => !diagramStore.openDiagramIds.includes(diagram.id)))

function openDiagram(diagramId: Oid): void {
  diagramStore.openDiagram(diagramId)
}

async function renameDiagram(diagramId: Oid): Promise<void> {
  const diagram = project.diagrams.find((item) => item.id === diagramId)
  if (!diagram) {
    return
  }
  try {
    const { value } = await ElMessageBox.prompt('请输入新的 ER 图名称', '重命名 ER 图', {
      confirmButtonText: '保存',
      cancelButtonText: '取消',
      inputValue: diagram.name
    })
    const result = project.execute(createRenameDiagramCommand(createId(), diagramId, value.trim()))
    if (!result?.success) {
      ElMessage.warning(result?.issues[0]?.message ?? '重命名失败。')
    }
  } catch {
    return
  }
}

async function copyDiagram(diagramId: Oid): Promise<void> {
  const result = project.execute(createCopyDiagramCommand(createId(), diagramId))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '复制 ER 图失败。')
    return
  }
  ElMessage.info('已复制布局与表引用，未创建新的 PDM 表对象。')
}

async function onCommand(command: string, diagramId: Oid): Promise<void> {
  if (command === 'close') {
    diagramStore.closeDiagram(diagramId)
  } else if (command === 'rename') {
    await renameDiagram(diagramId)
  } else if (command === 'copy') {
    await copyDiagram(diagramId)
  }
}
</script>

<style scoped>
.diagram-tabs { height: 32px; display: flex; align-items: stretch; border-bottom: 1px solid var(--border-color); background: var(--panel-bg); overflow-x: auto; }
.diagram-tab { display: flex; align-items: center; gap: var(--space-1); padding: 0 var(--space-3); border: 0; border-right: 1px solid var(--border-color); background: transparent; cursor: pointer; white-space: nowrap; }
.diagram-tab.active { color: var(--primary-color); background: var(--canvas-bg); box-shadow: inset 0 -2px 0 var(--primary-color); }
.tab-name { max-width: 160px; overflow: hidden; text-overflow: ellipsis; }
.dirty-mark { color: var(--warning-color); font-size: 16px; }
.tab-close { color: var(--text-secondary); padding: 0 2px; }
.add-tab { min-width: 32px; border: 0; background: transparent; cursor: pointer; font-size: 16px; }
.add-tab:hover { color: var(--primary-color); }
</style>
