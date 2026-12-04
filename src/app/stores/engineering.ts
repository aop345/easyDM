import { defineStore } from 'pinia'
import type { DdlGenerationResult } from '../../model/ddl'

/**
 * 正向与逆向工程结果缓存入口。
 */
export const useEngineeringStore = defineStore('engineering', {
  state: () => ({
    wizardVisible: false,
    wizardToken: 0,
    lastResult: null as DdlGenerationResult | null,
    lastFingerprint: null as string | null
  }),
  actions: {
    openWizard(): void {
      this.wizardVisible = true
      this.wizardToken += 1
    },
    closeWizard(): void {
      this.wizardVisible = false
    },
    setResult(result: DdlGenerationResult, fingerprint: string): void {
      this.lastResult = result
      this.lastFingerprint = fingerprint
    },
    clearResult(): void {
      this.lastResult = null
      this.lastFingerprint = null
    }
  }
})
