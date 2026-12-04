<template>

  <div class="panel-divider" :class="`is-${direction}`" role="separator" :aria-orientation="direction === 'vertical' ? 'vertical' : 'horizontal'" @pointerdown="onPointerDown"></div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

const props = defineProps<{ direction: 'vertical' | 'horizontal' }>()
const emit = defineEmits<{ resize: [delta: number] }>()

const dragging = ref(false)
let start = 0

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) {
    return
  }
  const current = props.direction === 'vertical' ? event.clientX : event.clientY
  emit('resize', current - start)
  start = current
}

function onPointerUp(): void {
  dragging.value = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  document.body.style.userSelect = ''
}

function onPointerDown(event: PointerEvent): void {
  dragging.value = true
  start = props.direction === 'vertical' ? event.clientX : event.clientY
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  document.body.style.userSelect = 'none'
}

onBeforeUnmount(onPointerUp)
</script>

<style scoped>
.panel-divider { flex: 0 0 4px; background: var(--border-color); transition: background 0.15s; }
.panel-divider.is-vertical { cursor: col-resize; }
.panel-divider.is-horizontal { cursor: row-resize; width: 100%; height: 4px; }
.panel-divider:hover { background: var(--primary-color); }
</style>
