import { defineStore } from 'pinia'
import { validateDiagrams, validateModel } from '../../model'
import type { Diagram, Model, PdmProjectDocument, ValidationIssue } from '../../model/types'

/**
 * 当前校验结果的展示状态入口。
 */
export const useValidationStore = defineStore('validation', {
  state: () => ({
    issues: [] as ValidationIssue[],
    lastValidatedAt: null as string | null
  }),
  getters: {
    errorCount: (state) => state.issues.filter((issue) => issue.level === 'error').length,
    warningCount: (state) => state.issues.filter((issue) => issue.level === 'warning').length,
    infoCount: (state) => state.issues.filter((issue) => issue.level === 'info').length,
    valid: (state) => state.issues.every((issue) => issue.level !== 'error')
  },
  actions: {
    setIssues(issues: ValidationIssue[]): void {
      this.issues = issues
      this.lastValidatedAt = new Date().toISOString()
    },
    refreshFromProject(document: PdmProjectDocument | null): void {
      if (!document) {
        this.clear()
        return
      }
      const modelIssues = validateModel(document.model).issues
      const diagramIssues = validateDiagrams(document.model, document.diagrams).issues
      this.setIssues([...modelIssues, ...diagramIssues])
    },
    refreshModel(model: Model): void {
      this.setIssues(validateModel(model).issues)
    },
    refreshDiagrams(model: Model, diagrams: Diagram[]): void {
      this.setIssues(validateDiagrams(model, diagrams).issues)
    },
    clear(): void {
      this.issues = []
      this.lastValidatedAt = null
    }
  }
})
