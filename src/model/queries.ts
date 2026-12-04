import type {
  Column,
  ColumnConstraintFlags,
  DiagramReference,
  ForeignKey,
  Index,
  Model,
  Oid,
  PrimaryKey,
  Schema,
  Table,
  UniqueConstraint
} from './types'

export function getSchemaById(model: Model, schemaId: Oid): Schema | undefined {
  return model.schemas.find((schema) => schema.id === schemaId)
}

export function getTableById(model: Model, tableId: Oid): Table | undefined {
  return model.tables.find((table) => table.id === tableId)
}

export function getColumnById(model: Model, columnId: Oid): Column | undefined {
  return model.columns.find((column) => column.id === columnId)
}

export function getColumnsByTable(model: Model, tableId: Oid): Column[] {
  const columnMap = new Map(model.columns.map((column) => [column.id, column]))
  return model.tables
    .find((table) => table.id === tableId)
    ?.columnIds
    .map((columnId) => columnMap.get(columnId))
    .filter((column): column is Column => Boolean(column))
    ?? []
}

export function getPrimaryKeysByTable(model: Model, tableId: Oid): PrimaryKey[] {
  return model.primaryKeys.filter((primaryKey) => primaryKey.tableId === tableId)
}

export function getForeignKeysByTable(model: Model, tableId: Oid): ForeignKey[] {
  return model.foreignKeys.filter((foreignKey) => (
    foreignKey.sourceTableId === tableId || foreignKey.targetTableId === tableId
  ))
}

export function getIndexesByTable(model: Model, tableId: Oid): Index[] {
  return model.indexes.filter((index) => index.tableId === tableId)
}

export function getUniqueConstraintsByTable(model: Model, tableId: Oid): UniqueConstraint[] {
  return model.uniqueConstraints.filter((constraint) => constraint.tableId === tableId)
}

export function getColumnConstraintFlags(model: Model, columnId: Oid): ColumnConstraintFlags {
  const column = getColumnById(model, columnId)
  if (!column) {
    return { primary: false, foreign: false, unique: false, indexed: false }
  }
  const primary = model.primaryKeys.some((item) => item.tableId === column.tableId && item.columnIds.includes(columnId))
  const foreign = model.foreignKeys.some((item) => item.columnMappings.some((mapping) => mapping.sourceColumnId === columnId))
  const unique = model.uniqueConstraints.some((item) => item.tableId === column.tableId && item.columnIds.includes(columnId))
    || model.indexes.some((item) => item.tableId === column.tableId && item.unique && item.columns.some((indexColumn) => indexColumn.columnId === columnId))
  const indexed = model.indexes.some((item) => item.tableId === column.tableId && item.columns.some((indexColumn) => indexColumn.columnId === columnId))
  return { primary, foreign, unique, indexed }
}

export function getDiagramsByTable(diagrams: DiagramReference[], tableId: Oid): DiagramReference[] {
  return diagrams.filter((diagram) => diagram.tableIds.includes(tableId))
}

export function isColumnSetUnique(model: Model, tableId: Oid, columnIds: Oid[]): boolean {
  if (columnIds.length === 0) {
    return false
  }
  const target = new Set(columnIds)
  const sameSet = (candidate: Oid[]): boolean => {
    if (candidate.length !== target.size) {
      return false
    }
    return candidate.every((columnId) => target.has(columnId))
  }
  const primaryKeyMatches = model.primaryKeys
    .some((item) => item.tableId === tableId && sameSet(item.columnIds))
  if (primaryKeyMatches) {
    return true
  }
  const uniqueConstraintMatches = model.uniqueConstraints
    .some((item) => item.tableId === tableId && sameSet(item.columnIds))
  if (uniqueConstraintMatches) {
    return true
  }
  return model.indexes
    .some((item) => item.tableId === tableId && item.unique && sameSet(item.columns.map((indexColumn) => indexColumn.columnId)))
}
