<template>
  <el-dialog v-model="visible" :title="t('export.image.title')" width="440px">
    <div class="export-hint">{{ t('export.image.selectHint') }}</div>
    <el-checkbox-group v-model="selectedDiagramIds" class="diagram-options">
      <el-checkbox v-for="diagram in project.diagrams" :key="diagram.id" :value="diagram.id">{{ diagram.name }}</el-checkbox>
    </el-checkbox-group>
    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="busy" @click="exportImages">{{ t('common.export') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { ElMessage } from 'element-plus'
import JSZip from 'jszip'
import { useI18n } from '../../app/i18n'
import { downloadBlob, fileTimestamp, projectBaseName } from '../../app/services/download'
import { useDiagramStore } from '../../app/stores/diagram'
import { useExportStore } from '../../app/stores/export'
import { useOperationLogStore } from '../../app/stores/operationLog'
import { useProjectStore } from '../../app/stores/project'
import type { Oid } from '../../model/types'

const { t } = useI18n()
const project = useProjectStore()
const diagramStore = useDiagramStore()
const exportStore = useExportStore()
const operationLog = useOperationLogStore()
const selectedDiagramIds = ref<Oid[]>([])
const busy = ref(false)

const visible = computed({
  get: () => exportStore.imageDialogVisible,
  set: (value: boolean) => { exportStore.imageDialogVisible = value }
})

function dataUrlToBase64(dataUrl: string): string {
  return dataUrl.slice(dataUrl.indexOf(',') + 1)
}

function dataUrlToBlob(dataUrl: string): Blob {
  const binary = atob(dataUrlToBase64(dataUrl))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: 'image/jpeg' })
}

async function exportImages(): Promise<void> {
  if (selectedDiagramIds.value.length === 0) {
    ElMessage.warning(t('export.image.noDiagrams'))
    return
  }
  const capture = exportStore.captureDiagram
  if (!capture) {
    ElMessage.warning(t('export.image.captureUnavailable'))
    return
  }
  busy.value = true
  const originalDiagramId = diagramStore.activeDiagramId
  const stamp = fileTimestamp()
  const images: Array<{ name: string; dataUrl: string }> = []
  try {
    for (const diagramId of selectedDiagramIds.value) {
      const diagram = project.diagrams.find((item) => item.id === diagramId)
      if (!diagram) {
        continue
      }
      diagramStore.openDiagram(diagramId)
      await nextTick()
      await new Promise((resolve) => setTimeout(resolve, 350))
      images.push({ name: `${diagram.name}_${stamp}.jpg`, dataUrl: await capture() })
    }
    if (images.length === 0) {
      ElMessage.warning(t('export.image.noDiagrams'))
      return
    }
    if (images.length === 1) {
      downloadBlob(dataUrlToBlob(images[0].dataUrl), images[0].name)
    } else {
      const zip = new JSZip()
      images.forEach((image) => zip.file(image.name, dataUrlToBase64(image.dataUrl), { base64: true }))
      const archive = await zip.generateAsync({ type: 'blob' })
      const baseName = projectBaseName(project.currentPath, project.model?.name ?? 'easydm')
      downloadBlob(archive, `${baseName}_${stamp}.zip`)
    }
    operationLog.appendMessage('engineering', 'export', '导出图片', `已导出 ${images.length} 张 ER 图`)
    ElMessage.success(t('export.image.success'))
    visible.value = false
  } catch (error) {
    ElMessage.warning(t('export.image.failed', { reason: error instanceof Error ? error.message : String(error) }))
  } finally {
    if (originalDiagramId) {
      diagramStore.openDiagram(originalDiagramId)
    }
    busy.value = false
  }
}
</script>

<style scoped>
.export-hint { color: var(--text-secondary); font-size: var(--font-small); margin-bottom: var(--space-2); }
.diagram-options { display: flex; flex-direction: column; gap: var(--space-1); max-height: 320px; overflow: auto; padding: var(--space-1); border: 1px solid var(--border-color); border-radius: var(--radius-sm); }
</style>
