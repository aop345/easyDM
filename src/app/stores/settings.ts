import { defineStore } from 'pinia'
import type { LanguageCode, ThemeMode } from '../types'
import { writeRecentProjects } from '../services/project-runtime'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../services/settings-service'
import { applyFontScale, applyTheme } from '../services/theme-service'
import type { AppSettings } from '../services/settings-service'

/**
 * 全局设置的响应式镜像。
 */
export const useSettingsStore = defineStore('settings', {
  state: () => ({
    ...loadSettings(),
    settingsWindowVisible: false,
    settingsWindowToken: 0,
    settingsWindowCategory: 'general',
    connectionScope: 'global' as 'global' | 'project'
  }),
  actions: {
    currentSettings(): AppSettings {
      return {
        restoreLastProject: this.restoreLastProject,
        autoSave: this.autoSave,
        recentProjectCount: this.recentProjectCount,
        recentProjects: [...this.recentProjects],
        fontSize: this.fontSize,
        theme: this.theme,
        nodeStyle: this.nodeStyle,
        fieldDisplayMode: this.fieldDisplayMode,
        language: this.language,
        llmEndpoint: this.llmEndpoint,
        llmApiKeyRef: this.llmApiKeyRef,
        llmModel: this.llmModel,
        llmTimeoutSeconds: this.llmTimeoutSeconds,
        llmContextScope: this.llmContextScope,
        aiOperationLogEnabled: this.aiOperationLogEnabled,
        shortcutOverrides: { ...this.shortcutOverrides }
      }
    },
    persist(): void {
      saveSettings(this.currentSettings())
      applyTheme(this.theme)
      applyFontScale(this.fontSize)
    },
    applySettings(settings: AppSettings): void {
      Object.assign(this, settings, { shortcutOverrides: { ...settings.shortcutOverrides } })
      this.persist()
    },
    setTheme(theme: ThemeMode): void {
      this.theme = theme
      this.persist()
    },
    setLanguage(language: LanguageCode): void {
      this.language = language
      this.persist()
    },
    setAutoSave(enabled: boolean): void {
      this.autoSave = enabled
      this.persist()
    },
    addRecentProject(path: string): void {
      this.recentProjects = [path, ...this.recentProjects.filter((item) => item !== path)].slice(0, this.recentProjectCount)
      this.persist()
      writeRecentProjects(this.recentProjects)
    },
    setRecentProjects(paths: string[]): void {
      this.recentProjects = paths.slice(0, this.recentProjectCount)
      this.persist()
      writeRecentProjects(this.recentProjects)
    },
    openSettingsWindow(category = 'general', scope: 'global' | 'project' = 'global'): void {
      this.settingsWindowCategory = category
      this.connectionScope = scope
      this.settingsWindowVisible = true
      this.settingsWindowToken += 1
    },
    closeSettingsWindow(): void {
      this.settingsWindowVisible = false
    },
    reset(): void {
      Object.assign(this, DEFAULT_SETTINGS, { shortcutOverrides: {}, recentProjects: [] })
      this.persist()
      writeRecentProjects([])
    }
  }
})
