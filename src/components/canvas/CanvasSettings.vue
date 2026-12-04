<template>
  <el-dialog v-model="visible" title="画布设置" width="420px">
    <el-form label-position="top">
      <el-form-item label="节点显示密度">
        <el-select v-model="form.density" style="width: 100%">
          <el-option label="紧凑" value="compact" />
          <el-option label="平衡" value="balanced" />
          <el-option label="详细" value="detailed" />
        </el-select>
      </el-form-item>
      <el-form-item label="默认节点宽度">
        <el-input-number v-model="form.defaultNodeWidth" :min="MIN_NODE_WIDTH" :max="MAX_NODE_WIDTH" :step="10" />
      </el-form-item>
      <el-form-item label="默认节点高度">
        <el-input-number v-model="form.defaultNodeHeight" :min="120" :max="600" :step="20" />
      </el-form-item>
      <el-form-item label="默认展示字段数">
        <el-input-number v-model="form.fieldDisplayLimit" :min="1" :max="100" :step="1" />
      </el-form-item>
      <el-form-item label="显示选项">
        <el-checkbox v-model="form.showGrid">显示网格</el-checkbox>
        <el-checkbox v-model="form.showFieldTypes">显示字段类型</el-checkbox>
        <el-checkbox v-model="form.showNullability">显示空值约束</el-checkbox>
        <el-checkbox v-model="form.showComments">显示表注释</el-checkbox>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { MAX_NODE_WIDTH, MIN_NODE_WIDTH } from '../../model/constants'
import type { NodeDisplayDensity } from '../../model/types'
import { createSetDiagramDisplaySettingsCommand } from '../../app/command'
import { createId } from '../../model/factory'
import { useCanvasStore } from '../../app/stores/canvas'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'

const project = useProjectStore()
const diagramStore = useDiagramStore()
const canvas = useCanvasStore()

const visible = computed({
  get: () => canvas.settingsVisible,
  set: (value) => { canvas.settingsVisible = value }
})

const form = reactive({
  density: 'balanced' as NodeDisplayDensity,
  defaultNodeWidth: 280,
  defaultNodeHeight: 200,
  fieldDisplayLimit: 12,
  showGrid: true,
  showFieldTypes: true,
  showNullability: true,
  showComments: false
})

watch(visible, (open) => {
  if (!open || !diagramStore.activeDiagram) {
    return
  }
  Object.assign(form, diagramStore.activeDiagram.displaySettings)
})

function save(): void {
  if (!diagramStore.activeDiagramId) {
    return
  }
  const result = project.execute(createSetDiagramDisplaySettingsCommand(createId(), diagramStore.activeDiagramId, { ...form }))
  if (!result?.success) {
    ElMessage.warning(result?.issues[0]?.message ?? '保存画布设置失败。')
    return
  }
  visible.value = false
  ElMessage.success('画布设置已应用到当前 ER 图')
}
</script>

<style scoped>
:deep(.el-checkbox) { margin-right: var(--space-3); }
</style>
