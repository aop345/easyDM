import { nowIso } from './factory'
import { getDiagramsByTable } from './queries'
import type {
  DeleteImpactItem,
  DeleteTableImpact,
  DeleteTableResult,
  DiagramReference,
  Model,
  Oid
} from './types'

/**
 * 只读分析删除影响，不修改传入模型。
 */
export function analyzeDeleteTableImpact(
  model: Model,
  tableId: Oid,
  diagrams: DiagramReference[] = []
): DeleteTableImpact | null {
  const table = model.tables.find((item) => item.id === tableId)
  if (!table) {
    return null
  }

  const items: DeleteImpactItem[] = []
  const foreignKeyIds: Oid[] = []

  model.columns
    .filter((column) => column.tableId === tableId)
    .forEach((column) => {
      items.push({
        kind: 'column',
        id: column.id,
        name: column.name,
        reason: `字段 ${column.name} 随表 ${table.name} 一并删除。`
      })
    })

  model.primaryKeys
    .filter((primaryKey) => primaryKey.tableId === tableId)
    .forEach((primaryKey) => {
      items.push({
        kind: 'primaryKey',
        id: primaryKey.id,
        name: primaryKey.name,
        reason: `主键 ${primaryKey.name} 随表 ${table.name} 一并删除。`
      })
    })

  model.foreignKeys
    .filter((foreignKey) => foreignKey.sourceTableId === tableId || foreignKey.targetTableId === tableId)
    .forEach((foreignKey) => {
      const role = foreignKey.sourceTableId === tableId && foreignKey.targetTableId === tableId
        ? '源表与目标表均为待删除表'
        : foreignKey.sourceTableId === tableId
          ? '待删除表为源表'
          : '待删除表为目标表'
      foreignKeyIds.push(foreignKey.id)
      items.push({
        kind: 'foreignKey',
        id: foreignKey.id,
        name: foreignKey.name,
        reason: `外键 ${foreignKey.name} 将被清理（${role}），避免遗留孤立外键。`
      })
    })

  model.indexes
    .filter((index) => index.tableId === tableId)
    .forEach((index) => {
      items.push({
        kind: 'index',
        id: index.id,
        name: index.name,
        reason: `索引 ${index.name} 随表 ${table.name} 一并删除。`
      })
    })

  model.uniqueConstraints
    .filter((constraint) => constraint.tableId === tableId)
    .forEach((constraint) => {
      items.push({
        kind: 'uniqueConstraint',
        id: constraint.id,
        name: constraint.name,
        reason: `唯一约束 ${constraint.name} 随表 ${table.name} 一并删除。`
      })
    })

  const relatedDiagrams = getDiagramsByTable(diagrams, tableId)
  relatedDiagrams.forEach((diagram) => {
    items.push({
      kind: 'diagram',
      id: diagram.id,
      name: diagram.name,
      reason: `ER 图 ${diagram.name} 中对表 ${table.name} 的节点引用将被移除。`
    })
  })

  return {
    tableId,
    tableName: table.name,
    schemaId: table.schemaId,
    items,
    foreignKeyIds,
    diagramIds: relatedDiagrams.map((diagram) => diagram.id)
  }
}

/**
 * 删除表时同步清理引用，避免遗留孤立外键。
 */
export function deleteTableFromModel(
  model: Model,
  tableId: Oid
): DeleteTableResult {
  const impact = analyzeDeleteTableImpact(model, tableId)
  if (!impact) {
    throw new Error(`删除失败：表 ID ${tableId} 不存在。`)
  }

  const removedColumnIds = new Set(model.columns.filter((column) => column.tableId === tableId).map((column) => column.id))
  const removedPrimaryKeyIds = new Set(model.primaryKeys.filter((primaryKey) => primaryKey.tableId === tableId).map((primaryKey) => primaryKey.id))
  const removedForeignKeyIds = new Set(model.foreignKeys
    .filter((foreignKey) => foreignKey.sourceTableId === tableId || foreignKey.targetTableId === tableId)
    .map((foreignKey) => foreignKey.id))
  const removedIndexIds = new Set(model.indexes.filter((index) => index.tableId === tableId).map((index) => index.id))
  const removedUniqueConstraintIds = new Set(model.uniqueConstraints
    .filter((constraint) => constraint.tableId === tableId)
    .map((constraint) => constraint.id))

  const timestamp = nowIso()
  const nextModel: Model = {
    ...model,
    tables: model.tables.filter((table) => table.id !== tableId),
    columns: model.columns.filter((column) => !removedColumnIds.has(column.id)),
    primaryKeys: model.primaryKeys.filter((primaryKey) => !removedPrimaryKeyIds.has(primaryKey.id)),
    foreignKeys: model.foreignKeys.filter((foreignKey) => !removedForeignKeyIds.has(foreignKey.id)),
    indexes: model.indexes.filter((index) => !removedIndexIds.has(index.id)),
    uniqueConstraints: model.uniqueConstraints.filter((constraint) => !removedUniqueConstraintIds.has(constraint.id)),
    updatedAt: timestamp
  }

  nextModel.tables = nextModel.tables.map((table) => ({
    ...table,
    columnIds: table.columnIds.filter((columnId) => !removedColumnIds.has(columnId)),
    updatedAt: timestamp
  }))

  const removedObjectIds = [
    tableId,
    ...removedColumnIds,
    ...removedPrimaryKeyIds,
    ...removedForeignKeyIds,
    ...removedIndexIds,
    ...removedUniqueConstraintIds
  ]

  return {
    model: nextModel,
    impact,
    removedObjectIds
  }
}

/**
 * 清理图中残留节点，避免布局引用已删除表。
 */
export function removeTableFromDiagramReferences(
  diagrams: DiagramReference[],
  tableId: Oid
): DiagramReference[] {
  return diagrams.map((diagram) => {
    const nodeLayouts = { ...diagram.nodeLayouts }
    delete nodeLayouts[tableId]
    return {
      ...diagram,
      tableIds: diagram.tableIds.filter((id) => id !== tableId),
      nodeLayouts
    }
  })
}
