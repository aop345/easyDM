<template>
  <div class="ui-loading" :class="{ overlay }">
    <LoaderCircle class="ui-loading-icon" :size="20" />
    <span>{{ message }}</span>
    <slot />
  </div>
</template>

<script setup lang="ts">
import { LoaderCircle } from 'lucide-vue-next'

withDefaults(defineProps<{
  message: string
  overlay?: boolean
}>(), { overlay: false })
</script>

<style scoped>
.ui-loading { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); color: var(--text-secondary); font-size: var(--font-small); }
.ui-loading.overlay { position: absolute; inset: 0; z-index: 20; background: color-mix(in srgb, var(--panel-bg) 82%, transparent); backdrop-filter: blur(2px); }
.ui-loading-icon { color: var(--primary-color); animation: ui-spin 0.9s linear infinite; }
@keyframes ui-spin { to { transform: rotate(360deg); } }
</style>
