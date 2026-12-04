import { CircleAlert, CircleCheck, CircleHelp, Database, FilePlus2, FolderOpen, Info, LoaderCircle, Save, Sparkles } from 'lucide-vue-next'

/**
 * 图标集中映射，替换图标时无需改动业务组件。
 */
export const ICON_TOKENS = {
  projectNew: FilePlus2,
  projectOpen: FolderOpen,
  save: Save,
  database: Database,
  ai: Sparkles,
  info: Info,
  help: CircleHelp,
  success: CircleCheck,
  warning: CircleAlert,
  error: CircleAlert,
  loading: LoaderCircle
}

/**
 * 状态文案的 i18n key 集中映射。
 */
export const STATE_TEXT_KEYS = {
  empty: {
    project: 'empty.noProject',
    diagram: 'empty.noDiagram',
    tables: 'empty.noTables',
    result: 'empty.noResult',
    issues: 'empty.noIssues',
    logs: 'empty.noLogs'
  },
  save: {
    saved: 'save.saved',
    saving: 'save.saving',
    dirty: 'save.dirty',
    error: 'save.error'
  }
}
