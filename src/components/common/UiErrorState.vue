<template>
  <div class="ui-error">
    <CircleAlert class="ui-error-icon" :size="20" />
    <div class="ui-error-body">
      <div class="ui-error-title">{{ title }}</div>
      <div><b>{{ t('common.reason') }}：</b>{{ reason }}</div>
      <div v-if="location"><b>{{ t('common.location') }}：</b>{{ location }}</div>
      <div v-if="handling"><b>{{ t('common.handle') }}：</b>{{ handling }}</div>
      <slot />
    </div>
    <el-button v-if="locatable" link size="small" @click="emit('locate')">定位</el-button>
  </div>
</template>

<script setup lang="ts">
import { CircleAlert } from 'lucide-vue-next'
import { useI18n } from '../../app/i18n'

defineProps<{
  title: string
  reason: string
  location?: string
  handling?: string
  locatable?: boolean
}>()

const emit = defineEmits<{ locate: [] }>()
const { t } = useI18n()
</script>

<style scoped>
.ui-error { display: flex; align-items: flex-start; gap: var(--space-2); padding: var(--space-2); border: 1px solid var(--error-color); border-radius: var(--radius-sm); background: color-mix(in srgb, var(--error-color) 8%, var(--panel-bg)); font-size: var(--font-small); line-height: 1.6; }
.ui-error-icon { color: var(--error-color); flex: none; margin-top: 2px; }
.ui-error-body { flex: 1; min-width: 0; }
.ui-error-title { font-weight: 600; color: var(--error-color); margin-bottom: var(--space-1); }
</style>
