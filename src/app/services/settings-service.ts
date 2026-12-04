import type { LanguageCode, ThemeMode } from '../types'

/**
 * 普通配置文件禁止保存密码与 API Key。
 */
const SETTINGS_KEY = 'easydm.settings.v1'

export type NodeStyle = 'classic' | 'rounded' | 'compact'
export type FieldDisplayMode = 'compact' | 'balanced' | 'detailed'
export type LlmContextScope = 'currentTable' | 'currentDiagram'

export interface AppSettings {
  restoreLastProject: boolean
  autoSave: boolean
  recentProjectCount: number
  recentProjects: string[]
  fontSize: number
  theme: ThemeMode
  nodeStyle: NodeStyle
  fieldDisplayMode: FieldDisplayMode
  language: LanguageCode
  llmEndpoint: string
  llmApiKeyRef: string
  llmModel: string
  llmTimeoutSeconds: number
  llmContextScope: LlmContextScope
  aiOperationLogEnabled: boolean
  shortcutOverrides: Record<string, string>
}

/**
 * 缺少字段时补齐默认值，凭据项只保存引用。
 */
export const DEFAULT_SETTINGS: AppSettings = {
  restoreLastProject: true,
  autoSave: false,
  recentProjectCount: 10,
  recentProjects: [],
  fontSize: 13,
  theme: 'system',
  nodeStyle: 'rounded',
  fieldDisplayMode: 'balanced',
  language: 'zh-CN',
  llmEndpoint: '',
  llmApiKeyRef: '',
  llmModel: '',
  llmTimeoutSeconds: 300,
  llmContextScope: 'currentDiagram',
  aiOperationLogEnabled: false,
  shortcutOverrides: {}
}

export interface SettingsIssue {
  field: keyof AppSettings
  message: string
}

/**
 * 设置与项目文件分离；配置损坏时回退默认值，避免影响启动。
 */
export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) {
      return { ...DEFAULT_SETTINGS }
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings> & { llmContextScope?: string }
    const known = Object.fromEntries(Object.entries(parsed).filter(([key]) => key in DEFAULT_SETTINGS)) as Partial<AppSettings>
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...known, shortcutOverrides: { ...known.shortcutOverrides }, recentProjects: [...(known.recentProjects ?? [])] }
    if (parsed.llmContextScope !== 'currentTable' && parsed.llmContextScope !== 'currentDiagram') {
      merged.llmContextScope = DEFAULT_SETTINGS.llmContextScope
    }
    return merged
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: AppSettings): void {
  const safe: AppSettings = { ...settings, shortcutOverrides: { ...settings.shortcutOverrides }, llmApiKeyRef: settings.llmApiKeyRef }
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(safe))
}

/**
 * 禁止把明文密码或 API Key 写入普通配置。
 */
export function validateSettings(settings: AppSettings): SettingsIssue[] {
  const issues: SettingsIssue[] = []
  if (settings.recentProjectCount < 1 || settings.recentProjectCount > 100) {
    issues.push({ field: 'recentProjectCount', message: '最近项目数量需在 1 到 100 之间。' })
  }
  if (settings.fontSize < 11 || settings.fontSize > 20) {
    issues.push({ field: 'fontSize', message: '字体大小需在 11 到 20 之间。' })
  }
  if (settings.llmTimeoutSeconds < 1 || settings.llmTimeoutSeconds > 600) {
    issues.push({ field: 'llmTimeoutSeconds', message: 'LLM 请求超时需在 1 到 600 秒之间。' })
  }
  if (settings.llmEndpoint && !/^https?:\/\//i.test(settings.llmEndpoint)) {
    issues.push({ field: 'llmEndpoint', message: 'LLM API 地址需以 http:// 或 https:// 开头。' })
  }
  return issues
}
