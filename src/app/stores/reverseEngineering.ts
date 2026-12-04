import { defineStore } from 'pinia'
import { listConnectionProfiles } from '../services/connection-profile-service'
import type { DatabaseConnectionConfig } from '../../model/types'
import type { ReverseImportPreview } from '../services/reverse-engineering-service'
import { useProjectStore } from './project'

/**
 * 逆向工程向导的跨步骤草稿状态入口。
 */
export const useReverseEngineeringStore = defineStore('reverseEngineering', {
  state: () => ({
    wizardVisible: false,
    wizardToken: 0,
    preselectedConnectionId: '' as string,
    savedConnections: listConnectionProfiles() as DatabaseConnectionConfig[],
    lastPreview: null as ReverseImportPreview | null
  }),
  getters: {
    connections(state): DatabaseConnectionConfig[] {
      return [...state.savedConnections, ...(useProjectStore().document?.connections ?? [])]
    }
  },
  actions: {
    openWizard(connectionId = ''): void {
      this.preselectedConnectionId = connectionId
      this.wizardVisible = true
      this.wizardToken += 1
    },
    closeWizard(): void {
      this.wizardVisible = false
    },
    refreshConnections(): void {
      this.savedConnections = listConnectionProfiles()
    },
    setPreview(preview: ReverseImportPreview): void {
      this.lastPreview = preview
    },
    clearPreview(): void {
      this.lastPreview = null
    }
  }
})
