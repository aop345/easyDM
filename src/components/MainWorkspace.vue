<template>
  <div class="main-workspace">
    <div class="workspace-row">
      <aside v-show="layout.leftVisible" class="side-panel panel" :style="{ width: `${layout.leftWidth}px` }">
        <LeftExplorer />
      </aside>
      <PanelDivider v-if="layout.leftVisible" direction="vertical" @resize="resizeLeft" />
      <section class="center-panel">
        <CenterWorkspace />
      </section>
      <PanelDivider v-if="layout.rightVisible" direction="vertical" @resize="resizeRight" />
      <aside v-show="layout.rightVisible" class="side-panel panel" :style="{ width: `${layout.rightWidth}px` }">
        <RightInspector />
      </aside>
    </div>
    <PanelDivider v-if="layout.bottomVisible" direction="horizontal" @resize="resizeBottom" />
    <footer v-show="layout.bottomVisible" class="bottom-panel panel" :style="{ height: `${layout.bottomHeight}px` }">
      <BottomPanel />
    </footer>
  </div>
</template>

<script setup lang="ts">
import { useLayoutStore } from '../app/stores/layout'
import BottomPanel from './BottomPanel.vue'
import CenterWorkspace from './CenterWorkspace.vue'
import LeftExplorer from './LeftExplorer.vue'
import PanelDivider from './PanelDivider.vue'
import RightInspector from './RightInspector.vue'

const layout = useLayoutStore()

function resizeLeft(delta: number): void {
  layout.setLeftWidth(layout.leftWidth + delta)
}

function resizeRight(delta: number): void {
  layout.setRightWidth(layout.rightWidth - delta)
}

function resizeBottom(delta: number): void {
  layout.setBottomHeight(layout.bottomHeight - delta)
}
</script>

<style scoped>
.main-workspace { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.workspace-row { flex: 1; min-height: 0; display: flex; }
.side-panel { height: 100%; flex: 0 0 auto; min-width: 0; overflow: hidden; }
.center-panel { flex: 1; min-width: 0; min-height: 0; overflow: hidden; }
.bottom-panel { flex: 0 0 auto; width: 100%; overflow: hidden; }
</style>
