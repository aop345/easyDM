import type { ActionId } from './workspace-actions'
import { formatShortcut } from './shortcuts'

export interface ShortcutDefinition {
  key: string
  shift?: boolean
  modifier?: boolean
}

/**
 * 默认快捷键映射，用户设置可覆盖。
 */
export const DEFAULT_SHORTCUTS: Partial<Record<ActionId, ShortcutDefinition>> = {
  newProject: { key: 'N' },
  openProject: { key: 'O' },
  saveProject: { key: 'S' },
  saveAs: { key: 'S', shift: true },
  undo: { key: 'Z' },
  redo: { key: 'Z', shift: true },
  cut: { key: 'X' },
  copy: { key: 'C' },
  paste: { key: 'V' },
  delete: { key: 'Delete' },
  selectAll: { key: 'A' },
  find: { key: 'F' },
  quickSearch: { key: 'K' },
  fitCanvas: { key: '0' },
  zoomIn: { key: '+' },
  zoomOut: { key: '-' },
  selectTool: { key: 'V', modifier: false },
  relationTool: { key: 'R', modifier: false },
  createTableTool: { key: 'T', modifier: false },
  paintTool: { key: 'B', modifier: false }
}

/**
 * 快捷键展示文案，集中维护避免各菜单重复定义。
 */
const SHORTCUT_LABELS: Partial<Record<ActionId, string>> = {
  newProject: '新建项目',
  openProject: '打开项目',
  saveProject: '保存',
  saveAs: '另存为',
  undo: '撤销',
  redo: '重做',
  cut: '剪切',
  copy: '复制',
  paste: '粘贴',
  delete: '删除',
  selectAll: '全选',
  find: '查找',
  quickSearch: '快速搜索',
  fitCanvas: '适应画布',
  zoomIn: '放大',
  zoomOut: '缩小',
  selectTool: '选择工具',
  relationTool: '关系创建工具',
  createTableTool: '建表工具',
  paintTool: '油漆桶工具'
}

export interface ShortcutRow {
  id: ActionId
  label: string
  shortcut: string
}

export function getDefaultShortcutRows(): ShortcutRow[] {
  return (Object.keys(DEFAULT_SHORTCUTS) as ActionId[]).map((id) => {
    const definition = DEFAULT_SHORTCUTS[id]!
    return { id, label: SHORTCUT_LABELS[id] ?? id, shortcut: formatShortcut(definition.key, definition.shift, definition.modifier ?? true) }
  })
}
