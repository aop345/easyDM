<template>
  <div class="app-layout" :style="cssVars">
    <AppTitleBar />
    <AppMenuBar />
    <AppToolbar />
    <WelcomePage v-if="!project.document" />
    <MainWorkspace v-else />
    <StatusBar />
    <ForwardEngineeringWizard />
    <ReverseEngineeringWizard />
    <ExportSqlDialog />
    <ExportImagesDialog />
    <SqlImportWizard />
    <SettingsWindow />
    <HelpDialogs />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import AppMenuBar from './AppMenuBar.vue'
import AppTitleBar from './AppTitleBar.vue'
import AppToolbar from './AppToolbar.vue'
import ExportImagesDialog from './engineering/ExportImagesDialog.vue'
import ExportSqlDialog from './engineering/ExportSqlDialog.vue'
import ForwardEngineeringWizard from './engineering/ForwardEngineeringWizard.vue'
import HelpDialogs from './HelpDialogs.vue'
import MainWorkspace from './MainWorkspace.vue'
import ReverseEngineeringWizard from './engineering/ReverseEngineeringWizard.vue'
import SettingsWindow from './settings/SettingsWindow.vue'
import SqlImportWizard from './engineering/SqlImportWizard.vue'
import StatusBar from './StatusBar.vue'
import WelcomePage from './WelcomePage.vue'
import { LAYOUT_CSS_VARIABLES } from '../app/layout-metrics'
import { LayoutSettingsService } from '../app/services/layout-settings-service'
import { confirmUnsavedBeforeAction, openProjectAtPath } from '../app/services/project-actions'
import { readRecentProjects } from '../app/services/project-runtime'
import { watchSystemTheme } from '../app/services/theme-service'
import { useLayoutStore } from '../app/stores/layout'
import { useProjectStore } from '../app/stores/project'
import { useSettingsStore } from '../app/stores/settings'
import { useWorkspaceActions } from '../app/workspace-actions'

const layout = useLayoutStore()
const project = useProjectStore()
const settings = useSettingsStore()
const layoutSettings = new LayoutSettingsService()
const { handleKeydown } = useWorkspaceActions()

interface HostCloseBridge {
  onCloseRequest?: (handler: () => void) => void
  offCloseRequest?: (handler: () => void) => void
  respondClose?: (confirmed: boolean) => Promise<void> | void
}

function hostCloseBridge(): HostCloseBridge | null {
  return (globalThis as unknown as { __EASYDM_FILES__?: HostCloseBridge }).__EASYDM_FILES__ ?? null
}

const cssVars = computed(() => LAYOUT_CSS_VARIABLES)
let hydrated = false
let stopThemeWatch: () => void = () => undefined
let stopHostCloseRequest: (() => void) | null = null

function onResize(): void {
  if (typeof window === 'undefined') {
    return
  }
  layout.applyResponsive(window.innerWidth)
}

const onKeyDown = (event: KeyboardEvent): void => {
  handleKeydown(event)
}

const onBeforeUnload = (event: BeforeUnloadEvent): void => {
  if (!project.isDirty) {
    return
  }
  event.preventDefault()
  event.returnValue = ''
}

const onHostCloseRequest = (): void => {
  void (async () => {
    const confirmed = await confirmUnsavedBeforeAction()
    await hostCloseBridge()?.respondClose?.(confirmed)
  })()
}

onMounted(() => {
  const saved = layoutSettings.load()
  if (saved) {
    layout.applySnapshot(saved)
  }
  onResize()
  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', onKeyDown)
  const host = hostCloseBridge()
  if (host?.onCloseRequest && host.offCloseRequest) {
    host.onCloseRequest(onHostCloseRequest)
    stopHostCloseRequest = () => host.offCloseRequest?.(onHostCloseRequest)
  } else {
    window.addEventListener('beforeunload', onBeforeUnload)
  }
  stopThemeWatch = watchSystemTheme(() => undefined)
  void hydrateRecentProjects()
  hydrated = true
})

async function hydrateRecentProjects(): Promise<void> {
  const saved = await readRecentProjects()
  if (saved !== null) {
    settings.setRecentProjects(saved)
  }
  if (settings.restoreLastProject && settings.recentProjects[0]) {
    void openProjectAtPath(settings.recentProjects[0])
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('beforeunload', onBeforeUnload)
  stopHostCloseRequest?.()
  stopThemeWatch()
})

watch(() => layout.snapshot(), (snapshot) => {
  if (hydrated) {
    layoutSettings.save(snapshot)
  }
}, { deep: true })
</script>

<style scoped>
.app-layout { height: 100%; min-width: 0; display: flex; flex-direction: column; background: var(--app-bg); color: var(--text-primary); overflow: hidden; }
</style>
