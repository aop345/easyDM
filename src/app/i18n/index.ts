import { computed } from 'vue'
import { enUS } from './locales/en-US'
import { zhCN } from './locales/zh-CN'
import type { TranslationKey } from './locales/zh-CN'
import { useSettingsStore } from '../stores/settings'

/**
 * 语言包注册表，缺失词条回退简体中文。
 */
const RESOURCES = { 'zh-CN': zhCN, 'en-US': enUS }

export type { TranslationKey } from './locales/zh-CN'

export function translate(key: TranslationKey, language: 'zh-CN' | 'en-US', params?: Record<string, string | number>): string {
  let text = RESOURCES[language][key] ?? zhCN[key]
  if (params) {
    Object.entries(params).forEach(([name, value]) => {
      text = text.split(`{${name}}`).join(String(value))
    })
  }
  return text
}

export function useI18n() {
  const settings = useSettingsStore()
  const language = computed(() => settings.language)
  const t = (key: TranslationKey, params?: Record<string, string | number>): string => translate(key, language.value, params)
  return { t, language }
}
