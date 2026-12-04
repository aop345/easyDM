<template>
  <span class="save-status" :class="status">
    <span class="dot" />
    {{ t(`save.${status}` as Parameters<typeof t>[0]) }}
    <span v-if="showTime && lastSavedAt" class="time">· {{ lastSavedAt }}</span>
  </span>
</template>

<script setup lang="ts">
import { useI18n } from '../../app/i18n'
import type { SaveStatus } from '../../app/types'

withDefaults(defineProps<{
  status: SaveStatus
  lastSavedAt?: string | null
  showTime?: boolean
}>(), { lastSavedAt: null, showTime: false })

const { t } = useI18n()
</script>

<style scoped>
.save-status { display: inline-flex; align-items: center; gap: var(--space-1); font-size: var(--font-status); color: var(--text-secondary); }
.dot { width: 6px; height: 6px; border-radius: 50%; background: var(--text-secondary); }
.dot.saved { background: var(--success-color); }
.dot.saving { background: var(--primary-color); }
.dot.dirty { background: var(--warning-color); }
.dot.error { background: var(--error-color); }
.time { opacity: 0.75; }
</style>
