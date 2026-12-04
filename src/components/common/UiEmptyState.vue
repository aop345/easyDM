<template>
  <div class="ui-empty" :class="{ compact }">
    <component :is="icon" v-if="icon" class="ui-empty-icon" :size="compact ? 20 : 28" />
    <div v-if="title" class="ui-empty-title">{{ title }}</div>
    <div v-if="description" class="ui-empty-desc">{{ description }}</div>
    <slot />
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'

withDefaults(defineProps<{
  title?: string
  description?: string
  icon?: Component
  compact?: boolean
}>(), { compact: false })
</script>

<style scoped>
.ui-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-2); padding: var(--space-6); color: var(--text-secondary); text-align: center; }
.ui-empty.compact { padding: var(--space-3); }
.ui-empty-icon { color: var(--primary-color); opacity: 0.8; }
.ui-empty-title { color: var(--text-primary); font-size: var(--font-panel); font-weight: 600; }
.ui-empty-desc { max-width: 520px; font-size: var(--font-small); line-height: 1.6; }
</style>
