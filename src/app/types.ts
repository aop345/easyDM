import type { Oid } from '../model/types'

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error'

export type InspectorTab = 'properties' | 'ai'

export type TableInspectorSection = 'basic' | 'fields' | 'constraints' | 'ai'

export type BottomPanelTab = 'problems' | 'sql' | 'logs' | 'aiLogs'

export type ThemeMode = 'light' | 'dark' | 'system'

export type LanguageCode = 'zh-CN' | 'en-US'

export type SelectionState =
  | { kind: 'none' }
  | { kind: 'table'; tableId: Oid }
  | { kind: 'column'; tableId: Oid; columnId: Oid }
  | { kind: 'relationship'; foreignKeyId: Oid }
  | { kind: 'multiple'; tableIds: Oid[] }

export type InspectorView = 'diagram' | 'table' | 'column' | 'relationship' | 'batch'

export interface OperationLogEntry {
  id: string
  timestamp: string
  category: string
  action: string
  label: string
  success: boolean
  issueCount: number
  message?: string
}

export interface LoadingState {
  [key: string]: boolean
}
