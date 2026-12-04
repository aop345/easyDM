<template>
  <div class="canvas-toolbar">
    <el-tooltip content="选择工具 (V)：左键拖动画布平移" placement="bottom">
      <el-button size="small" :type="canvas.tool === 'select' ? 'primary' : 'default'" @click="canvas.setTool('select')"><MousePointer2 :size="14" /></el-button>
    </el-tooltip>
    <el-tooltip content="关系创建工具 (R)：从字段连接点拖拽到目标字段" placement="bottom">
      <el-button size="small" :type="canvas.tool === 'relation' ? 'primary' : 'default'" @click="setRelationTool"><GitBranch :size="14" /></el-button>
    </el-tooltip>
    <el-tooltip content="建表工具 (T)：点击画布指定位置创建表" placement="bottom">
      <el-button size="small" :type="canvas.tool === 'createTable' ? 'primary' : 'default'" @click="setCreateTableTool"><Table2 :size="14" /></el-button>
    </el-tooltip>
    <el-popover v-model:visible="paintPopoverVisible" placement="bottom" :width="320" trigger="click">
      <template #reference>
        <el-button size="small" :type="canvas.tool === 'paint' ? 'primary' : 'default'" title="油漆桶 (B)：选择颜色后点击表节点" @click="canvas.setTool('paint')"><PaintBucket :size="14" /></el-button>
      </template>
      <div class="paint-popover">
        <div class="paint-title">油漆桶颜色</div>
        <TableColorPicker :model-value="canvas.paintColor" inline-panels @update:model-value="canvas.setPaintColor" />
        <el-button size="small" type="primary" @click="paintPopoverVisible = false">点击表节点应用颜色</el-button>
      </div>
    </el-popover>
    <span class="divider"></span>
    <el-tooltip content="放大 Ctrl/Cmd + +" placement="bottom"><el-button size="small" @click="canvas.requestZoom(0.2)"><ZoomIn :size="14" /></el-button></el-tooltip>
    <el-tooltip content="缩小 Ctrl/Cmd + -" placement="bottom"><el-button size="small" @click="canvas.requestZoom(-0.2)"><ZoomOut :size="14" /></el-button></el-tooltip>
    <el-tooltip content="适应画布 Ctrl/Cmd + 0" placement="bottom"><el-button size="small" @click="canvas.requestFit()"><Maximize :size="14" /></el-button></el-tooltip>
    <span class="divider"></span>
    <el-tooltip content="自动布局（执行前确认）" placement="bottom"><el-button size="small" @click="canvas.requestAutoLayout()"><LayoutGrid :size="14" /></el-button></el-tooltip>
    <el-tooltip content="显示网格" placement="bottom"><el-button size="small" :type="showGrid ? 'primary' : 'default'" @click="toggleGrid"><Grid :size="14" /></el-button></el-tooltip>
    <el-tooltip content="画布设置" placement="bottom"><el-button size="small" @click="canvas.openSettings()"><Settings :size="14" /></el-button></el-tooltip>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { GitBranch, Grid, LayoutGrid, Maximize, MousePointer2, PaintBucket, Settings, Table2, ZoomIn, ZoomOut } from 'lucide-vue-next'
import { createSetDiagramDisplaySettingsCommand } from '../../app/command'
import { createId } from '../../model/factory'
import { useCanvasStore } from '../../app/stores/canvas'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'
import TableColorPicker from '../common/TableColorPicker.vue'

const project = useProjectStore()
const diagramStore = useDiagramStore()
const canvas = useCanvasStore()
const paintPopoverVisible = ref(false)

const showGrid = computed(() => diagramStore.activeDiagram?.displaySettings.showGrid ?? true)

function setRelationTool(): void {
  canvas.setTool('relation')
  ElMessage.info('请从源字段右侧连接点拖拽到目标字段左侧连接点。')
}

function setCreateTableTool(): void {
  canvas.setTool('createTable')
  ElMessage.info('请点击画布上的目标位置创建新表。')
}

function toggleGrid(): void {
  if (!diagramStore.activeDiagramId) {
    return
  }
  project.execute(createSetDiagramDisplaySettingsCommand(createId(), diagramStore.activeDiagramId, { showGrid: !showGrid.value }))
}
</script>

<style scoped>
.canvas-toolbar { position: absolute; top: var(--space-2); left: 50%; transform: translateX(-50%); z-index: 5; display: flex; align-items: center; gap: var(--space-1); padding: var(--space-1); border: 1px solid var(--border-color); border-radius: var(--radius-md); background: var(--floating-bg); box-shadow: var(--shadow-sm); }
.divider { width: 1px; height: 20px; margin: 0 var(--space-1); background: var(--border-color); }
.paint-popover { display: flex; flex-direction: column; gap: var(--space-2); }
.paint-title { font-weight: 600; }
:deep(.el-button) { padding: 6px; }
</style>
