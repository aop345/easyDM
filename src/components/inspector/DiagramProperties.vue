<template>
  <div class="property-panel">
    <template v-if="diagram">
      <div class="object-header">
        <div class="object-name">{{ diagram.name }}</div>
        <div class="object-meta">所属 ER 图 · 当前布局对象</div>
      </div>

      <el-form label-position="top">
        <el-form-item label="ER 图名称">
          <el-input v-model="nameDraft" @change="commitName" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="descriptionDraft" type="textarea" :rows="3" @change="commitDescription" />
        </el-form-item>
        <el-form-item label="目标数据库类型">
          <el-select :model-value="diagram.dialectId" @change="updateDialect">
            <el-option v-for="dialectId in SUPPORTED_DIALECT_IDS" :key="dialectId" :label="DIALECT_LABELS[dialectId]" :value="dialectId" />
          </el-select>
        </el-form-item>
        <el-form-item label="Schema">
          <el-input v-model="schemaDraft" placeholder="输入 Schema 名称" @change="commitSchemaName" />
        </el-form-item>
        <el-form-item label="当前画布缩放">
          <el-input :model-value="`${Math.round(diagram.viewport.zoom * 100)}%`" readonly />
        </el-form-item>
        <el-form-item label="图中表数量">
          <el-input :model-value="String(diagram.tableIds.length)" readonly />
        </el-form-item>
        <el-form-item label="图中关系数量">
          <el-input :model-value="String(edgeCount)" readonly />
        </el-form-item>
      </el-form>

      <div class="section-title">节点显示设置</div>
      <el-form label-position="top">
        <el-form-item label="节点显示密度">
          <el-select :model-value="diagram.displaySettings.density" @change="updateDensity">
            <el-option v-for="density in NODE_DISPLAY_DENSITIES" :key="density" :label="densityLabels[density]" :value="density" />
          </el-select>
        </el-form-item>
        <el-form-item label="网格">
          <el-switch :model-value="diagram.displaySettings.showGrid" @change="updateGrid" />
        </el-form-item>
        <el-form-item label="默认节点宽度">
          <el-input-number :model-value="diagram.displaySettings.defaultNodeWidth" :min="MIN_NODE_WIDTH" :max="MAX_NODE_WIDTH" @change="updateWidth" />
        </el-form-item>
        <el-form-item label="默认展示字段数">
          <el-input-number :model-value="diagram.displaySettings.fieldDisplayLimit" :min="1" :max="100" @change="updateFieldLimit" />
        </el-form-item>
      </el-form>

      <div class="source-note">模型来源：{{ project.model?.name ?? '未打开项目' }}。表结构属于 PDM；图下的表使用本图 Schema 生成 SQL。</div>
    </template>
    <div v-else class="empty-state">请先打开一张 ER 图。</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { DIALECT_LABELS, MAX_NODE_WIDTH, MIN_NODE_WIDTH, NODE_DISPLAY_DENSITIES, SUPPORTED_DIALECT_IDS } from '../../model/constants'
import { deriveDiagramEdges } from '../../model/diagram'
import { createId } from '../../model/factory'
import { createDebouncedCommit } from '../../app/services/input-commit'
import { createClearDiagramSchemaCommand, createDiagramPropertiesCommand, createEnsureDiagramSchemaCommand, createSetDiagramDisplaySettingsCommand, createUpdateSchemaNameCommand } from '../../app/command'
import type { DatabaseDialectId, NodeDisplayDensity } from '../../model/types'
import { useDiagramStore } from '../../app/stores/diagram'
import { useProjectStore } from '../../app/stores/project'

const project = useProjectStore()
const diagramStore = useDiagramStore()

const nameDraft = ref('')
const descriptionDraft = ref('')
const schemaDraft = ref('')
const densityLabels = { compact: '紧凑', balanced: '平衡', detailed: '详细' }

const diagram = computed(() => diagramStore.activeDiagram)
const schemaName = computed(() => project.model?.schemas.find((schema) => schema.id === diagram.value?.schemaId)?.name ?? '')
const edgeCount = computed(() => diagram.value && project.model ? deriveDiagramEdges(project.model, diagram.value).length : 0)

const commitName = createDebouncedCommit(300, (value: string) => {
  if (!diagram.value || !value.trim() || value === diagram.value.name) {
    return
  }
  project.execute(createDiagramPropertiesCommand(createId(), diagram.value.id, { name: value.trim() }))
})

const commitDescription = createDebouncedCommit(300, (value: string) => {
  if (!diagram.value || value === diagram.value.description) {
    return
  }
  project.execute(createDiagramPropertiesCommand(createId(), diagram.value.id, { description: value }))
})

watch(() => diagram.value?.name, (value) => {
  if (typeof value === 'string') {
    nameDraft.value = value
  }
}, { immediate: true })

watch(() => diagram.value?.description, (value) => {
  if (typeof value === 'string') {
    descriptionDraft.value = value
  }
}, { immediate: true })

watch(schemaName, (value) => { schemaDraft.value = value }, { immediate: true })

function updateDialect(value: DatabaseDialectId): void {
  if (diagram.value && value !== diagram.value.dialectId) {
    project.execute(createDiagramPropertiesCommand(createId(), diagram.value.id, { dialectId: value }))
  }
}

function commitSchemaName(): void {
  const current = diagram.value
  if (!current) {
    return
  }
  const name = schemaDraft.value.trim()
  if (name === schemaName.value) {
    return
  }
  const command = !name
    ? createClearDiagramSchemaCommand(createId(), current.id)
    : current.schemaId
      ? createUpdateSchemaNameCommand(createId(), current.schemaId, name)
      : createEnsureDiagramSchemaCommand(createId(), current.id, name)
  project.execute(command)
}

function updateDensity(value: NodeDisplayDensity): void {
  if (diagram.value) {
    project.execute(createSetDiagramDisplaySettingsCommand(createId(), diagram.value.id, { density: value }))
  }
}

function updateGrid(value: boolean): void {
  if (diagram.value) {
    project.execute(createSetDiagramDisplaySettingsCommand(createId(), diagram.value.id, { showGrid: value }))
  }
}

function updateWidth(value: number): void {
  if (diagram.value) {
    project.execute(createSetDiagramDisplaySettingsCommand(createId(), diagram.value.id, { defaultNodeWidth: value }))
  }
}

function updateFieldLimit(value: number): void {
  if (diagram.value) {
    project.execute(createSetDiagramDisplaySettingsCommand(createId(), diagram.value.id, { fieldDisplayLimit: value }))
  }
}

watch(nameDraft, (value) => commitName(value))
watch(descriptionDraft, (value) => commitDescription(value))
</script>

<style scoped>
@import '../inspector/inspector.css';
</style>
