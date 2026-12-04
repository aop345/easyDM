import { defineStore } from 'pinia'
import { createId } from '../../model/factory'
import type { AiContextScope, AiResponseMode } from '../ai/types'
import { useSettingsStore } from './settings'

export type AiLogPhase = 'send' | 'receive' | 'process' | 'apply' | 'cancel' | 'error'

export interface AiOperationLogEntry {
  id: string
  timestamp: string
  phase: AiLogPhase
  mode: AiResponseMode
  scope: AiContextScope
  detail: string
  success: boolean
}

export type AiOperationLogInput = Omit<AiOperationLogEntry, 'id' | 'timestamp'>

const MAX_LOG_ENTRIES = 200
const MAX_DETAIL_CHARS = 20000

function truncate(text: string): string {
  return text.length > MAX_DETAIL_CHARS ? `${text.slice(0, MAX_DETAIL_CHARS)}…` : text
}

/**
 * AI 助手请求与处理过程的本地日志，不作为撤销数据源。
 */
export const useAiOperationLogStore = defineStore('aiOperationLog', {
  state: () => ({
    entries: [] as AiOperationLogEntry[]
  }),
  getters: {
    count: (state) => state.entries.length
  },
  actions: {
    append(input: AiOperationLogInput): void {
      if (!useSettingsStore().aiOperationLogEnabled) {
        return
      }
      this.entries.push({
        ...input,
        detail: truncate(input.detail),
        id: createId(),
        timestamp: new Date().toISOString()
      })
      if (this.entries.length > MAX_LOG_ENTRIES) {
        this.entries.splice(0, this.entries.length - MAX_LOG_ENTRIES)
      }
    },
    clear(): void {
      this.entries = []
    }
  }
})
