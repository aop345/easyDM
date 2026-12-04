import type { ThemeMode } from '../types'
import { loadSettings } from './settings-service'

export type ResolvedTheme = 'light' | 'dark'

function prefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'system') {
    return prefersDark() ? 'dark' : 'light'
  }
  return mode
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') {
    return
  }
  const resolved = resolveTheme(mode)
  document.documentElement.setAttribute('data-theme', resolved)
  document.documentElement.setAttribute('data-theme-mode', mode)
  document.documentElement.classList.toggle('dark', resolved === 'dark')
}

export function applyFontScale(fontSize: number): void {
  if (typeof document === 'undefined') {
    return
  }
  document.documentElement.style.zoom = String(fontSize / 13)
}

export function initializeTheme(): void {
  const settings = loadSettings()
  applyTheme(settings.theme)
  applyFontScale(settings.fontSize)
}

export function watchSystemTheme(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined
  }
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const handler = (): void => {
    if (document.documentElement.getAttribute('data-theme-mode') === 'system') {
      applyTheme('system')
      onChange()
    }
  }
  media.addEventListener('change', handler)
  return () => media.removeEventListener('change', handler)
}
