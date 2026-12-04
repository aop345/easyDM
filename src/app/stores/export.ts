import { defineStore } from 'pinia'

type DiagramCapture = () => Promise<string>

export const useExportStore = defineStore('export', {
  state: () => ({
    sqlDialogVisible: false,
    imageDialogVisible: false,
    captureDiagram: null as DiagramCapture | null
  }),
  actions: {
    openSqlDialog(): void {
      this.sqlDialogVisible = true
    },
    openImageDialog(): void {
      this.imageDialogVisible = true
    },
    registerCapture(capture: DiagramCapture | null): void {
      this.captureDiagram = capture
    }
  }
})
