import type { BottomPanelTab } from '../types'

export interface LayoutSnapshot {
  leftVisible: boolean
  rightVisible: boolean
  bottomVisible: boolean
  leftWidth: number
  rightWidth: number
  bottomHeight: number
  bottomTab: BottomPanelTab
  userHiddenLeft: boolean
  userHiddenRight: boolean
  userHiddenBottom: boolean
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/**
 * 布局偏好与项目文件分离存储。
 */
export const LAYOUT_SETTINGS_KEY = 'easydm.layout.v1'

function createMemoryStorage(): StorageLike {
  const values = new Map<string, string>()
  return {
    getItem(key): string | null {
      return values.get(key) ?? null
    },
    setItem(key, value): void {
      values.set(key, value)
    }
  }
}

function defaultStorage(): StorageLike {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage
    }
  } catch {
    return createMemoryStorage()
  }
  return createMemoryStorage()
}

export class LayoutSettingsService {
  private storage: StorageLike

  constructor(storage: StorageLike = defaultStorage()) {
    this.storage = storage
  }

  load(): LayoutSnapshot | null {
    const raw = this.storage.getItem(LAYOUT_SETTINGS_KEY)
    if (!raw) {
      return null
    }
    try {
      return JSON.parse(raw) as LayoutSnapshot
    } catch {
      return null
    }
  }

  save(snapshot: LayoutSnapshot): void {
    this.storage.setItem(LAYOUT_SETTINGS_KEY, JSON.stringify(snapshot))
  }

  clear(): void {
    this.storage.setItem(LAYOUT_SETTINGS_KEY, '')
  }
}

export function createMemoryLayoutStorage(): StorageLike {
  return createMemoryStorage()
}
