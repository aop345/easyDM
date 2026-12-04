export type ConfirmSeverity = 'info' | 'warning' | 'danger'

export interface ConfirmOptions {
  title: string
  message: string
  severity: ConfirmSeverity
  confirmText: string
  cancelText: string
}

export interface ConfirmHandler {
  confirm(options: ConfirmOptions): Promise<boolean> | boolean
}

export class ConfirmationService {
  private handler: ConfirmHandler

  constructor(handler: ConfirmHandler) {
    this.handler = handler
  }

  confirm(options: ConfirmOptions): Promise<boolean> {
    return Promise.resolve(this.handler.confirm(options))
  }

  confirmDeletePdmTable(tableName: string): Promise<boolean> {
    return this.confirm({
      title: '删除ER图中的表',
      message: `将删除表 ${tableName} 及其外键、索引、约束和所有 ER 图节点引用，此操作可撤销。`,
      severity: 'danger',
      confirmText: '删除表',
      cancelText: '取消'
    })
  }

  confirmBatchDelete(count: number): Promise<boolean> {
    return this.confirm({
      title: '批量删除模型对象',
      message: `将删除 ${count} 个选中对象及其关联引用，请确认影响范围。`,
      severity: 'danger',
      confirmText: '批量删除',
      cancelText: '取消'
    })
  }

  confirmDeleteForeignKey(name: string): Promise<boolean> {
    return this.confirm({
      title: '删除外键关系',
      message: `将删除外键 ${name}，相关 ER 图连线会同步移除，此操作可撤销。`,
      severity: 'warning',
      confirmText: '删除外键',
      cancelText: '取消'
    })
  }

  confirmDeleteDiagram(name: string): Promise<boolean> {
    return this.confirm({
      title: '删除 ER 图',
      message: `将删除 ER 图 ${name}；仅被该图引用的表及其字段、关系会从 PDM 中一并删除，其他 ER 图共用的表不受影响。`,
      severity: 'warning',
      confirmText: '删除 ER 图',
      cancelText: '取消'
    })
  }

  confirmOverwriteFile(path: string): Promise<boolean> {
    return this.confirm({
      title: '覆盖已有文件',
      message: `目标文件已存在：${path}。覆盖后原文件内容将无法通过本操作恢复。`,
      severity: 'danger',
      confirmText: '覆盖',
      cancelText: '取消'
    })
  }

  confirmRemoveFromCurrentDiagram(tableName: string, diagramName: string): Promise<boolean> {
    return this.confirm({
      title: '从当前图移除表',
      message: `仅从 ER 图 ${diagramName} 移除表 ${tableName} 的节点引用；PDM 表、关系和其他 ER 图不受影响。`,
      severity: 'info',
      confirmText: '移除',
      cancelText: '取消'
    })
  }
}
