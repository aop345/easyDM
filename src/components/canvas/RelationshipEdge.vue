<template>
  <BaseEdge :path="path[0]" :marker-end="markerEnd" :style="edgeStyle" class="relationship-edge" @click="selectRelationship" @mouseenter="hovered = true" @mouseleave="hovered = false" />
  <EdgeLabelRenderer>
    <div v-if="hovered || selected" class="edge-label" :style="labelStyle">
      <span class="cardinality">{{ data.cardinality }}</span>
      <span>{{ data.name }}</span>
      <span class="cardinality">{{ data.cardinality }}</span>
    </div>
  </EdgeLabelRenderer>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath } from '@vue-flow/core'
import { useDiagramStore } from '../../app/stores/diagram'
import { useSettingsStore } from '../../app/stores/settings'
import { useSelectionStore } from '../../app/stores/selection'
import type { RelationshipEdgeData } from './types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  sourcePosition: string
  targetPosition: string
  markerEnd?: string
  selected: boolean
  data: RelationshipEdgeData
}>()

const diagramStore = useDiagramStore()
const settings = useSettingsStore()
const selection = useSelectionStore()

const hovered = ref(false)
const path = computed(() => getSmoothStepPath({
  sourceX: props.sourceX,
  sourceY: props.sourceY,
  targetX: props.targetX,
  targetY: props.targetY,
  centerY: (props.sourceY + props.targetY) / 2 + props.data.edgeOffset,
  sourcePosition: props.sourcePosition as never,
  targetPosition: props.targetPosition as never
}))

function themeColor(variable: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim() || fallback
}

const edgeStyle = computed(() => {
  void settings.theme
  return {
    stroke: props.selected
      ? themeColor('--primary-color', '#3478f6')
      : hovered.value
        ? themeColor('--warning-color', '#d99021')
        : themeColor('--edge-color', '#8d9bb1'),
    strokeWidth: props.selected || hovered.value ? 3.5 : 2.5,
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round'
  }
})

const labelStyle = computed(() => ({
  transform: `translate(-50%, -50%) translate(${path.value[1]}px, ${path.value[2]}px)`
}))

function selectRelationship(): void {
  selection.selectRelationship(props.data.foreignKeyId)
  diagramStore.setInspectorTab('properties')
}
</script>

<style scoped>
.relationship-edge { cursor: pointer; }
.edge-label { position: absolute; display: flex; align-items: center; gap: var(--space-1); padding: 2px var(--space-2); border: 1px solid var(--border-color); border-radius: var(--radius-sm); background: var(--panel-bg); box-shadow: var(--shadow-sm); font-size: 11px; pointer-events: all; }
.cardinality { color: var(--primary-color); font-weight: 600; }
</style>
