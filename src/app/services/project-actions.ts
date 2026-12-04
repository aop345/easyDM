import { ElMessage, ElMessageBox } from 'element-plus'
import { createEmptyProjectDocument } from '../../model/factory'
import type { DatabaseType } from '../../model/types'
import { translate } from '../i18n'
import type { TranslationKey } from '../i18n'
import { useDiagramStore } from '../stores/diagram'
import { useOperationLogStore } from '../stores/operationLog'
import { useProjectStore } from '../stores/project'
import { useSettingsStore } from '../stores/settings'
import { chooseProjectOpenFile, chooseProjectSavePath, projectService } from './project-runtime'

export interface ProjectActionResult {
  success: boolean
  path?: string
  message: string
}

type UnsavedChoice = 'save' | 'discard' | 'abort'

function tr(key: TranslationKey): string {
  return translate(key, useSettingsStore().language)
}

function cancelledResult(): ProjectActionResult {
  return { success: false, message: tr('unsaved.cancelled') }
}

function openFirstDiagram(): void {
  const project = useProjectStore()
  const diagram = project.diagrams[0]
  if (diagram) {
    useDiagramStore().openDiagram(diagram.id)
  }
}

async function askUnsavedChoice(): Promise<UnsavedChoice> {
  try {
    await ElMessageBox.confirm(
      `${tr('unsaved.message')} ${tr('unsaved.closeHint')}`,
      tr('unsaved.title'),
      {
        type: 'warning',
        confirmButtonText: tr('unsaved.saveAndContinue'),
        cancelButtonText: tr('unsaved.discardAndContinue'),
        distinguishCancelAndClose: true
      }
    )
    return 'save'
  } catch (error) {
    return error === 'cancel' ? 'discard' : 'abort'
  }
}

/**
 * 在可能丢失当前文档的操作前询问；保存失败或用户取消时返回 false。
 */
export async function confirmUnsavedBeforeAction(): Promise<boolean> {
  if (!useProjectStore().isDirty) {
    return true
  }
  const choice = await askUnsavedChoice()
  if (choice === 'abort') {
    ElMessage.info(tr('unsaved.cancelled'))
    return false
  }
  if (choice === 'discard') {
    return true
  }
  const result = await saveCurrentProject(false)
  if (!result.success) {
    ElMessage.warning(tr('unsaved.saveFailed'))
    return false
  }
  return true
}

export async function createBlankProject(databaseType: DatabaseType = 'mysql'): Promise<ProjectActionResult> {
  if (!(await confirmUnsavedBeforeAction())) {
    return cancelledResult()
  }
  const path = await chooseProjectSavePath('未命名模型.pdmx')
  if (!path) {
    return { success: false, message: '已取消新建项目。' }
  }
  const document = createEmptyProjectDocument({ modelName: '未命名模型', databaseType })
  try {
    await projectService.save(path, document)
    const project = useProjectStore()
    project.loadDocument(document)
    project.setCurrentPath(path)
    useSettingsStore().addRecentProject(path)
    openFirstDiagram()
    const message = `已创建空白项目：${path}`
    useOperationLogStore().appendMessage('project', 'create', '新建项目', message)
    return { success: true, path, message }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    const message = `新建项目失败：${reason}`
    useOperationLogStore().appendMessage('project', 'create', '新建项目', message, false)
    return { success: false, message }
  }
}

async function openProjectAtPathUnchecked(path: string): Promise<ProjectActionResult> {
  try {
    const migrated = await projectService.openWithMigration(path)
    const project = useProjectStore()
    project.loadDocument(migrated.document)
    project.setCurrentPath(path)
    useSettingsStore().addRecentProject(path)
    openFirstDiagram()
    const migrationNote = migrated.migrations.length > 0 ? `；已执行迁移：${migrated.migrations.join('；')}` : ''
    const message = `项目已打开：${path}${migrationNote}`
    useOperationLogStore().appendMessage('project', 'open', '打开项目', message)
    return { success: true, path, message }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    const message = `项目打开失败：${reason}。请检查文件是否为有效 .pdmx；若版本高于当前应用，请升级后重试。`
    useOperationLogStore().appendMessage('project', 'open', '打开项目', message, false)
    return { success: false, message }
  }
}

export async function openProjectAtPath(path: string): Promise<ProjectActionResult> {
  if (!(await confirmUnsavedBeforeAction())) {
    return cancelledResult()
  }
  return openProjectAtPathUnchecked(path)
}

export async function openProjectByDialog(): Promise<ProjectActionResult> {
  if (!(await confirmUnsavedBeforeAction())) {
    return cancelledResult()
  }
  const picked = await chooseProjectOpenFile()
  if (!picked) {
    return { success: false, message: '已取消打开项目。' }
  }
  return openProjectAtPathUnchecked(picked.path)
}

export async function saveCurrentProject(saveAs = false): Promise<ProjectActionResult> {
  const project = useProjectStore()
  if (!project.document) {
    return { success: false, message: '没有打开的项目，无法保存。' }
  }
  let path = saveAs || !project.currentPath ? null : project.currentPath
  if (!path) {
    path = await chooseProjectSavePath(`${project.document.model.name}.pdmx`)
  }
  if (!path) {
    return { success: false, message: '已取消保存。' }
  }
  const ok = await project.saveWith(projectService, path)
  if (!ok) {
    const message = project.errorMessage ?? '项目保存失败。'
    useOperationLogStore().appendMessage('project', 'save', '保存项目', message, false)
    return { success: false, message }
  }
  project.setCurrentPath(path)
  useSettingsStore().addRecentProject(path)
  const message = `项目已保存：${path}`
  useOperationLogStore().appendMessage('project', 'save', '保存项目', message)
  return { success: true, path, message }
}
