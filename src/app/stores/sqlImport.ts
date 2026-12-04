import { defineStore } from 'pinia'

export const useSqlImportStore = defineStore('sqlImport', {
  state: () => ({
    wizardVisible: false,
    wizardToken: 0
  }),
  actions: {
    openWizard(): void {
      this.wizardVisible = true
      this.wizardToken += 1
    },
    closeWizard(): void {
      this.wizardVisible = false
    }
  }
})
