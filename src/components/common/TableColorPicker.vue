<template>
  <div class="table-color-picker">
    <el-radio-group v-model="colorMode" size="small" @change="reemitColor">
      <el-radio-button value="solid">纯色</el-radio-button>
      <el-radio-button value="gradient">渐变</el-radio-button>
    </el-radio-group>
    <div v-if="colorMode === 'solid'" class="color-editor">
      <el-color-picker :model-value="solidColor" :teleported="!inlinePanels" @change="setSolidColor" />
      <div class="color-presets">
        <button v-for="preset in solidPresets" :key="preset.value" type="button" class="color-preset" :style="{ background: preset.value }" :title="preset.label" @click="applyColor(preset.value)" />
      </div>
    </div>
    <div v-else class="color-editor">
      <div class="gradient-row">
        <el-color-picker :model-value="gradientStart" :teleported="!inlinePanels" @change="setGradientStart" />
        <span class="gradient-arrow">→</span>
        <el-color-picker :model-value="gradientEnd" :teleported="!inlinePanels" @change="setGradientEnd" />
        <el-select :model-value="gradientAngle" size="small" class="gradient-angle" :teleported="!inlinePanels" @change="setGradientAngle">
          <el-option label="135° 斜向" value="135deg" />
          <el-option label="90° 向右" value="90deg" />
          <el-option label="180° 向下" value="180deg" />
          <el-option label="45° 斜向" value="45deg" />
        </el-select>
      </div>
      <div class="color-presets">
        <button v-for="preset in gradientPresets" :key="preset.value" type="button" class="color-preset" :style="{ background: preset.value }" :title="preset.label" @click="applyColor(preset.value)" />
      </div>
    </div>
    <div class="color-preview" :style="{ background: current || 'transparent' }" />
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'

const props = withDefaults(defineProps<{ modelValue: string; inlinePanels?: boolean }>(), { inlinePanels: false })
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>()

const solidPresets = [
  { label: '浅蓝', value: '#dbeafe' },
  { label: '浅绿', value: '#dcfce7' },
  { label: '浅橙', value: '#ffedd5' },
  { label: '浅紫', value: '#ede9fe' }
]
const gradientPresets = [
  { label: '蓝紫渐变', value: 'linear-gradient(135deg, #dbeafe, #ede9fe)' },
  { label: '绿青渐变', value: 'linear-gradient(135deg, #dcfce7, #cffafe)' },
  { label: '橙粉渐变', value: 'linear-gradient(135deg, #ffedd5, #fce7f3)' }
]

const current = ref('')
const colorMode = ref<'solid' | 'gradient'>('solid')
const solidColor = ref('#ffffff')
const gradientStart = ref('#dbeafe')
const gradientEnd = ref('#ede9fe')
const gradientAngle = ref('135deg')

function parseColor(value: string): { mode: 'solid' | 'gradient'; solid: string; start: string; end: string; angle: string } {
  if (!value.startsWith('linear-gradient(')) {
    return { mode: 'solid', solid: value || '#ffffff', start: gradientStart.value, end: gradientEnd.value, angle: gradientAngle.value }
  }
  const colors = value.match(/#[\da-f]{3,8}/gi) ?? []
  return {
    mode: 'gradient',
    solid: solidColor.value,
    start: colors[0] ?? '#dbeafe',
    end: colors[1] ?? colors[0] ?? '#ede9fe',
    angle: value.match(/\d+deg/)?.[0] ?? '135deg'
  }
}

function commit(value: string): void {
  current.value = value
  emit('update:modelValue', value)
}

function applyColor(value: string): void {
  const parsed = parseColor(value)
  colorMode.value = parsed.mode
  solidColor.value = parsed.solid
  gradientStart.value = parsed.start
  gradientEnd.value = parsed.end
  gradientAngle.value = parsed.angle
  commit(value)
}

function setSolidColor(value: string | null): void {
  solidColor.value = value ?? '#ffffff'
  commit(solidColor.value)
}

function emitGradient(): void {
  commit(`linear-gradient(${gradientAngle.value}, ${gradientStart.value}, ${gradientEnd.value})`)
}

function setGradientStart(value: string | null): void {
  gradientStart.value = value ?? '#dbeafe'
  emitGradient()
}

function setGradientEnd(value: string | null): void {
  gradientEnd.value = value ?? '#ede9fe'
  emitGradient()
}

function setGradientAngle(value: string): void {
  gradientAngle.value = value
  emitGradient()
}

function reemitColor(): void {
  if (colorMode.value === 'solid') {
    commit(solidColor.value)
  } else {
    emitGradient()
  }
}

watch(() => props.modelValue, (value) => {
  const parsed = parseColor(value)
  colorMode.value = parsed.mode
  solidColor.value = parsed.solid
  gradientStart.value = parsed.start
  gradientEnd.value = parsed.end
  gradientAngle.value = parsed.angle
  current.value = value
}, { immediate: true })
</script>

<style scoped>
.table-color-picker { display: flex; flex-direction: column; gap: var(--space-2); width: 100%; }
.color-editor { display: flex; flex-direction: column; gap: var(--space-2); }
.gradient-row { display: flex; align-items: center; gap: var(--space-2); }
.gradient-arrow { color: var(--text-secondary); }
.gradient-angle { width: 120px; }
.color-presets { display: flex; gap: var(--space-2); }
.color-preset { width: 32px; height: 22px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); cursor: pointer; }
.color-preview { height: 20px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); }
</style>
