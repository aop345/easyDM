import { LOGICAL_TYPES, SUPPORTED_DIALECT_IDS } from '../model/constants'
import { createId, createColumn, createColumnType, createDiagram, createForeignKey, createForeignKeyColumnMapping, createIndex, createIndexColumn, createNodeLayout, createPrimaryKey, createRandomSchemaName, createSchema, createTable, createUniqueConstraint, nowIso } from '../model/factory'
import { addExistingTableToDiagram, addNewTableToDiagram, alignNodes, applyNodeLayouts, autoLayoutDiagram, copyDiagram, distributeNodes, moveNode, removeTableFromDiagram, renameDiagram, resizeNode, setDiagramDisplaySettings, setDiagramOrder, setDiagramViewport, setNodeExpanded, setNodeDisplayOverrides } from '../model/diagram'
import type { NodeAlignment, NodeDistributeAxis } from '../model/diagram'
import { deleteTableFromModel, removeTableFromDiagramReferences } from '../model/delete-impact'
import { isColumnSetUnique } from '../model/queries'
import { getColumnTypeCompatibilityIssue, getDatabaseDialect, getNativeType, getSupportedReferentialActions } from '../model/dialect'
import { validateModel } from '../model/validation'
import type { Column, ColumnType, DatabaseConnectionConfig, DatabaseDialectId, DatabaseType, Diagram, DiagramDisplaySettings, DiagramViewport, ForeignKey, Index, Model, NodeLayout, Oid, PrimaryKey, ReferentialAction, Table, UniqueConstraint, ValidationLevel } from '../model/types'
import { getOperationDefinition } from './ai/manifest/operations'
import type { AiOperation, AiTypeInput } from './ai/types'

function groupByTable<T extends { tableId: Oid }>(items: T[]): Map<Oid, T[]> {
  const grouped = new Map<Oid, T[]>()
  items.forEach((item) => {
    const group = grouped.get(item.tableId) ?? []
    group.push(item)
    grouped.set(item.tableId, group)
  })
  return grouped
}

/**
 * Command 层管理的纯数据快照；组件不得持有独立结构副本。
 */
export interface ProjectSnapshot {
  model: Model
  diagrams: Diagram[]
  connections: DatabaseConnectionConfig[]
}

export type CommandCategory = 'model' | 'layout' | 'ai'

export interface CommandIssue {
  level: ValidationLevel
  code: string
  message: string
  objectId?: Oid
  path?: string
}

export interface Command<TResult = ProjectSnapshot> {
  id: Oid
  category: CommandCategory
  label: string
  apply: (snapshot: ProjectSnapshot) => TResult
  validate?: (snapshot: ProjectSnapshot) => CommandIssue[]
}

export type CommandRecordAction = 'execute' | 'undo' | 'redo'

/**
 * 操作日志条目只用于展示与定位，不作为撤销数据源。
 */
export interface CommandRecord {
  id: Oid
  commandId: Oid
  category: CommandCategory
  label: string
  action: CommandRecordAction
  timestamp: string
  success: boolean
  issueCount: number
}

export interface CommandResult {
  success: boolean
  commandId: Oid
  category: CommandCategory
  label: string
  issues: CommandIssue[]
  snapshot: ProjectSnapshot
}

export interface CommandBusOptions {
  onChange?: (snapshot: ProjectSnapshot) => void
  onRecord?: (record: CommandRecord) => void
}

interface HistoryEntry {
  command: Command
  before: ProjectSnapshot
  after: ProjectSnapshot
}

/**
 * 断开响应式代理与历史记录共享引用，避免后续命令污染快照。
 */
function cloneSnapshot(snapshot: ProjectSnapshot): ProjectSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as ProjectSnapshot
}

function hasError(issues: CommandIssue[]): boolean {
  return issues.some((issue) => issue.level === 'error')
}

function createRecord(
  command: Command,
  action: CommandRecordAction,
  success: boolean,
  issueCount: number
): CommandRecord {
  const timestamp = nowIso()
  return {
    id: createId(),
    commandId: command.id,
    category: command.category,
    label: command.label,
    action,
    timestamp,
    success,
    issueCount
  }
}

export class CommandBus {
  private snapshot: ProjectSnapshot
  private undoStack: HistoryEntry[] = []
  private redoStack: HistoryEntry[] = []
  private options: CommandBusOptions

  constructor(initial: ProjectSnapshot, options: CommandBusOptions = {}) {
    this.snapshot = cloneSnapshot(initial)
    this.options = options
  }

  getSnapshot(): ProjectSnapshot {
    return cloneSnapshot(this.snapshot)
  }

  canUndo(): boolean {
    return this.undoStack.length > 0
  }

  canRedo(): boolean {
    return this.redoStack.length > 0
  }

  execute(command: Command): CommandResult {
    const issues = command.validate?.(this.snapshot) ?? []
    if (hasError(issues)) {
      this.options.onRecord?.(createRecord(command, 'execute', false, issues.length))
      return { success: false, commandId: command.id, category: command.category, label: command.label, issues, snapshot: this.getSnapshot() }
    }
    const before = cloneSnapshot(this.snapshot)
    const after = command.apply(cloneSnapshot(this.snapshot))
    this.snapshot = cloneSnapshot(after)
    this.undoStack.push({ command, before, after: cloneSnapshot(after) })
    this.redoStack = []
    this.options.onChange?.(this.getSnapshot())
    this.options.onRecord?.(createRecord(command, 'execute', true, issues.length))
    return { success: true, commandId: command.id, category: command.category, label: command.label, issues, snapshot: this.getSnapshot() }
  }

  undo(): CommandResult | null {
    const entry = this.undoStack.pop()
    if (!entry) {
      return null
    }
    this.snapshot = cloneSnapshot(entry.before)
    this.redoStack.push(entry)
    this.options.onChange?.(this.getSnapshot())
    this.options.onRecord?.(createRecord(entry.command, 'undo', true, 0))
    return { success: true, commandId: entry.command.id, category: entry.command.category, label: entry.command.label, issues: [], snapshot: this.getSnapshot() }
  }

  redo(): CommandResult | null {
    const entry = this.redoStack.pop()
    if (!entry) {
      return null
    }
    this.snapshot = cloneSnapshot(entry.after)
    this.undoStack.push(entry)
    this.options.onChange?.(this.getSnapshot())
    this.options.onRecord?.(createRecord(entry.command, 'redo', true, 0))
    return { success: true, commandId: entry.command.id, category: entry.command.category, label: entry.command.label, issues: [], snapshot: this.getSnapshot() }
  }

  clear(): void {
    this.undoStack = []
    this.redoStack = []
  }
}

/**
 * 阻断性错误不产生新快照；成功执行后才写入撤销栈。
 */
function createCommand(
  id: Oid,
  category: CommandCategory,
  label: string,
  apply: (snapshot: ProjectSnapshot) => ProjectSnapshot,
  validate?: (snapshot: ProjectSnapshot) => CommandIssue[]
): Command {
  return { id, category, label, apply, validate }
}

export function createModelCommand(
  id: Oid,
  label: string,
  apply: (snapshot: ProjectSnapshot) => ProjectSnapshot,
  validate?: (snapshot: ProjectSnapshot) => CommandIssue[]
): Command {
  return createCommand(id, 'model', label, apply, validate)
}

export function createLayoutCommand(
  id: Oid,
  label: string,
  apply: (snapshot: ProjectSnapshot) => ProjectSnapshot,
  validate?: (snapshot: ProjectSnapshot) => CommandIssue[]
): Command {
  return createCommand(id, 'layout', label, apply, validate)
}

export function createAiCommand(
  id: Oid,
  label: string,
  apply: (snapshot: ProjectSnapshot) => ProjectSnapshot,
  validate?: (snapshot: ProjectSnapshot) => CommandIssue[]
): Command {
  return createCommand(id, 'ai', label, apply, validate)
}

export function createRenameTableCommand(id: Oid, tableId: Oid, name: string): Command {
  return createModelCommand(id, '重命名表', (snapshot) => ({
    ...snapshot,
    model: {
      ...snapshot.model,
      tables: snapshot.model.tables.map((table) => table.id === tableId ? { ...table, name, updatedAt: nowIso() } : table),
      updatedAt: nowIso()
    }
  }), (snapshot) => snapshot.model.tables.some((table) => table.id === tableId) ? [] : [{ level: 'error', code: 'TABLE_NOT_FOUND', message: `表 ID 不存在：${tableId}。`, objectId: tableId }])
}

export function createMoveNodeCommand(id: Oid, diagramId: Oid, tableId: Oid, x: number, y: number): Command {
  return createLayoutCommand(id, '移动节点', (snapshot) => ({
    ...snapshot,
    diagrams: snapshot.diagrams.map((diagram) => diagram.id === diagramId ? moveNode(diagram, tableId, x, y) : diagram)
  }))
}

export function createAddExistingTableCommand(id: Oid, diagramId: Oid, tableId: Oid): Command {
  return createLayoutCommand(id, '添加已有表到当前图', (snapshot) => ({
    ...snapshot,
    diagrams: snapshot.diagrams.map((diagram) => diagram.id === diagramId ? addExistingTableToDiagram(diagram, tableId) : diagram)
  }), (snapshot) => snapshot.model.tables.some((table) => table.id === tableId) ? [] : [{ level: 'error', code: 'TABLE_NOT_FOUND', message: `表 ID 不存在：${tableId}。`, objectId: tableId }])
}

export function createRemoveTableFromDiagramCommand(id: Oid, diagramId: Oid, tableId: Oid): Command {
  return createLayoutCommand(id, '从当前图移除表', (snapshot) => ({
    ...snapshot,
    diagrams: snapshot.diagrams.map((diagram) => diagram.id === diagramId ? removeTableFromDiagram(diagram, tableId) : diagram)
  }))
}

export function createAddNewTableCommand(id: Oid, diagramId: Oid, table: Table, columns: Column[] = [], position?: { x: number; y: number }): Command {
  return createModelCommand(id, '新建表', (snapshot) => {
    const target = snapshot.diagrams.find((diagram) => diagram.id === diagramId)
    if (!target) {
      return snapshot
    }
    const result = addNewTableToDiagram(snapshot.model, target, table, columns, { position })
    return { ...snapshot, model: result.model, diagrams: snapshot.diagrams.map((diagram) => diagram.id === diagramId ? result.diagram : diagram) }
  }, (snapshot) => snapshot.diagrams.some((diagram) => diagram.id === diagramId) ? [] : [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: `Diagram ID 不存在：${diagramId}。`, objectId: diagramId }])
}

export interface ModelPropertiesPatch {
  name?: string
  description?: string
  dialectId?: DatabaseDialectId
}

export function createModelPropertiesCommand(id: Oid, patch: ModelPropertiesPatch): Command {
  return createModelCommand(id, '修改模型属性', (snapshot) => {
    const dialectId = patch.dialectId ?? snapshot.model.dialectId
    return {
      ...snapshot,
      model: { ...snapshot.model, ...patch, databaseType: getDatabaseDialect(dialectId).family, updatedAt: nowIso() }
    }
  }, (snapshot) => {
    const name = patch.name ?? snapshot.model.name
    if (!name.trim()) {
      return [{ level: 'error', code: 'MODEL_NAME_EMPTY', message: '模型名称不能为空。' }]
    }
    if (patch.dialectId && !SUPPORTED_DIALECT_IDS.includes(patch.dialectId)) {
      return [{ level: 'error', code: 'MODEL_DIALECT_UNSUPPORTED', message: `不支持的方言：${patch.dialectId}。` }]
    }
    return []
  })
}

export function createNewDiagramCommand(id: Oid, name: string): Command {
  return createModelCommand(id, '新建 ER 图', (snapshot) => {
    const schema = createSchema({ name: createRandomSchemaName(snapshot.model.schemas.map((item) => item.name)), description: '' })
    return {
      ...snapshot,
      model: { ...snapshot.model, schemas: [...snapshot.model.schemas, schema], updatedAt: nowIso() },
      diagrams: [...snapshot.diagrams, createDiagram({
        name,
        order: snapshot.diagrams.length,
        dialectId: snapshot.model.dialectId,
        schemaId: schema.id
      })]
    }
  }, (snapshot) => {
    if (!name.trim()) {
      return [{ level: 'error', code: 'DIAGRAM_NAME_EMPTY', message: 'ER 图名称不能为空，请输入有效名称。' }]
    }
    if (snapshot.diagrams.some((diagram) => diagram.name === name)) {
      return [{ level: 'error', code: 'DIAGRAM_NAME_DUPLICATED', message: `ER 图名称已存在：${name}，请更换一个名称。` }]
    }
    return []
  })
}

export function createRenameDiagramCommand(id: Oid, diagramId: Oid, name: string): Command {
  return createLayoutCommand(id, '重命名 ER 图', (snapshot) => ({
    ...snapshot,
    diagrams: snapshot.diagrams.map((diagram) => diagram.id === diagramId ? renameDiagram(diagram, name) : diagram)
  }), (snapshot) => {
    if (!snapshot.diagrams.some((diagram) => diagram.id === diagramId)) {
      return [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: `ER 图不存在或已删除，请刷新列表后重试：${diagramId}。`, objectId: diagramId }]
    }
    if (!name.trim()) {
      return [{ level: 'error', code: 'DIAGRAM_NAME_EMPTY', message: 'ER 图名称不能为空，请输入有效名称。' }]
    }
    if (snapshot.diagrams.some((diagram) => diagram.id !== diagramId && diagram.name === name)) {
      return [{ level: 'error', code: 'DIAGRAM_NAME_DUPLICATED', message: `ER 图名称已存在：${name}，请更换一个名称。` }]
    }
    return []
  })
}

export function createCopyDiagramCommand(id: Oid, diagramId: Oid, name?: string): Command {
  return createLayoutCommand(id, '复制 ER 图', (snapshot) => {
    const source = snapshot.diagrams.find((diagram) => diagram.id === diagramId)
    if (!source) {
      return snapshot
    }
    const copied = copyDiagram(source, { name: name ?? `${source.name} 副本`, order: snapshot.diagrams.length })
    return { ...snapshot, diagrams: [...snapshot.diagrams, copied] }
  }, (snapshot) => {
    if (!snapshot.diagrams.some((diagram) => diagram.id === diagramId)) {
      return [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: `ER 图不存在或已删除，请刷新列表后重试：${diagramId}。`, objectId: diagramId }]
    }
    const copiedName = name ?? `${snapshot.diagrams.find((diagram) => diagram.id === diagramId)?.name ?? 'ER 图'} 副本`
    if (snapshot.diagrams.some((diagram) => diagram.name === copiedName)) {
      return [{ level: 'error', code: 'DIAGRAM_NAME_DUPLICATED', message: `ER 图名称已存在：${copiedName}，请更换一个名称。` }]
    }
    return []
  })
}

export function createDeleteDiagramCommand(id: Oid, diagramId: Oid): Command {
  return createModelCommand(id, '删除 ER 图', (snapshot) => {
    const target = snapshot.diagrams.find((diagram) => diagram.id === diagramId)
    if (!target) {
      return snapshot
    }
    const diagrams = snapshot.diagrams.filter((diagram) => diagram.id !== diagramId)
    const orphanIds = target.tableIds.filter((tableId) => !diagrams.some((diagram) => diagram.tableIds.includes(tableId)))
    const model = orphanIds.reduce((current, tableId) => deleteTableFromModel(current, tableId).model, snapshot.model)
    const cleanedDiagrams = diagrams.map((diagram) => orphanIds.reduce((current, tableId) => removeTableFromDiagramReferences([current], tableId)[0] as Diagram, diagram))
    return { ...snapshot, model: { ...model, updatedAt: nowIso() }, diagrams: cleanedDiagrams }
  }, (snapshot) => snapshot.diagrams.some((diagram) => diagram.id === diagramId) ? [] : [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: `ER 图不存在：${diagramId}。`, objectId: diagramId }])
}

export function createReorderDiagramsCommand(id: Oid, orderedDiagramIds: Oid[]): Command {
  return createLayoutCommand(id, '调整 ER 图顺序', (snapshot) => ({
    ...snapshot,
    diagrams: snapshot.diagrams.map((diagram) => {
      const order = orderedDiagramIds.indexOf(diagram.id)
      return order >= 0 ? setDiagramOrder(diagram, order) : diagram
    })
  }), (snapshot) => orderedDiagramIds.every((diagramId) => snapshot.diagrams.some((diagram) => diagram.id === diagramId)) ? [] : [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: '拖拽排序包含无效的 ER 图 ID。' }])
}

function copyTableModel(snapshot: ProjectSnapshot, tableId: Oid, name: string): Model {
  return cloneTableIntoModel(snapshot.model, tableId, createId(), name)
}

function cloneTableIntoModel(model: Model, tableId: Oid, newTableId: Oid, name: string): Model {
  const source = model.tables.find((table) => table.id === tableId)
  if (!source) {
    return model
  }
  const columnIdMap = new Map<Oid, Oid>()
  const columns = model.columns
    .filter((column) => column.tableId === tableId)
    .sort((left, right) => left.order - right.order)
    .map((column) => {
      const newColumnId = createId()
      columnIdMap.set(column.id, newColumnId)
      return createColumn({
        tableId: newTableId,
        name: column.name,
        comment: column.comment,
        type: JSON.parse(JSON.stringify(column.type)),
        nullable: column.nullable,
        autoIncrement: column.autoIncrement,
        defaultValue: column.defaultValue,
        order: column.order
      })
    })
  const mappedColumnIds = (ids: Oid[]): Oid[] => ids.map((id) => columnIdMap.get(id)).filter((id): id is Oid => Boolean(id))
  const table = createTable({
    id: newTableId,
    schemaId: source.schemaId,
    name,
    comment: source.comment,
    tableType: source.tableType,
    color: source.color,
    columnIds: columns.map((column) => column.id)
  })
  const primaryKeys = model.primaryKeys
    .filter((key) => key.tableId === tableId)
    .map((key) => createPrimaryKey({ name: key.name, tableId: newTableId, columnIds: mappedColumnIds(key.columnIds) }))
  const uniqueConstraints = model.uniqueConstraints
    .filter((constraint) => constraint.tableId === tableId)
    .map((constraint) => createUniqueConstraint({ name: constraint.name, tableId: newTableId, columnIds: mappedColumnIds(constraint.columnIds) }))
  const indexes = model.indexes
    .filter((index) => index.tableId === tableId)
    .map((index) => createIndex({
      name: index.name,
      tableId: newTableId,
      unique: index.unique,
      columns: index.columns.map((column) => {
        const newColumnId = columnIdMap.get(column.columnId)
        return createIndexColumn(newColumnId ?? column.columnId, column.direction, column.prefixLength)
      })
    }))
  return {
    ...model,
    tables: [...model.tables, table],
    columns: [...model.columns, ...columns],
    primaryKeys: [...model.primaryKeys, ...primaryKeys],
    uniqueConstraints: [...model.uniqueConstraints, ...uniqueConstraints],
    indexes: [...model.indexes, ...indexes],
    updatedAt: nowIso()
  }
}

export function createCopyTableCommand(id: Oid, tableId: Oid, name: string): Command {
  return createModelCommand(id, '复制表', (snapshot) => ({ ...snapshot, model: copyTableModel(snapshot, tableId, name) }), (snapshot) => {
    const source = snapshot.model.tables.find((table) => table.id === tableId)
    if (!source) {
      return [{ level: 'error', code: 'TABLE_NOT_FOUND', message: `表 ID 不存在：${tableId}。`, objectId: tableId }]
    }
    if (snapshot.model.tables.some((table) => table.schemaId === source.schemaId && table.name === name)) {
      return [{ level: 'error', code: 'TABLE_NAME_DUPLICATED', message: `表名称已存在：${name}。` }]
    }
    return []
  })
}

export interface PasteTableEntry {
  tableId: Oid
  name: string
  layout: NodeLayout
}

/**
 * 粘贴表：生成新 ID 的完整模型对象并写入当前图，撤销时整批回退。
 */
export function createPasteTablesCommand(
  id: Oid,
  diagramId: Oid,
  entries: PasteTableEntry[],
  offset: { x: number; y: number }
): Command {
  const newTableIds = entries.map(() => createId())
  return createModelCommand(id, '粘贴表', (snapshot) => {
    const target = snapshot.diagrams.find((diagram) => diagram.id === diagramId)
    if (!target || entries.length === 0) {
      return snapshot
    }
    let model = snapshot.model
    let diagram = target
    entries.forEach((entry, index) => {
      model = cloneTableIntoModel(model, entry.tableId, newTableIds[index], entry.name)
      diagram = addExistingTableToDiagram(diagram, newTableIds[index], {
        position: { x: entry.layout.position.x + offset.x, y: entry.layout.position.y + offset.y },
        size: { ...entry.layout.size },
        expanded: entry.layout.expanded,
        visibleFieldLimit: entry.layout.visibleFieldLimit,
        displayOverrides: entry.layout.displayOverrides ? { ...entry.layout.displayOverrides } : undefined
      })
    })
    return { ...snapshot, model, diagrams: snapshot.diagrams.map((item) => item.id === diagramId ? diagram : item) }
  }, (snapshot) => {
    const issues: CommandIssue[] = []
    if (!snapshot.diagrams.some((diagram) => diagram.id === diagramId)) {
      issues.push({ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: 'ER 图不存在。', objectId: diagramId })
      return issues
    }
    entries.forEach((entry, index) => {
      const source = snapshot.model.tables.find((table) => table.id === entry.tableId)
      if (!source) {
        issues.push({ level: 'error', code: 'TABLE_NOT_FOUND', message: '复制的源表已不存在。', objectId: entry.tableId })
      }
      if (!entry.name.trim() || snapshot.model.tables.some((table) => table.schemaId === source?.schemaId && table.name === entry.name)) {
        issues.push({ level: 'error', code: 'TABLE_NAME_DUPLICATED', message: `表名称已存在：${entry.name}。` })
      }
      if (snapshot.model.tables.some((table) => table.id === newTableIds[index])) {
        issues.push({ level: 'error', code: 'TABLE_ID_DUPLICATED', message: '生成的表 ID 已存在。', objectId: newTableIds[index] })
      }
    })
    return issues
  })
}

export function createDeleteColumnCommand(id: Oid, tableId: Oid, columnId: Oid): Command {
  return createModelCommand(id, '删除字段', (snapshot) => {
    const model = snapshot.model
    const table = model.tables.find((item) => item.id === tableId)
    if (!table) {
      return { ...snapshot, model }
    }
    const primaryKeys = model.primaryKeys
      .map((key) => key.tableId === tableId ? { ...key, columnIds: key.columnIds.filter((item) => item !== columnId) } : key)
      .filter((key) => key.columnIds.length > 0)
    const uniqueConstraints = model.uniqueConstraints
      .map((key) => key.tableId === tableId ? { ...key, columnIds: key.columnIds.filter((item) => item !== columnId) } : key)
      .filter((key) => key.columnIds.length > 0)
    const indexes = model.indexes
      .map((index) => index.tableId === tableId ? { ...index, columns: index.columns.filter((item) => item.columnId !== columnId) } : index)
      .filter((index) => index.columns.length > 0)
    const foreignKeys = model.foreignKeys
      .map((key) => ({ ...key, columnMappings: key.columnMappings.filter((mapping) => mapping.sourceColumnId !== columnId && mapping.targetColumnId !== columnId) }))
      .filter((key) => key.columnMappings.length > 0)
    return {
      ...snapshot,
      model: {
        ...model,
        tables: model.tables.map((item) => item.id === tableId ? { ...item, columnIds: item.columnIds.filter((cid) => cid !== columnId) } : item),
        columns: model.columns.filter((item) => item.id !== columnId),
        primaryKeys,
        uniqueConstraints,
        indexes,
        foreignKeys,
        updatedAt: nowIso()
      }
    }
  }, (snapshot) => snapshot.model.columns.some((column) => column.id === columnId && column.tableId === tableId) ? [] : [{ level: 'error', code: 'COLUMN_NOT_FOUND', message: `字段不存在：${columnId}。`, objectId: columnId }])
}

export function createDeleteTableCommand(id: Oid, tableId: Oid): Command {
  return createModelCommand(id, '删除表', (snapshot) => {
    const result = deleteTableFromModel(snapshot.model, tableId)
    return { ...snapshot, model: result.model, diagrams: removeTableFromDiagramReferences(snapshot.diagrams, tableId) as Diagram[] }
  }, (snapshot) => snapshot.model.tables.some((table) => table.id === tableId) ? [] : [{ level: 'error', code: 'TABLE_NOT_FOUND', message: `表 ID 不存在：${tableId}。`, objectId: tableId }])
}

export function createBatchDeleteTablesCommand(id: Oid, tableIds: Oid[]): Command {
  return createModelCommand(id, '批量删除表', (snapshot) => {
    const model = tableIds.reduce((current, tableId) => deleteTableFromModel(current, tableId).model, snapshot.model)
    const diagrams = tableIds.reduce((current, tableId) => removeTableFromDiagramReferences(current, tableId) as Diagram[], snapshot.diagrams)
    return { ...snapshot, model: { ...model, updatedAt: nowIso() }, diagrams }
  }, (snapshot) => {
    const missing = tableIds.filter((tableId) => !snapshot.model.tables.some((table) => table.id === tableId))
    return missing.length === 0 ? [] : [{ level: 'error', code: 'TABLE_NOT_FOUND', message: `批量删除包含不存在的表 ID：${missing.join('、')}。`, objectId: missing[0] }]
  })
}

/**
 * 按 ER 图删除表：仅当表不再被其他 ER 图引用时才从 PDM 删除，保证图之间互不影响。
 */
export function createDeleteTablesFromDiagramCommand(id: Oid, diagramId: Oid, tableIds: Oid[]): Command {
  return createModelCommand(id, '删除 ER 图中的表', (snapshot) => {
    const orphanIds = tableIds.filter((tableId) => !snapshot.diagrams.some((diagram) => diagram.id !== diagramId && diagram.tableIds.includes(tableId)))
    const model = orphanIds.reduce((current, tableId) => deleteTableFromModel(current, tableId).model, snapshot.model)
    const diagrams = snapshot.diagrams.map((diagram) => {
      if (diagram.id === diagramId) {
        return tableIds.reduce((current, tableId) => removeTableFromDiagram(current, tableId), diagram)
      }
      return orphanIds.reduce((current, tableId) => removeTableFromDiagramReferences([current], tableId)[0] as Diagram, diagram)
    })
    return { ...snapshot, model: { ...model, updatedAt: nowIso() }, diagrams }
  }, (snapshot) => {
    const diagram = snapshot.diagrams.find((item) => item.id === diagramId)
    if (!diagram) {
      return [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: 'ER 图不存在。', objectId: diagramId }]
    }
    const missing = tableIds.filter((tableId) => !diagram.tableIds.includes(tableId))
    return missing.length === 0 ? [] : [{ level: 'error', code: 'DIAGRAM_TABLE_NOT_FOUND', message: '部分表不在当前 ER 图中。', objectId: missing[0] }]
  })
}

function createDiagramUpdateCommand(
  id: Oid,
  label: string,
  diagramId: Oid,
  update: (diagram: Diagram) => Diagram,
  validate?: (snapshot: ProjectSnapshot) => CommandIssue[]
): Command {
  return createLayoutCommand(id, label, (snapshot) => ({
    ...snapshot,
    diagrams: snapshot.diagrams.map((diagram) => diagram.id === diagramId ? update(diagram) : diagram)
  }), validate ?? ((snapshot) => snapshot.diagrams.some((diagram) => diagram.id === diagramId) ? [] : [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: `ER 图不存在：${diagramId}。`, objectId: diagramId }]))
}

export interface NodePositionUpdate {
  tableId: Oid
  x: number
  y: number
}

export function createBatchMoveNodesCommand(id: Oid, diagramId: Oid, updates: NodePositionUpdate[]): Command {
  return createDiagramUpdateCommand(id, '批量移动节点', diagramId, (diagram) => updates.reduce((current, update) => moveNode(current, update.tableId, update.x, update.y), diagram))
}

export function createSetViewportCommand(id: Oid, diagramId: Oid, viewport: DiagramViewport): Command {
  return createDiagramUpdateCommand(id, '调整画布视口', diagramId, (diagram) => setDiagramViewport(diagram, viewport))
}

export function createSetDiagramDisplaySettingsCommand(id: Oid, diagramId: Oid, patch: Partial<DiagramDisplaySettings>): Command {
  return createDiagramUpdateCommand(id, '调整画布设置', diagramId, (diagram) => setDiagramDisplaySettings(diagram, { ...diagram.displaySettings, ...patch }))
}

export function createToggleNodeExpansionCommand(id: Oid, diagramId: Oid, tableId: Oid, expanded: boolean): Command {
  return createDiagramUpdateCommand(id, expanded ? '展开字段列表' : '折叠字段列表', diagramId, (diagram) => setNodeExpanded(diagram, tableId, expanded))
}

export function createResizeNodeCommand(id: Oid, diagramId: Oid, tableId: Oid, width: number, height?: number): Command {
  return createDiagramUpdateCommand(id, '调整节点尺寸', diagramId, (diagram) => {
    const layout = diagram.nodeLayouts[tableId]
    return resizeNode(diagram, tableId, width, height ?? layout?.size.height ?? 200)
  })
}

export function createSetNodeDisplayOverridesCommand(id: Oid, diagramId: Oid, tableId: Oid, overrides: Partial<DiagramDisplaySettings> | undefined): Command {
  return createDiagramUpdateCommand(id, '调整节点显示', diagramId, (diagram) => setNodeDisplayOverrides(diagram, tableId, overrides))
}

export function createAutoLayoutCommand(id: Oid, diagramId: Oid, tableIds?: Oid[]): Command {
  return createLayoutCommand(id, '自动布局', (snapshot) => ({
    ...snapshot,
    diagrams: snapshot.diagrams.map((diagram) => diagram.id === diagramId
      ? autoLayoutDiagram(diagram, tableIds, snapshot.model)
      : diagram)
  }), (snapshot) => snapshot.diagrams.some((diagram) => diagram.id === diagramId)
    ? []
    : [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: 'ER 图不存在。', objectId: diagramId }])
}

export function createAlignNodesCommand(id: Oid, diagramId: Oid, tableIds: Oid[], alignment: NodeAlignment): Command {
  return createDiagramUpdateCommand(id, '批量对齐节点', diagramId, (diagram) => alignNodes(diagram, tableIds, alignment))
}

export function createDistributeNodesCommand(id: Oid, diagramId: Oid, tableIds: Oid[], axis: NodeDistributeAxis): Command {
  return createDiagramUpdateCommand(id, '均匀分布节点', diagramId, (diagram) => distributeNodes(diagram, tableIds, axis))
}

export function createApplyNodeLayoutsCommand(id: Oid, diagramId: Oid, layouts: Record<Oid, NodeLayout>): Command {
  return createDiagramUpdateCommand(id, '粘贴节点布局', diagramId, (diagram) => applyNodeLayouts(diagram, layouts))
}

export function createRemoveTablesFromDiagramCommand(id: Oid, diagramId: Oid, tableIds: Oid[]): Command {
  return createDiagramUpdateCommand(id, '从当前图移除', diagramId, (diagram) => tableIds.reduce((current, tableId) => removeTableFromDiagram(current, tableId), diagram), (snapshot) => {
    const diagram = snapshot.diagrams.find((item) => item.id === diagramId)
    if (!diagram) {
      return [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: `ER 图不存在：${diagramId}。`, objectId: diagramId }]
    }
    if (!tableIds.every((tableId) => diagram.tableIds.includes(tableId))) {
      return [{ level: 'error', code: 'DIAGRAM_TABLE_NOT_FOUND', message: '部分表不在当前 ER 图中。' }]
    }
    return []
  })
}

export interface ForeignKeyMappingInput {
  sourceColumnId: Oid
  targetColumnId: Oid
}

export interface CreateForeignKeyCommandOptions {
  foreignKeyId: Oid
  name: string
  sourceTableId: Oid
  targetTableId: Oid
  targetColumnIds: Oid[]
  mappings: ForeignKeyMappingInput[]
  onDelete: ReferentialAction
  onUpdate: ReferentialAction
}

export function createAddForeignKeyCommand(id: Oid, options: CreateForeignKeyCommandOptions): Command {
  return createModelCommand(id, '创建关系', (snapshot) => {
    const foreignKey = createForeignKey({
      id: options.foreignKeyId,
      name: options.name.trim(),
      sourceTableId: options.sourceTableId,
      targetTableId: options.targetTableId,
      columnMappings: options.mappings.map((mapping) => createForeignKeyColumnMapping(mapping.sourceColumnId, mapping.targetColumnId)),
      onDelete: options.onDelete,
      onUpdate: options.onUpdate
    })
    return { ...snapshot, model: { ...snapshot.model, foreignKeys: [...snapshot.model.foreignKeys, foreignKey], updatedAt: nowIso() } }
  }, (snapshot) => {
    const model = snapshot.model
    const source = model.tables.find((table) => table.id === options.sourceTableId)
    const target = model.tables.find((table) => table.id === options.targetTableId)
    if (!source || !target) {
      return [{ level: 'error', code: 'FOREIGN_KEY_TABLE_NOT_FOUND', message: '外键的源表或目标表不存在。' }]
    }
    if (source.id === target.id) {
      return [{ level: 'error', code: 'FOREIGN_KEY_SELF_REFERENCE', message: '暂不支持同一张表自引用。' }]
    }
    if (!options.name.trim()) {
      return [{ level: 'error', code: 'FOREIGN_KEY_NAME_EMPTY', message: '外键名称不能为空。' }]
    }
    if (options.mappings.length === 0) {
      return [{ level: 'error', code: 'FOREIGN_KEY_MAPPING_EMPTY', message: '请至少配置一列字段映射。' }]
    }
    if (!isColumnSetUnique(model, target.id, options.targetColumnIds)) {
      return [{ level: 'error', code: 'FOREIGN_KEY_TARGET_NOT_UNIQUE', message: '被引用字段必须是目标表的主键或唯一键。' }]
    }
    const supportedActions = getSupportedReferentialActions(model.databaseType)
    if (!supportedActions.includes(options.onDelete) || !supportedActions.includes(options.onUpdate)) {
      return [{ level: 'error', code: 'FOREIGN_KEY_ACTION_UNSUPPORTED', message: 'ON DELETE / ON UPDATE 动作不受当前数据库方言支持。' }]
    }
    const targetSet = new Set(options.targetColumnIds)
    if (!options.mappings.every((mapping) => targetSet.has(mapping.targetColumnId))) {
      return [{ level: 'error', code: 'FOREIGN_KEY_MAPPING_TARGET_MISMATCH', message: '字段映射的被引用字段必须属于所选主键或唯一键。' }]
    }
    for (const mapping of options.mappings) {
      const sourceColumn = model.columns.find((column) => column.id === mapping.sourceColumnId && column.tableId === source.id)
      const targetColumn = model.columns.find((column) => column.id === mapping.targetColumnId && column.tableId === target.id)
      if (!sourceColumn || !targetColumn) {
        return [{ level: 'error', code: 'FOREIGN_KEY_COLUMN_NOT_FOUND', message: '字段映射包含不属于对应表的字段。' }]
      }
      if (sourceColumn.type.logicalType !== targetColumn.type.logicalType) {
        return [{ level: 'error', code: 'FOREIGN_KEY_TYPE_MISMATCH', message: `外键引用的字段类型不兼容，请检查 ${source.name}.${sourceColumn.name} 与 ${target.name}.${targetColumn.name}。`, objectId: sourceColumn.id }]
      }
    }
    const issues = validateModel({ ...model, foreignKeys: [...model.foreignKeys, { id: options.foreignKeyId, name: options.name, sourceTableId: source.id, targetTableId: target.id, columnMappings: options.mappings, onDelete: options.onDelete, onUpdate: options.onUpdate } as ForeignKey] })
    const blocking = issues.issues.find((issue) => issue.level === 'error' && (issue.objectId === options.foreignKeyId || issue.code === 'FOREIGN_KEY_NAME_DUPLICATED'))
    return blocking ? [{ level: 'error', code: blocking.code, message: blocking.message, objectId: options.foreignKeyId }] : []
  })
}

export function createDeleteForeignKeyCommand(id: Oid, foreignKeyId: Oid): Command {
  return createModelCommand(id, '删除关系', (snapshot) => ({
    ...snapshot,
    model: { ...snapshot.model, foreignKeys: snapshot.model.foreignKeys.filter((foreignKey) => foreignKey.id !== foreignKeyId), updatedAt: nowIso() }
  }), (snapshot) => snapshot.model.foreignKeys.some((foreignKey) => foreignKey.id === foreignKeyId) ? [] : [{ level: 'error', code: 'FOREIGN_KEY_NOT_FOUND', message: `关系不存在：${foreignKeyId}。`, objectId: foreignKeyId }])
}

function createModelUpdateCommand(
  id: Oid,
  label: string,
  update: (model: Model) => Model,
  validate?: (snapshot: ProjectSnapshot) => CommandIssue[]
): Command {
  return createModelCommand(id, label, (snapshot) => ({ ...snapshot, model: { ...update(snapshot.model), updatedAt: nowIso() } }), validate)
}

function tableExistsIssue(model: Model, tableId: Oid): CommandIssue[] {
  return model.tables.some((table) => table.id === tableId) ? [] : [{ level: 'error', code: 'TABLE_NOT_FOUND', message: `表不存在：${tableId}。`, objectId: tableId }]
}

function columnsBelongIssue(model: Model, tableId: Oid, columnIds: Oid[]): CommandIssue[] {
  const valid = new Set(model.columns.filter((column) => column.tableId === tableId).map((column) => column.id))
  return columnIds.every((columnId) => valid.has(columnId)) ? [] : [{ level: 'error', code: 'COLUMN_TABLE_MISMATCH', message: '所选字段不属于当前表。' }]
}

function columnNameIssue(model: Model, tableId: Oid, name: string, exceptColumnId?: Oid): CommandIssue[] {
  if (!name.trim()) {
    return [{ level: 'error', code: 'COLUMN_NAME_EMPTY', message: '字段名称不能为空。' }]
  }
  const key = name.trim().toLocaleLowerCase()
  const duplicated = model.columns.some((column) => column.tableId === tableId && column.id !== exceptColumnId && column.name.trim().toLocaleLowerCase() === key)
  return duplicated ? [{ level: 'error', code: 'COLUMN_NAME_DUPLICATED', message: `字段名称已存在：${name}。` }] : []
}

function validateForeignKeyCandidate(model: Model, foreignKey: ForeignKey): CommandIssue[] {
  const source = model.tables.find((table) => table.id === foreignKey.sourceTableId)
  const target = model.tables.find((table) => table.id === foreignKey.targetTableId)
  if (!source || !target) {
    return [{ level: 'error', code: 'FOREIGN_KEY_TABLE_NOT_FOUND', message: '外键的源表或目标表不存在。' }]
  }
  if (!foreignKey.name.trim()) {
    return [{ level: 'error', code: 'FOREIGN_KEY_NAME_EMPTY', message: '外键名称不能为空。' }]
  }
  if (foreignKey.columnMappings.length === 0) {
    return [{ level: 'error', code: 'FOREIGN_KEY_MAPPING_EMPTY', message: '请至少配置一列字段映射。' }]
  }
  const targetColumnIds = foreignKey.columnMappings.map((mapping) => mapping.targetColumnId)
  if (!isColumnSetUnique(model, target.id, targetColumnIds)) {
    return [{ level: 'error', code: 'FOREIGN_KEY_TARGET_NOT_UNIQUE', message: '被引用字段必须构成目标表的主键或唯一键。' }]
  }
  const supportedActions = getSupportedReferentialActions(model.databaseType)
  if (!supportedActions.includes(foreignKey.onDelete) || !supportedActions.includes(foreignKey.onUpdate)) {
    return [{ level: 'error', code: 'FOREIGN_KEY_ACTION_UNSUPPORTED', message: 'ON DELETE / ON UPDATE 动作不受当前数据库方言支持。' }]
  }
  for (const mapping of foreignKey.columnMappings) {
    const sourceColumn = model.columns.find((column) => column.id === mapping.sourceColumnId && column.tableId === source.id)
    const targetColumn = model.columns.find((column) => column.id === mapping.targetColumnId && column.tableId === target.id)
    if (!sourceColumn || !targetColumn) {
      return [{ level: 'error', code: 'FOREIGN_KEY_COLUMN_NOT_FOUND', message: '字段映射包含不属于对应表的字段。' }]
    }
    if (sourceColumn.type.logicalType !== targetColumn.type.logicalType) {
      return [{ level: 'error', code: 'FOREIGN_KEY_TYPE_MISMATCH', message: `类型不兼容：${source.name}.${sourceColumn.name} 与 ${target.name}.${targetColumn.name}。`, objectId: sourceColumn.id }]
    }
  }
  const report = validateModel({ ...model, foreignKeys: [...model.foreignKeys.filter((item) => item.id !== foreignKey.id), foreignKey] })
  const blocking = report.issues.find((issue) => issue.level === 'error' && (issue.objectId === foreignKey.id || issue.code === 'FOREIGN_KEY_NAME_DUPLICATED'))
  return blocking ? [{ level: 'error', code: blocking.code, message: blocking.message, objectId: foreignKey.id }] : []
}

export interface DiagramPropertiesPatch {
  name?: string
  description?: string
  dialectId?: DatabaseDialectId
  schemaId?: Oid
}

export function createDiagramPropertiesCommand(id: Oid, diagramId: Oid, patch: DiagramPropertiesPatch): Command {
  return createDiagramUpdateCommand(id, '编辑 ER 图属性', diagramId, (diagram) => ({ ...diagram, ...patch, updatedAt: nowIso() }), (snapshot) => {
    const name = patch.name ?? snapshot.diagrams.find((diagram) => diagram.id === diagramId)?.name ?? ''
    if (!name.trim()) {
      return [{ level: 'error', code: 'DIAGRAM_NAME_EMPTY', message: 'ER 图名称不能为空。' }]
    }
    if (patch.dialectId && !SUPPORTED_DIALECT_IDS.includes(patch.dialectId)) {
      return [{ level: 'error', code: 'DIAGRAM_DIALECT_UNSUPPORTED', message: `不支持的方言：${patch.dialectId}。` }]
    }
    if (patch.schemaId && !snapshot.model.schemas.some((schema) => schema.id === patch.schemaId)) {
      return [{ level: 'error', code: 'DIAGRAM_SCHEMA_NOT_FOUND', message: '所选 Schema 不属于当前模型。' }]
    }
    return []
  })
}

export function createUpdateSchemaNameCommand(id: Oid, schemaId: Oid, name: string): Command {
  return createModelUpdateCommand(id, '编辑 Schema', (model) => ({
    ...model,
    schemas: model.schemas.map((schema) => schema.id === schemaId ? { ...schema, name } : schema)
  }), (snapshot) => {
    if (!snapshot.model.schemas.some((schema) => schema.id === schemaId)) {
      return [{ level: 'error', code: 'SCHEMA_NOT_FOUND', message: 'Schema 不存在。', objectId: schemaId }]
    }
    return name.trim() ? [] : [{ level: 'error', code: 'SCHEMA_NAME_EMPTY', message: 'Schema 名称不能为空。', objectId: schemaId }]
  })
}

/**
 * Schema 为空时为 ER 图创建 Schema，并把图中表一起归到新 Schema。
 */
export function createEnsureDiagramSchemaCommand(id: Oid, diagramId: Oid, name: string): Command {
  const schema = createSchema({ name, description: '' })
  return createModelCommand(id, '设置 Schema', (snapshot) => {
    const target = snapshot.diagrams.find((item) => item.id === diagramId)
    if (!target) {
      return snapshot
    }
    const tableIds = new Set(target.tableIds)
    return {
      ...snapshot,
      model: {
        ...snapshot.model,
        schemas: [...snapshot.model.schemas, schema],
        tables: snapshot.model.tables.map((table) => tableIds.has(table.id) ? { ...table, schemaId: schema.id, updatedAt: nowIso() } : table),
        updatedAt: nowIso()
      },
      diagrams: snapshot.diagrams.map((item) => item.id === diagramId ? { ...item, schemaId: schema.id, updatedAt: nowIso() } : item)
    }
  }, (snapshot) => {
    const issues: CommandIssue[] = []
    if (!snapshot.diagrams.some((item) => item.id === diagramId)) {
      issues.push({ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: 'ER 图不存在。', objectId: diagramId })
    }
    if (!name.trim()) {
      issues.push({ level: 'error', code: 'SCHEMA_NAME_EMPTY', message: 'Schema 名称不能为空。' })
    }
    return issues
  })
}

/**
 * SQL 导入：把外部模型的表结构合并进当前模型并加入指定 ER 图。
 */
export function createImportSqlTablesCommand(id: Oid, diagramId: Oid, source: Model): Command {
  return createModelCommand(id, '导入 SQL 表', (snapshot) => {
    const target = snapshot.diagrams.find((diagram) => diagram.id === diagramId)
    if (!target) {
      return snapshot
    }
    const model = snapshot.model
    const merged = mergeImportedSource(snapshot, source)
    const diagramTableIds = [...new Set([...target.tableIds, ...merged.tableIds])]
    const lastIndex = Object.keys(target.nodeLayouts).length
    const layouts = {} as Record<Oid, NodeLayout>
    merged.tableIds.forEach((tableId, index) => {
      if (!target.nodeLayouts[tableId]) {
        layouts[tableId] = createNodeLayout(tableId, {
          position: { x: 80 + ((lastIndex + index) % 3) * 260, y: 80 + Math.floor((lastIndex + index) / 3) * 220 }
        })
      }
    })
    return {
      ...snapshot,
      model: { ...merged.model, updatedAt: nowIso() },
      diagrams: snapshot.diagrams.map((diagram) => {
        if (diagram.id !== diagramId) {
          return diagram
        }
        const next = { ...diagram, tableIds: diagramTableIds, updatedAt: nowIso() }
        return Object.keys(layouts).length > 0 ? applyNodeLayouts(next, layouts) : next
      })
    }
  }, (snapshot) => {
    const issues: CommandIssue[] = []
    if (!snapshot.diagrams.some((diagram) => diagram.id === diagramId)) {
      issues.push({ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: 'ER 图不存在。', objectId: diagramId })
    }
    return issues
  })
}

/**
 * 合并导入模型：同名 Schema 与同 Schema 同名表复用现有对象，避免重复导入产生冲突。
 */
function mergeImportedSource(snapshot: ProjectSnapshot, source: Model): { model: Model; tableIds: Oid[] } {
  const schemas = [...snapshot.model.schemas]
  const schemaIds = new Map<Oid, Oid>()
  source.schemas.forEach((schema) => {
    const existing = schemas.find((item) => item.name === schema.name)
    if (existing) {
      schemaIds.set(schema.id, existing.id)
      return
    }
    schemas.push(schema)
    schemaIds.set(schema.id, schema.id)
  })

  const tableIdMap = new Map<Oid, Oid>()
  const newTables: Table[] = []
  source.tables.forEach((table) => {
    const schemaId = schemaIds.get(table.schemaId) ?? table.schemaId
    const existing = snapshot.model.tables.find((item) => item.schemaId === schemaId && item.name === table.name)
    if (existing) {
      tableIdMap.set(table.id, existing.id)
      return
    }
    const next = { ...table, schemaId }
    tableIdMap.set(table.id, next.id)
    newTables.push(next)
  })
  const newTableIds = new Set(newTables.map((table) => table.id))
  const tableIds = source.tables.map((table) => tableIdMap.get(table.id) ?? table.id)
  const foreignKeyNames = new Set(snapshot.model.foreignKeys.map((item) => item.name.trim().toLocaleLowerCase()))
  const tableById = new Map([...snapshot.model.tables, ...newTables].map((table) => [table.id, table]))
  const foreignKeys = source.foreignKeys
    .filter((item) => newTableIds.has(item.sourceTableId) && newTableIds.has(item.targetTableId))
    .map((item) => {
      const sourceTable = tableById.get(item.sourceTableId)
      const targetTable = tableById.get(item.targetTableId)
      const baseName = item.name.trim() || `FK_${sourceTable?.name ?? 'source'}_${targetTable?.name ?? 'target'}`
      let name = baseName
      let suffix = 2
      while (foreignKeyNames.has(name.toLocaleLowerCase())) {
        name = `${baseName}_${suffix++}`
      }
      foreignKeyNames.add(name.toLocaleLowerCase())
      return { ...item, name }
    })

  return {
    model: {
      ...snapshot.model,
      schemas,
      tables: [...snapshot.model.tables, ...newTables],
      columns: [...snapshot.model.columns, ...source.columns.filter((item) => newTableIds.has(item.tableId))],
      primaryKeys: [...snapshot.model.primaryKeys, ...source.primaryKeys.filter((item) => newTableIds.has(item.tableId))],
      foreignKeys: [...snapshot.model.foreignKeys, ...foreignKeys],
      indexes: [...snapshot.model.indexes, ...source.indexes.filter((item) => newTableIds.has(item.tableId))],
      uniqueConstraints: [...snapshot.model.uniqueConstraints, ...source.uniqueConstraints.filter((item) => newTableIds.has(item.tableId))]
    },
    tableIds
  }
}

/**
 * 将外部模型合并进当前模型，并把导入表放入新建 ER 图。
 */
function mergeReverseModel(snapshot: ProjectSnapshot, source: Model, diagramName: string): ProjectSnapshot {
  const merged = mergeImportedSource(snapshot, source)
  const tableIds = [...new Set(merged.tableIds)]
  const layouts = {} as Record<Oid, NodeLayout>
  tableIds.forEach((tableId, index) => {
    layouts[tableId] = createNodeLayout(tableId, {
      position: { x: 80 + (index % 3) * 260, y: 80 + Math.floor(index / 3) * 220 }
    })
  })
  const diagram = applyNodeLayouts(createDiagram({
    id: createId(),
    name: diagramName,
    order: snapshot.diagrams.length,
    dialectId: snapshot.model.dialectId,
    schemaId: merged.model.tables.find((item) => item.id === tableIds[0])?.schemaId ?? snapshot.model.schemas[0]?.id ?? '',
    tableIds
  }), layouts)

  return {
    ...snapshot,
    model: { ...merged.model, updatedAt: nowIso() },
    diagrams: [...snapshot.diagrams, diagram]
  }
}

/**
 * 逆向导入：合并数据库表到当前模型，并创建一张新 ER 图承载导入表。
 */
export function createImportReverseTablesCommand(id: Oid, source: Model, diagramName: string): Command {
  return createModelCommand(id, '导入数据库表', (snapshot) => mergeReverseModel(snapshot, source, diagramName), (snapshot) => {
    const issues: CommandIssue[] = []
    if (!diagramName.trim()) {
      issues.push({ level: 'error', code: 'DIAGRAM_NAME_EMPTY', message: 'ER 图名称不能为空，请输入有效名称。' })
    }
    if (snapshot.diagrams.some((diagram) => diagram.name === diagramName.trim())) {
      issues.push({ level: 'error', code: 'DIAGRAM_NAME_DUPLICATED', message: `ER 图名称已存在：${diagramName}，请更换一个名称。` })
    }
    if (source.dialectId !== snapshot.model.dialectId) {
      issues.push({ level: 'error', code: 'MODEL_DIALECT_MISMATCH', message: `导入方言 ${source.dialectId} 与当前项目方言 ${snapshot.model.dialectId} 不一致。` })
    }
    if (source.tables.length === 0) {
      issues.push({ level: 'error', code: 'IMPORT_TABLES_EMPTY', message: '没有可导入的表。' })
    }
    if (issues.length > 0) {
      return issues
    }

    const sourceIds = new Set<Oid>([
      ...source.schemas.map((item) => item.id),
      ...source.tables.map((item) => item.id),
      ...source.columns.map((item) => item.id),
      ...source.primaryKeys.map((item) => item.id),
      ...source.foreignKeys.map((item) => item.id),
      ...source.indexes.map((item) => item.id),
      ...source.uniqueConstraints.map((item) => item.id)
    ])
    const merged = mergeReverseModel(snapshot, source, diagramName)
    validateModel(merged.model).issues.forEach((issue) => {
      if (issue.level === 'error' && sourceIds.has(issue.objectId)) {
        issues.push(issue)
      }
    })
    return issues
  })
}

/**
 * 清空 ER 图及其表的 Schema 关联，使数据库对象面板回退到默认分组。
 */
export function createClearDiagramSchemaCommand(id: Oid, diagramId: Oid): Command {
  return createModelCommand(id, '清除 Schema', (snapshot) => {
    const target = snapshot.diagrams.find((item) => item.id === diagramId)
    if (!target) {
      return snapshot
    }
    const tableIds = new Set(target.tableIds)
    return {
      ...snapshot,
      model: {
        ...snapshot.model,
        tables: snapshot.model.tables.map((table) => tableIds.has(table.id) ? { ...table, schemaId: '', updatedAt: nowIso() } : table),
        updatedAt: nowIso()
      },
      diagrams: snapshot.diagrams.map((item) => item.id === diagramId ? { ...item, schemaId: '', updatedAt: nowIso() } : item)
    }
  }, (snapshot) => snapshot.diagrams.some((item) => item.id === diagramId)
    ? []
    : [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: 'ER 图不存在。', objectId: diagramId }])
}

export function createUpdateProjectConnectionsCommand(id: Oid, connections: DatabaseConnectionConfig[]): Command {
  return createModelCommand(id, '更新项目数据库连接', (snapshot) => ({ ...snapshot, connections: [...connections] }), () => {
    const duplicate = connections.find((connection, index) => connections.findIndex((item) => item.id === connection.id) !== index)
    return duplicate ? [{ level: 'error', code: 'CONNECTION_ID_DUPLICATED', message: `连接 ID 重复：${duplicate.id}。` }] : []
  })
}

export interface TablePropertiesPatch {
  name?: string
  displayName?: string
  comment?: string
  schemaId?: Oid
  tableType?: string
  color?: string
}

export function createUpdateTableCommand(id: Oid, tableId: Oid, patch: TablePropertiesPatch): Command {
  return createModelUpdateCommand(id, '编辑表属性', (model) => ({
    ...model,
    tables: model.tables.map((table) => table.id === tableId ? { ...table, ...patch, updatedAt: nowIso() } : table)
  }), (snapshot) => {
    const issues = tableExistsIssue(snapshot.model, tableId)
    if (issues.length > 0) {
      return issues
    }
    const name = patch.name ?? snapshot.model.tables.find((table) => table.id === tableId)?.name ?? ''
    if (!name.trim()) {
      return [{ level: 'error', code: 'TABLE_NAME_EMPTY', message: '表名称不能为空。' }]
    }
    if (patch.schemaId && !snapshot.model.schemas.some((schema) => schema.id === patch.schemaId)) {
      return [{ level: 'error', code: 'SCHEMA_NOT_FOUND', message: '所选 Schema 不存在。' }]
    }
    return []
  })
}

export function createAddColumnCommand(id: Oid, tableId: Oid, column: Column): Command {
  return createModelUpdateCommand(id, '新增字段', (model) => {
    const table = model.tables.find((item) => item.id === tableId)
    const orderedColumn = { ...column, tableId, order: table?.columnIds.length ?? 0 }
    return {
      ...model,
      columns: [...model.columns, orderedColumn],
      tables: model.tables.map((item) => item.id === tableId ? { ...item, columnIds: [...item.columnIds, orderedColumn.id], updatedAt: nowIso() } : item)
    }
  }, (snapshot) => {
    const issues = tableExistsIssue(snapshot.model, tableId)
    return issues.length > 0 ? issues : columnNameIssue(snapshot.model, tableId, column.name)
  })
}

export interface ColumnPropertiesPatch {
  name?: string
  comment?: string
  type?: ColumnType
  nullable?: boolean
  autoIncrement?: boolean
  defaultValue?: string | null
}

export function createUpdateColumnCommand(id: Oid, tableId: Oid, columnId: Oid, patch: ColumnPropertiesPatch): Command {
  return createModelUpdateCommand(id, '编辑字段属性', (model) => ({
    ...model,
    columns: model.columns.map((column) => column.id === columnId ? { ...column, ...patch } : column),
    tables: model.tables.map((table) => table.id === tableId ? { ...table, updatedAt: nowIso() } : table)
  }), (snapshot) => {
    const column = snapshot.model.columns.find((item) => item.id === columnId && item.tableId === tableId)
    if (!column) {
      return [{ level: 'error', code: 'COLUMN_NOT_FOUND', message: `字段不存在：${columnId}。`, objectId: columnId }]
    }
    const issues = columnNameIssue(snapshot.model, tableId, patch.name ?? column.name, columnId)
    if (issues.length > 0) {
      return issues
    }
    const type = patch.type ?? column.type
    const compatibility = getColumnTypeCompatibilityIssue(snapshot.model.databaseType, type)
    return compatibility ? [{ level: 'warning', code: 'COLUMN_TYPE_INCOMPATIBLE', message: compatibility, objectId: columnId }] : []
  })
}

export function createReorderColumnsCommand(id: Oid, tableId: Oid, orderedColumnIds: Oid[]): Command {
  return createModelUpdateCommand(id, '调整字段顺序', (model) => ({
    ...model,
    columns: model.columns.map((column) => {
      const order = orderedColumnIds.indexOf(column.id)
      return column.tableId === tableId && order >= 0 ? { ...column, order } : column
    }),
    tables: model.tables.map((table) => table.id === tableId ? { ...table, columnIds: orderedColumnIds, updatedAt: nowIso() } : table)
  }), (snapshot) => {
    const table = snapshot.model.tables.find((item) => item.id === tableId)
    if (!table) {
      return tableExistsIssue(snapshot.model, tableId)
    }
    const sameSet = orderedColumnIds.length === table.columnIds.length && orderedColumnIds.every((columnId) => table.columnIds.includes(columnId))
    return sameSet ? [] : [{ level: 'error', code: 'COLUMN_ORDER_SET_INVALID', message: '字段排序必须包含且仅包含当前表的全部字段。' }]
  })
}

export interface ColumnBatchUpdate {
  columnId: Oid
  patch: ColumnPropertiesPatch
}

export function createBatchUpdateColumnsCommand(id: Oid, tableId: Oid, updates: ColumnBatchUpdate[]): Command {
  return createModelUpdateCommand(id, '批量编辑字段', (model) => ({
    ...model,
    columns: model.columns.map((column) => {
      const update = updates.find((item) => item.columnId === column.id)
      return update && column.tableId === tableId ? { ...column, ...update.patch } : column
    }),
    tables: model.tables.map((table) => table.id === tableId ? { ...table, updatedAt: nowIso() } : table)
  }), (snapshot) => {
    const issues = tableExistsIssue(snapshot.model, tableId)
    if (issues.length > 0) {
      return issues
    }
    return updates.every((update) => snapshot.model.columns.some((column) => column.id === update.columnId && column.tableId === tableId))
      ? []
      : [{ level: 'error', code: 'COLUMN_BATCH_TARGET_INVALID', message: '批量编辑包含不属于当前表的字段。' }]
  })
}

export function createCopyColumnCommand(id: Oid, tableId: Oid, columnId: Oid, name: string): Command {
  return createModelUpdateCommand(id, '复制字段', (model) => {
    const source = model.columns.find((column) => column.id === columnId)
    const table = model.tables.find((item) => item.id === tableId)
    if (!source || !table) {
      return model
    }
    const copied = createColumn({
      tableId,
      name,
      comment: source.comment,
      type: JSON.parse(JSON.stringify(source.type)) as ColumnType,
      nullable: source.nullable,
      autoIncrement: false,
      defaultValue: source.defaultValue,
      order: table.columnIds.length
    })
    return {
      ...model,
      columns: [...model.columns, copied],
      tables: model.tables.map((item) => item.id === tableId ? { ...item, columnIds: [...item.columnIds, copied.id], updatedAt: nowIso() } : item)
    }
  }, (snapshot) => {
    const issues = tableExistsIssue(snapshot.model, tableId)
    return issues.length > 0 ? issues : columnNameIssue(snapshot.model, tableId, name)
  })
}

export function createSetPrimaryKeyCommand(id: Oid, tableId: Oid, columnIds: Oid[], name?: string): Command {
  return createModelUpdateCommand(id, '设置主键', (model) => ({
    ...model,
    primaryKeys: [...model.primaryKeys.filter((key) => key.tableId !== tableId), createPrimaryKey({ tableId, columnIds, name })]
  }), (snapshot) => {
    const issues = [...tableExistsIssue(snapshot.model, tableId), ...columnsBelongIssue(snapshot.model, tableId, columnIds)]
    return issues.length > 0 ? issues : columnIds.length > 0 ? [] : [{ level: 'error', code: 'PRIMARY_KEY_EMPTY', message: '主键至少需要一个字段。' }]
  })
}

export function createDeletePrimaryKeyCommand(id: Oid, primaryKeyId: Oid): Command {
  return createModelUpdateCommand(id, '删除主键', (model) => ({ ...model, primaryKeys: model.primaryKeys.filter((key) => key.id !== primaryKeyId) }), (snapshot) => snapshot.model.primaryKeys.some((key) => key.id === primaryKeyId) ? [] : [{ level: 'error', code: 'PRIMARY_KEY_NOT_FOUND', message: '主键不存在。', objectId: primaryKeyId }])
}

export function createAddIndexCommand(id: Oid, index: Index): Command {
  return createModelUpdateCommand(id, '新增索引', (model) => ({ ...model, indexes: [...model.indexes, index] }), (snapshot) => {
    const issues = [...tableExistsIssue(snapshot.model, index.tableId), ...columnsBelongIssue(snapshot.model, index.tableId, index.columns.map((column) => column.columnId))]
    return issues.length > 0 ? issues : index.name.trim() && index.columns.length > 0 ? [] : [{ level: 'error', code: 'INDEX_INVALID', message: '索引名称不能为空且至少需要一个字段。' }]
  })
}

export interface IndexPropertiesPatch {
  name?: string
  unique?: boolean
  columns?: Index['columns']
}

export function createUpdateIndexCommand(id: Oid, indexId: Oid, patch: IndexPropertiesPatch): Command {
  return createModelUpdateCommand(id, '编辑索引', (model) => ({ ...model, indexes: model.indexes.map((index) => index.id === indexId ? { ...index, ...patch } : index) }), (snapshot) => {
    const index = snapshot.model.indexes.find((item) => item.id === indexId)
    if (!index) {
      return [{ level: 'error', code: 'INDEX_NOT_FOUND', message: '索引不存在。', objectId: indexId }]
    }
    const name = patch.name ?? index.name
    const columns = patch.columns ?? index.columns
    if (!name.trim() || columns.length === 0) {
      return [{ level: 'error', code: 'INDEX_INVALID', message: '索引名称不能为空且至少需要一个字段。' }]
    }
    return columnsBelongIssue(snapshot.model, index.tableId, columns.map((column) => column.columnId))
  })
}

export function createDeleteIndexCommand(id: Oid, indexId: Oid): Command {
  return createModelUpdateCommand(id, '删除索引', (model) => ({ ...model, indexes: model.indexes.filter((index) => index.id !== indexId) }), (snapshot) => snapshot.model.indexes.some((index) => index.id === indexId) ? [] : [{ level: 'error', code: 'INDEX_NOT_FOUND', message: '索引不存在。', objectId: indexId }])
}

export function createAddUniqueConstraintCommand(id: Oid, constraint: UniqueConstraint): Command {
  return createModelUpdateCommand(id, '新增唯一约束', (model) => ({ ...model, uniqueConstraints: [...model.uniqueConstraints, constraint] }), (snapshot) => {
    const issues = [...tableExistsIssue(snapshot.model, constraint.tableId), ...columnsBelongIssue(snapshot.model, constraint.tableId, constraint.columnIds)]
    return issues.length > 0 ? issues : constraint.name.trim() && constraint.columnIds.length > 0 ? [] : [{ level: 'error', code: 'UNIQUE_CONSTRAINT_INVALID', message: '唯一约束名称不能为空且至少需要一个字段。' }]
  })
}

export interface UniqueConstraintPropertiesPatch {
  name?: string
  columnIds?: Oid[]
}

export function createUpdateUniqueConstraintCommand(id: Oid, constraintId: Oid, patch: UniqueConstraintPropertiesPatch): Command {
  return createModelUpdateCommand(id, '编辑唯一约束', (model) => ({ ...model, uniqueConstraints: model.uniqueConstraints.map((item) => item.id === constraintId ? { ...item, ...patch } : item) }), (snapshot) => {
    const constraint = snapshot.model.uniqueConstraints.find((item) => item.id === constraintId)
    if (!constraint) {
      return [{ level: 'error', code: 'UNIQUE_CONSTRAINT_NOT_FOUND', message: '唯一约束不存在。', objectId: constraintId }]
    }
    const name = patch.name ?? constraint.name
    const columnIds = patch.columnIds ?? constraint.columnIds
    if (!name.trim() || columnIds.length === 0) {
      return [{ level: 'error', code: 'UNIQUE_CONSTRAINT_INVALID', message: '唯一约束名称不能为空且至少需要一个字段。' }]
    }
    return columnsBelongIssue(snapshot.model, constraint.tableId, columnIds)
  })
}

export function createDeleteUniqueConstraintCommand(id: Oid, constraintId: Oid): Command {
  return createModelUpdateCommand(id, '删除唯一约束', (model) => ({ ...model, uniqueConstraints: model.uniqueConstraints.filter((item) => item.id !== constraintId) }), (snapshot) => snapshot.model.uniqueConstraints.some((item) => item.id === constraintId) ? [] : [{ level: 'error', code: 'UNIQUE_CONSTRAINT_NOT_FOUND', message: '唯一约束不存在。', objectId: constraintId }])
}

export interface ForeignKeyPropertiesPatch {
  name?: string
  onDelete?: ReferentialAction
  onUpdate?: ReferentialAction
  columnMappings?: ForeignKeyMappingInput[]
}

export function aiColumnType(input: AiTypeInput, databaseType: DatabaseType): ColumnType | null {
  if (!LOGICAL_TYPES.some((item) => item === input.logicalType)) {
    return null
  }
  return createColumnType(input.logicalType as ColumnType['logicalType'], getNativeType(databaseType, input.logicalType as ColumnType['logicalType']), {
    length: input.length,
    precision: input.precision,
    scale: input.scale,
    unsigned: input.unsigned
  })
}

/**
 * 校验时把同批新增的表、字段与约束视为已存在，避免误报引用错误。
 */
export function buildValidationModel(model: Model, operations: AiOperation[]): Model {
  const validation: Model = {
    ...model,
    tables: [...model.tables],
    columns: [...model.columns],
    primaryKeys: [...model.primaryKeys],
    uniqueConstraints: [...model.uniqueConstraints],
    indexes: [...model.indexes],
    foreignKeys: [...model.foreignKeys]
  }
  const columnType = (type: AiTypeInput): ColumnType =>
    aiColumnType(type, model.databaseType) ?? createColumnType(type.logicalType as ColumnType['logicalType'], type.logicalType)

  for (const operation of operations) {
    if (operation.kind === 'addTable') {
      const columns = (operation.columns ?? []).map((column, order) => createColumn({
        id: column.columnId,
        tableId: operation.tableId,
        name: column.name,
        type: columnType(column.type),
        nullable: column.nullable ?? false,
        autoIncrement: Boolean((column as { autoIncrement?: boolean }).autoIncrement),
        comment: column.comment ?? '',
        order
      }))
      validation.tables.push(createTable({
        id: operation.tableId,
        schemaId: operation.schemaId,
        name: operation.name,
        comment: (operation as { comment?: string }).comment ?? '',
        columnIds: columns.map((column) => column.id)
      }))
      validation.columns.push(...columns)
    } else if (operation.kind === 'addColumn') {
      validation.columns.push(createColumn({
        id: operation.columnId,
        tableId: operation.tableId,
        name: operation.name,
        type: columnType(operation.type),
        nullable: operation.nullable ?? false,
        autoIncrement: operation.autoIncrement ?? false,
        comment: operation.comment ?? ''
      }))
    } else if (operation.kind === 'setPrimaryKey') {
      validation.primaryKeys.push(createPrimaryKey({ id: operation.primaryKeyId, name: operation.name, tableId: operation.tableId, columnIds: operation.columnIds }))
    } else if (operation.kind === 'addUniqueConstraint') {
      validation.uniqueConstraints.push(createUniqueConstraint({ id: operation.constraintId, name: operation.name, tableId: operation.tableId, columnIds: operation.columnIds }))
    }
  }
  return validation
}

export function validateAiOperations(model: Model, operations: AiOperation[], diagrams: Diagram[] = []): CommandIssue[] {
  const issues: CommandIssue[] = []
  const push = (code: string, message: string, objectId?: Oid): void => {
    issues.push({ level: 'error', code, message, objectId })
  }
  const pendingTableIds = new Set(operations.filter((operation) => operation.kind === 'addTable').map((operation) => operation.tableId))
  const pendingTableNames = new Set<string>()
  const tableNameKey = (schemaId: Oid, name: string): string => `${schemaId}::${name.trim().toLocaleLowerCase()}`
  const columnNameKey = (name: string): string => name.trim().toLocaleLowerCase()
  operations.forEach((operation) => {
    if (operation.kind === 'addTable') {
      if (!operation.name.trim()) { push('AI_TABLE_NAME_EMPTY', 'AI 新增表缺少表名。') }
      if (!model.schemas.some((schema) => schema.id === operation.schemaId)) { push('AI_SCHEMA_NOT_FOUND', `AI 新增表引用了不存在的 Schema：${operation.schemaId}。`, operation.tableId) }
      const nameKey = tableNameKey(operation.schemaId, operation.name)
      if (pendingTableNames.has(nameKey) || model.tables.some((table) => tableNameKey(table.schemaId, table.name) === nameKey && !pendingTableIds.has(table.id))) {
        push('AI_TABLE_NAME_DUPLICATED', `AI 新增表名称已存在：${operation.name}。`, operation.tableId)
      }
      pendingTableNames.add(nameKey)
      operation.columns?.forEach((column) => {
        if (!aiColumnType(column.type, model.databaseType)) { push('AI_COLUMN_TYPE_INVALID', `字段 ${column.name} 的逻辑类型不受支持：${column.type.logicalType}。`, column.columnId) }
      })
    } else if (operation.kind === 'updateTable' || operation.kind === 'deleteTable') {
      if (!model.tables.some((table) => table.id === operation.tableId)) { push('AI_TABLE_NOT_FOUND', `AI 操作引用了不存在的表：${operation.tableId}。`, operation.tableId) }
    }
    if (operation.kind === 'addExistingTable' && !model.tables.some((table) => table.id === operation.tableId)) {
      push('AI_TABLE_NOT_FOUND', `AI 操作引用了不存在的表：${operation.tableId}。`, operation.tableId)
    }
    if (operation.kind === 'addColumn') {
      if (!model.tables.some((table) => table.id === operation.tableId)) { push('AI_TABLE_NOT_FOUND', `新增字段引用了不存在的表：${operation.tableId}。`, operation.columnId) }
      if (!aiColumnType(operation.type, model.databaseType)) { push('AI_COLUMN_TYPE_INVALID', `字段 ${operation.name} 的逻辑类型不受支持：${operation.type.logicalType}。`, operation.columnId) }
      if (model.columns.some((column) => column.tableId === operation.tableId && columnNameKey(column.name) === columnNameKey(operation.name))) { push('AI_COLUMN_NAME_DUPLICATED', `字段名称已存在：${operation.name}。`, operation.columnId) }
    }
    if (operation.kind === 'updateColumn' || operation.kind === 'deleteColumn') {
      if (!model.columns.some((column) => column.id === operation.columnId && column.tableId === operation.tableId)) { push('AI_COLUMN_NOT_FOUND', `AI 操作引用了不存在的字段：${operation.columnId}。`, operation.columnId) }
      if (operation.kind === 'updateColumn' && operation.type && !aiColumnType(operation.type, model.databaseType)) { push('AI_COLUMN_TYPE_INVALID', `字段类型不受支持：${operation.type.logicalType}。`, operation.columnId) }
    }
    if (operation.kind === 'addForeignKey') {
      const candidate: ForeignKey = {
        id: operation.foreignKeyId,
        name: operation.name,
        sourceTableId: operation.sourceTableId,
        targetTableId: operation.targetTableId,
        columnMappings: operation.mappings.map((mapping) => createForeignKeyColumnMapping(mapping.sourceColumnId, mapping.targetColumnId)),
        onDelete: operation.onDelete ?? 'RESTRICT',
        onUpdate: operation.onUpdate ?? 'RESTRICT'
      }
      issues.push(...validateForeignKeyCandidate(model, candidate))
    }
    if (operation.kind === 'deleteForeignKey' && !model.foreignKeys.some((fk) => fk.id === operation.foreignKeyId)) {
      push('AI_FOREIGN_KEY_NOT_FOUND', `AI 操作引用了不存在的外键：${operation.foreignKeyId}。`, operation.foreignKeyId)
    }
    if (operation.kind === 'addIndex') {
      if (!model.tables.some((table) => table.id === operation.tableId)) { push('AI_TABLE_NOT_FOUND', `新增索引引用了不存在的表：${operation.tableId}。`, operation.indexId) }
      if (!operation.columns.every((column) => model.columns.some((item) => item.id === column.columnId && item.tableId === operation.tableId))) { push('AI_INDEX_COLUMN_MISMATCH', '新增索引包含不属于该表的字段。', operation.indexId) }
    }
    if (operation.kind === 'setPrimaryKey') {
      issues.push(...tableExistsIssue(model, operation.tableId))
      if (operation.columnIds.length === 0) { push('AI_PRIMARY_KEY_EMPTY', '主键至少需要一个字段。', operation.primaryKeyId) }
      issues.push(...columnsBelongIssue(model, operation.tableId, operation.columnIds))
    }
    if (operation.kind === 'deletePrimaryKey' && !model.primaryKeys.some((key) => key.id === operation.primaryKeyId)) {
      push('AI_PRIMARY_KEY_NOT_FOUND', `AI 操作引用了不存在的主键：${operation.primaryKeyId}。`, operation.primaryKeyId)
    }
    if (operation.kind === 'addUniqueConstraint') {
      issues.push(...tableExistsIssue(model, operation.tableId))
      if (!operation.name.trim()) { push('AI_UNIQUE_CONSTRAINT_NAME_EMPTY', '唯一约束名称不能为空。', operation.constraintId) }
      if (operation.columnIds.length === 0) { push('AI_UNIQUE_CONSTRAINT_EMPTY', '唯一约束至少需要一个字段。', operation.constraintId) }
      issues.push(...columnsBelongIssue(model, operation.tableId, operation.columnIds))
    }
    if (operation.kind === 'updateUniqueConstraint') {
      const constraint = model.uniqueConstraints.find((item) => item.id === operation.constraintId)
      if (!constraint) { push('AI_UNIQUE_CONSTRAINT_NOT_FOUND', `AI 操作引用了不存在的唯一约束：${operation.constraintId}。`, operation.constraintId) }
      else {
        if (operation.name !== undefined && !operation.name.trim()) { push('AI_UNIQUE_CONSTRAINT_NAME_EMPTY', '唯一约束名称不能为空。', operation.constraintId) }
        if (operation.columnIds !== undefined && operation.columnIds.length === 0) { push('AI_UNIQUE_CONSTRAINT_EMPTY', '唯一约束至少需要一个字段。', operation.constraintId) }
        if (operation.columnIds !== undefined) { issues.push(...columnsBelongIssue(model, constraint.tableId, operation.columnIds)) }
      }
    }
    if (operation.kind === 'deleteUniqueConstraint' && !model.uniqueConstraints.some((item) => item.id === operation.constraintId)) {
      push('AI_UNIQUE_CONSTRAINT_NOT_FOUND', `AI 操作引用了不存在的唯一约束：${operation.constraintId}。`, operation.constraintId)
    }
    if (operation.kind === 'updateIndex') {
      const index = model.indexes.find((item) => item.id === operation.indexId)
      if (!index) { push('AI_INDEX_NOT_FOUND', `AI 操作引用了不存在的索引：${operation.indexId}。`, operation.indexId) }
      else {
        if (operation.name !== undefined && !operation.name.trim()) { push('AI_INDEX_NAME_EMPTY', '索引名称不能为空。', operation.indexId) }
        if (operation.columns !== undefined && operation.columns.length === 0) { push('AI_INDEX_EMPTY', '索引至少需要一个字段。', operation.indexId) }
        if (operation.columns !== undefined) { issues.push(...columnsBelongIssue(model, index.tableId, operation.columns.map((column) => column.columnId))) }
      }
    }
    if (operation.kind === 'deleteIndex' && !model.indexes.some((item) => item.id === operation.indexId)) {
      push('AI_INDEX_NOT_FOUND', `AI 操作引用了不存在的索引：${operation.indexId}。`, operation.indexId)
    }
    if (operation.kind === 'updateForeignKey') {
      const foreignKey = model.foreignKeys.find((item) => item.id === operation.foreignKeyId)
      if (!foreignKey) { push('AI_FOREIGN_KEY_NOT_FOUND', `AI 操作引用了不存在的外键：${operation.foreignKeyId}。`, operation.foreignKeyId) }
      else {
        const candidate: ForeignKey = {
          ...foreignKey,
          ...(operation.name !== undefined ? { name: operation.name } : {}),
          ...(operation.onDelete !== undefined ? { onDelete: operation.onDelete } : {}),
          ...(operation.onUpdate !== undefined ? { onUpdate: operation.onUpdate } : {}),
          ...(operation.mappings !== undefined ? { columnMappings: operation.mappings.map((mapping) => createForeignKeyColumnMapping(mapping.sourceColumnId, mapping.targetColumnId)) } : {})
        }
        issues.push(...validateForeignKeyCandidate(model, candidate))
      }
    }
    if (operation.kind === 'autoLayout' || operation.kind === 'alignNodes' || operation.kind === 'distributeNodes') {
      const diagram = diagrams.find((item) => item.id === operation.diagramId)
      if (!diagram) { push('AI_DIAGRAM_NOT_FOUND', `AI 操作引用了不存在的 ER 图：${operation.diagramId}。`, operation.diagramId) }
      else if (operation.kind !== 'autoLayout') {
        const ids = new Set(diagram.tableIds)
        if (!operation.tableIds.every((tableId) => ids.has(tableId))) { push('AI_LAYOUT_TABLE_MISMATCH', '布局操作包含不属于该 ER 图的表。', operation.diagramId) }
        if (operation.kind === 'alignNodes' && operation.tableIds.length < 2) { push('AI_ALIGN_TABLES_INSUFFICIENT', '对齐至少需要两个表节点。', operation.diagramId) }
        if (operation.kind === 'distributeNodes' && operation.tableIds.length < 3) { push('AI_DISTRIBUTE_TABLES_INSUFFICIENT', '均匀分布至少需要三个表节点。', operation.diagramId) }
      }
    }
  })
  return issues
}

function applyAiOperation(model: Model, operation: AiOperation, databaseType: DatabaseType): Model {
  if (operation.kind === 'addTable') {
    const columns = (operation.columns ?? []).map((column, index) => createColumn({
      id: column.columnId,
      tableId: operation.tableId,
      name: column.name,
      comment: column.comment ?? '',
      type: aiColumnType(column.type, databaseType)!,
      nullable: column.nullable ?? true,
      order: index
    }))
    const table = createTable({ id: operation.tableId, schemaId: operation.schemaId, name: operation.name, comment: operation.comment ?? '', tableType: operation.tableType ?? 'BASE TABLE', columnIds: columns.map((column) => column.id) })
    return { ...model, tables: [...model.tables, table], columns: [...model.columns, ...columns] }
  }
  if (operation.kind === 'updateTable') {
    return { ...model, tables: model.tables.map((table) => table.id === operation.tableId ? {
      ...table,
      ...(operation.name !== undefined ? { name: operation.name } : {}),
      ...(operation.comment !== undefined ? { comment: operation.comment } : {}),
      ...(operation.schemaId !== undefined ? { schemaId: operation.schemaId } : {}),
      ...(operation.tableType !== undefined ? { tableType: operation.tableType } : {}),
      updatedAt: nowIso()
    } : table) }
  }
  if (operation.kind === 'deleteTable') {
    return deleteTableFromModel(model, operation.tableId).model
  }
  if (operation.kind === 'addColumn') {
    const table = model.tables.find((item) => item.id === operation.tableId)!
    const column = createColumn({ id: operation.columnId, tableId: operation.tableId, name: operation.name, comment: operation.comment ?? '', type: aiColumnType(operation.type, databaseType)!, nullable: operation.nullable ?? true, autoIncrement: operation.autoIncrement ?? false, defaultValue: operation.defaultValue ?? null, order: table.columnIds.length })
    return { ...model, columns: [...model.columns, column], tables: model.tables.map((item) => item.id === operation.tableId ? { ...item, columnIds: [...item.columnIds, column.id] } : item) }
  }
  if (operation.kind === 'updateColumn') {
    const type = operation.type ? aiColumnType(operation.type, databaseType)! : undefined
    return { ...model, columns: model.columns.map((column) => column.id === operation.columnId ? {
      ...column,
      ...(operation.name !== undefined ? { name: operation.name } : {}),
      ...(operation.comment !== undefined ? { comment: operation.comment } : {}),
      ...(operation.nullable !== undefined ? { nullable: operation.nullable } : {}),
      ...(operation.autoIncrement !== undefined ? { autoIncrement: operation.autoIncrement } : {}),
      ...(operation.defaultValue !== undefined ? { defaultValue: operation.defaultValue } : {}),
      type: type ?? column.type
    } : column) }
  }
  if (operation.kind === 'deleteColumn') {
    return {
      ...model,
      columns: model.columns.filter((column) => column.id !== operation.columnId),
      tables: model.tables.map((table) => table.id === operation.tableId ? { ...table, columnIds: table.columnIds.filter((id) => id !== operation.columnId) } : table),
      primaryKeys: model.primaryKeys.map((key) => ({ ...key, columnIds: key.columnIds.filter((id) => id !== operation.columnId) })).filter((key) => key.columnIds.length > 0),
      uniqueConstraints: model.uniqueConstraints.map((key) => ({ ...key, columnIds: key.columnIds.filter((id) => id !== operation.columnId) })).filter((key) => key.columnIds.length > 0),
      indexes: model.indexes.map((index) => ({ ...index, columns: index.columns.filter((column) => column.columnId !== operation.columnId) })).filter((index) => index.columns.length > 0),
      foreignKeys: model.foreignKeys.map((fk) => ({ ...fk, columnMappings: fk.columnMappings.filter((mapping) => mapping.sourceColumnId !== operation.columnId && mapping.targetColumnId !== operation.columnId) })).filter((fk) => fk.columnMappings.length > 0)
    }
  }
  if (operation.kind === 'addForeignKey') {
    const foreignKey = createForeignKey({ id: operation.foreignKeyId, name: operation.name, sourceTableId: operation.sourceTableId, targetTableId: operation.targetTableId, columnMappings: operation.mappings.map((mapping) => createForeignKeyColumnMapping(mapping.sourceColumnId, mapping.targetColumnId)), onDelete: operation.onDelete ?? 'RESTRICT', onUpdate: operation.onUpdate ?? 'RESTRICT' })
    return { ...model, foreignKeys: [...model.foreignKeys, foreignKey] }
  }
  if (operation.kind === 'deleteForeignKey') {
    return { ...model, foreignKeys: model.foreignKeys.filter((fk) => fk.id !== operation.foreignKeyId) }
  }
  if (operation.kind === 'addIndex') {
    return { ...model, indexes: [...model.indexes, createIndex({ id: operation.indexId, tableId: operation.tableId, name: operation.name, unique: operation.unique ?? false, columns: operation.columns.map((column) => createIndexColumn(column.columnId, column.direction ?? 'ASC')) })] }
  }
  if (operation.kind === 'setPrimaryKey') {
    return { ...model, primaryKeys: [...model.primaryKeys.filter((key) => key.tableId !== operation.tableId), createPrimaryKey({ id: operation.primaryKeyId, tableId: operation.tableId, columnIds: operation.columnIds, name: operation.name }) ] }
  }
  if (operation.kind === 'deletePrimaryKey') {
    return { ...model, primaryKeys: model.primaryKeys.filter((key) => key.id !== operation.primaryKeyId) }
  }
  if (operation.kind === 'addUniqueConstraint') {
    return { ...model, uniqueConstraints: [...model.uniqueConstraints, createUniqueConstraint({ id: operation.constraintId, tableId: operation.tableId, name: operation.name, columnIds: operation.columnIds })] }
  }
  if (operation.kind === 'updateUniqueConstraint') {
    return { ...model, uniqueConstraints: model.uniqueConstraints.map((item) => item.id === operation.constraintId ? {
      ...item,
      ...(operation.name !== undefined ? { name: operation.name } : {}),
      ...(operation.columnIds !== undefined ? { columnIds: operation.columnIds } : {})
    } : item) }
  }
  if (operation.kind === 'deleteUniqueConstraint') {
    return { ...model, uniqueConstraints: model.uniqueConstraints.filter((item) => item.id !== operation.constraintId) }
  }
  if (operation.kind === 'updateIndex') {
    return { ...model, indexes: model.indexes.map((index) => index.id === operation.indexId ? {
      ...index,
      ...(operation.name !== undefined ? { name: operation.name } : {}),
      ...(operation.unique !== undefined ? { unique: operation.unique } : {}),
      ...(operation.columns !== undefined ? { columns: operation.columns.map((column) => createIndexColumn(column.columnId, column.direction ?? 'ASC')) } : {})
    } : index) }
  }
  if (operation.kind === 'deleteIndex') {
    return { ...model, indexes: model.indexes.filter((index) => index.id !== operation.indexId) }
  }
  if (operation.kind === 'updateForeignKey') {
    return { ...model, foreignKeys: model.foreignKeys.map((fk) => fk.id === operation.foreignKeyId ? {
      ...fk,
      ...(operation.name !== undefined ? { name: operation.name } : {}),
      ...(operation.onDelete !== undefined ? { onDelete: operation.onDelete } : {}),
      ...(operation.onUpdate !== undefined ? { onUpdate: operation.onUpdate } : {}),
      ...(operation.mappings !== undefined ? { columnMappings: operation.mappings.map((mapping) => createForeignKeyColumnMapping(mapping.sourceColumnId, mapping.targetColumnId)) } : {})
    } : fk) }
  }
  return model
}

export function createAiApplyCommand(id: Oid, operations: AiOperation[], diagramId?: Oid | null): Command {
  return createAiCommand(id, '应用 AI 修改', (snapshot) => {
    const model = operations.reduce((current, operation) => applyAiOperation(current, operation, current.databaseType), snapshot.model)
    const hasModelChanges = operations.some((operation) => getOperationDefinition(operation.kind).group === 'model')
    let diagrams = operations
      .filter((operation) => operation.kind === 'deleteTable')
      .reduce((current, operation) => removeTableFromDiagramReferences(current, (operation as Extract<AiOperation, { kind: 'deleteTable' }>).tableId) as Diagram[], snapshot.diagrams)
    const addedTableIds = operations
      .filter((operation): operation is Extract<AiOperation, { kind: 'addTable' }> => operation.kind === 'addTable')
      .map((operation) => operation.tableId)
    if (diagramId && addedTableIds.length > 0) {
      diagrams = diagrams.map((diagram) => {
        if (diagram.id !== diagramId) {
          return diagram
        }
        const withTables = addedTableIds.reduce((current, tableId) => addExistingTableToDiagram(current, tableId), diagram)
        return autoLayoutDiagram(withTables, addedTableIds, model)
      })
    }
    diagrams = operations.reduce((current, operation) => {
      if (operation.kind === 'addExistingTable') {
        return current.map((diagram) => diagram.id === diagramId ? addExistingTableToDiagram(diagram, operation.tableId) : diagram)
      }
      if (operation.kind === 'autoLayout') {
        return current.map((diagram) => diagram.id === operation.diagramId ? autoLayoutDiagram(diagram, diagram.tableIds, model) : diagram)
      }
      if (operation.kind === 'alignNodes') {
        return current.map((diagram) => diagram.id === operation.diagramId ? alignNodes(diagram, operation.tableIds, operation.alignment) : diagram)
      }
      if (operation.kind === 'distributeNodes') {
        return current.map((diagram) => diagram.id === operation.diagramId ? distributeNodes(diagram, operation.tableIds, operation.axis) : diagram)
      }
      return current
    }, diagrams)
    return { ...snapshot, model: hasModelChanges ? { ...model, updatedAt: nowIso() } : model, diagrams }
  }, (snapshot) => {
    if (diagramId && !snapshot.diagrams.some((diagram) => diagram.id === diagramId)) {
      return [{ level: 'error', code: 'DIAGRAM_NOT_FOUND', message: 'ER 图不存在。', objectId: diagramId }]
    }
    const issues = validateAiOperations(buildValidationModel(snapshot.model, operations), operations, snapshot.diagrams)
    if (issues.length > 0) {
      return issues
    }
    const candidate = operations.reduce((current, operation) => applyAiOperation(current, operation, current.databaseType), snapshot.model)
    const report = validateModel(candidate)
    return report.issues.filter((issue) => issue.level === 'error').map((issue) => ({ level: issue.level, code: issue.code, message: issue.message, objectId: issue.objectId }))
  })
}

export function createUpdateForeignKeyCommand(id: Oid, foreignKeyId: Oid, patch: ForeignKeyPropertiesPatch): Command {
  return createModelUpdateCommand(id, '编辑关系属性', (model) => ({
    ...model,
    foreignKeys: model.foreignKeys.map((foreignKey) => foreignKey.id === foreignKeyId ? {
      ...foreignKey,
      ...patch,
      columnMappings: (patch.columnMappings ?? foreignKey.columnMappings).map((mapping) => createForeignKeyColumnMapping(mapping.sourceColumnId, mapping.targetColumnId))
    } : foreignKey)
  }), (snapshot) => {
    const foreignKey = snapshot.model.foreignKeys.find((item) => item.id === foreignKeyId)
    if (!foreignKey) {
      return [{ level: 'error', code: 'FOREIGN_KEY_NOT_FOUND', message: '关系不存在。', objectId: foreignKeyId }]
    }
    const candidate: ForeignKey = {
      ...foreignKey,
      ...patch,
      columnMappings: (patch.columnMappings ?? foreignKey.columnMappings).map((mapping) => createForeignKeyColumnMapping(mapping.sourceColumnId, mapping.targetColumnId))
    }
    return validateForeignKeyCandidate(snapshot.model, candidate)
  })
}
