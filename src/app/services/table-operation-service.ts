import { ElMessage, ElMessageBox } from 'element-plus'
import { createAddExistingTableCommand, createAddNewTableCommand, createBatchDeleteTablesCommand, createDeleteTablesFromDiagramCommand, createRemoveTablesFromDiagramCommand } from '../command'
import { createId } from '../../model/factory'
import { analyzeDeleteTableImpact } from '../../model/delete-impact'
import type { Column, Oid, Table } from '../../model/types'
import { ConfirmationService } from './confirmation-service'
import { useDiagramStore } from '../stores/diagram'
import { useProjectStore } from '../stores/project'
import { useSelectionStore } from '../stores/selection'

export interface TableOperationResult {
  success: boolean
  affectedTableIds: Oid[]
  message?: string
}

export function useTableOperations() {
  const project = useProjectStore()
  const diagramStore = useDiagramStore()
  const selection = useSelectionStore()

  const confirmation = new ConfirmationService({
    confirm: async (options) => {
      try {
        await ElMessageBox.confirm(options.message, options.title, {
          confirmButtonText: options.confirmText,
          cancelButtonText: options.cancelText,
          type: options.severity === 'danger' ? 'error' : options.severity === 'warning' ? 'warning' : 'info',
          customClass: 'table-impact-message'
        })
        return true
      } catch {
        return false
      }
    }
  })

  function failure(message: string): TableOperationResult {
    ElMessage.warning(message)
    return { success: false, affectedTableIds: [], message }
  }

  function requireDiagram(): boolean {
    if (!diagramStore.activeDiagramId) {
      failure('请先打开一张 ER 图，再执行表操作。')
      return false
    }
    return true
  }

  function createTable(table: Table, columns: Column[] = [], position?: { x: number; y: number }): TableOperationResult {
    if (!requireDiagram()) {
      return failure('请先打开一张 ER 图，再新建表。')
    }
    const result = project.execute(createAddNewTableCommand(createId(), diagramStore.activeDiagramId!, table, columns, position))
    if (!result?.success) {
      return failure(result?.issues[0]?.message ?? '新建表失败。')
    }
    selection.selectTable(table.id)
    diagramStore.setInspectorTab('properties')
    ElMessage.success('已创建表并加入当前 ER 图。')
    return { success: true, affectedTableIds: [table.id] }
  }

  function addExistingTable(tableId: Oid): TableOperationResult {
    if (!requireDiagram()) {
      return failure('请先打开一张 ER 图，再添加已有表。')
    }
    if (diagramStore.activeDiagram?.tableIds.includes(tableId)) {
      selection.selectTable(tableId)
      ElMessage.info('该表已在当前 ER 图中，未重复添加。')
      return { success: true, affectedTableIds: [tableId] }
    }
    const result = project.execute(createAddExistingTableCommand(createId(), diagramStore.activeDiagramId!, tableId))
    if (!result?.success) {
      return failure(result?.issues[0]?.message ?? '添加已有表失败。')
    }
    selection.selectTable(tableId)
    diagramStore.setInspectorTab('properties')
    ElMessage.success('已将表加入当前 ER 图，未创建新表。')
    return { success: true, affectedTableIds: [tableId] }
  }

  async function removeFromDiagram(tableIds: Oid[], silent = false): Promise<TableOperationResult> {
    if (!requireDiagram() || tableIds.length === 0) {
      return failure('请先选择要移除的表。')
    }
    const diagramName = diagramStore.activeDiagram?.name ?? ''
    const tableNames = tableIds
      .map((tableId) => project.model?.tables.find((table) => table.id === tableId)?.name ?? tableId.slice(0, 8))
      .join('、')
    if (!silent) {
      const confirmed = await confirmation.confirm({
        title: '从当前 ER 图移除表',
        message: `将仅从 ER 图 ${diagramName} 移除表 ${tableNames} 的节点引用与布局；PDM 表、外键、其他 ER 图均不受影响。此操作可撤销。`,
        severity: 'info',
        confirmText: '移除',
        cancelText: '取消'
      })
      if (!confirmed) {
        return { success: false, affectedTableIds: [] }
      }
    }
    const result = project.execute(createRemoveTablesFromDiagramCommand(createId(), diagramStore.activeDiagramId!, tableIds))
    if (!result?.success) {
      return failure(result?.issues[0]?.message ?? '从当前图移除失败。')
    }
    if (selection.selectedTableIds.some((tableId) => tableIds.includes(tableId))) {
      selection.clear()
    }
    ElMessage.success('已从当前 ER 图移除，PDM 表对象未删除。')
    return { success: true, affectedTableIds: tableIds }
  }

  function buildImpactMessage(tableIds: Oid[], diagramId?: Oid): string | null {
    if (!project.model) {
      return null
    }
    const impacts = tableIds
      .map((tableId) => analyzeDeleteTableImpact(project.model!, tableId, project.diagrams))
      .filter((impact): impact is NonNullable<typeof impact> => Boolean(impact))
    if (impacts.length !== tableIds.length) {
      return null
    }
    const orphans = diagramId
      ? impacts.filter((impact) => !project.diagrams.some((diagram) => diagram.id !== diagramId && diagram.tableIds.includes(impact.tableId)))
      : impacts
    const sharedCount = impacts.length - orphans.length
    const sharedIds = new Set(impacts.filter((impact) => !orphans.includes(impact)).map((impact) => impact.tableId))
    const tableLines = impacts.map((impact) => `· 表 ${impact.tableName}${sharedIds.has(impact.tableId) ? '（其他 ER 图仍引用，保留 PDM 对象）' : ''}`)
    const foreignKeys = [...new Map(orphans.flatMap((impact) => impact.items.filter((item) => item.kind === 'foreignKey').map((item) => [item.id, item.name] as const))).values()]
    const constraints = orphans.flatMap((impact) => impact.items.filter((item) => ['primaryKey', 'index', 'uniqueConstraint'].includes(item.kind)))
    const diagrams = [...new Map(impacts.flatMap((impact) => impact.items.filter((item) => item.kind === 'diagram').map((item) => [item.id, item.name] as const))).values()]
    const lines = [
      `将删除 ${impacts.length} 张表：`,
      ...tableLines,
      `受影响外键 ${foreignKeys.length} 个：${foreignKeys.map((name) => name).join('、') || '无'}`,
      `受影响索引与约束 ${constraints.length} 项`,
      `关联 ER 图 ${diagrams.length} 张：${diagrams.map((name) => name).join('、') || '无'}`,
      sharedCount > 0 ? `其中 ${sharedCount} 张表仅从当前 ER 图移除，其他 ER 图不受影响。` : '此操作会清理全部引用且可撤销。'
    ]
    return lines.join('\n')
  }

  async function deleteTables(tableIds: Oid[], diagramId?: Oid): Promise<TableOperationResult> {
    if (tableIds.length === 0) {
      return failure('请先选择要删除的表。')
    }
    const message = buildImpactMessage(tableIds, diagramId)
    if (!message) {
      return failure('部分表不存在，无法生成删除影响清单。')
    }
    const confirmed = await confirmation.confirm({
      title: tableIds.length > 1 ? '批量删除 ER 图中的表' : '删除 ER 图中的表',
      message,
      severity: 'danger',
      confirmText: tableIds.length > 1 ? '批量删除' : '删除表',
      cancelText: '取消'
    })
    if (!confirmed) {
      return { success: false, affectedTableIds: [] }
    }
    const result = diagramId
      ? project.execute(createDeleteTablesFromDiagramCommand(createId(), diagramId, tableIds))
      : project.execute(createBatchDeleteTablesCommand(createId(), tableIds))
    if (!result?.success) {
      return failure(result?.issues[0]?.message ?? '删除模型表失败。')
    }
    if (selection.selectedTableIds.some((tableId) => tableIds.includes(tableId)) || (selection.selection.kind === 'column' && tableIds.includes(selection.selection.tableId))) {
      selection.clear()
    }
    ElMessage.success(diagramId
      ? `已删除 ${tableIds.length} 张表及当前图的引用，其他 ER 图不受影响；可通过撤销一次恢复。`
      : `已删除 ${tableIds.length} 张表及全部引用，可通过撤销一次恢复。`)
    return { success: true, affectedTableIds: tableIds }
  }

  return { createTable, addExistingTable, removeFromDiagram, deleteTables }
}
