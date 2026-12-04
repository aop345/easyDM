import { LOGICAL_TYPES, SUPPORTED_DIALECT_IDS } from '../../../model/constants'
import type { Diagram, Model, Oid } from '../../../model/types'
import type { SelectionState } from '../../types'
import type { AiContextScope } from '../types'

export interface AiRequestContext {
  model: Model
  diagrams: Diagram[]
  activeDiagramId: Oid | null
  selection: SelectionState
}

export interface ContextBuildOptions {
  maxChars?: number
}

const DEFAULT_MAX_CHARS = 12000

interface IdEntry { id: Oid; name: string; type: string }

function buildIdIndex(model: Model): Record<string, IdEntry[]> {
  return {
    schemas: model.schemas.map((item) => ({ id: item.id, name: item.name, type: 'schema' })),
    tables: model.tables.map((item) => ({ id: item.id, name: item.name, type: 'table' })),
    columns: model.columns.map((item) => ({ id: item.id, name: item.name, type: 'column' })),
    primaryKeys: model.primaryKeys.map((item) => ({ id: item.id, name: item.name, type: 'primaryKey' })),
    foreignKeys: model.foreignKeys.map((item) => ({ id: item.id, name: item.name, type: 'foreignKey' })),
    indexes: model.indexes.map((item) => ({ id: item.id, name: item.name, type: 'index' })),
    uniqueConstraints: model.uniqueConstraints.map((item) => ({ id: item.id, name: item.name, type: 'uniqueConstraint' })),
    diagrams: []
  }
}

function currentTableId(context: AiRequestContext): Oid | null {
  if (context.selection.kind !== 'column' && context.selection.kind !== 'table') {
    return null
  }
  const diagram = context.diagrams.find((item) => item.id === context.activeDiagramId)
  if (diagram && !diagram.tableIds.includes(context.selection.tableId)) {
    return null
  }
  return context.selection.tableId
}

function scopedIdIndex(model: Model, context: AiRequestContext, scope: AiContextScope): Record<string, IdEntry[]> {
  const index = buildIdIndex(model)
  let tableIds: Set<Oid> | null = null
  let scopedSchemaId: Oid | undefined
  if (scope === 'currentDiagram') {
    const diagram = context.diagrams.find((item) => item.id === context.activeDiagramId)
    tableIds = new Set(diagram?.tableIds ?? [])
    scopedSchemaId = diagram?.schemaId
  } else if (scope === 'currentTable') {
    const tableId = currentTableId(context)
    tableIds = new Set(tableId ? [tableId] : [])
    scopedSchemaId = model.tables.find((item) => item.id === tableId)?.schemaId
  }
  if (tableIds) {
    const allowed = tableIds
    if (scopedSchemaId && model.schemas.some((item) => item.id === scopedSchemaId)) {
      index.schemas = index.schemas.filter((entry) => entry.id === scopedSchemaId)
    }
    index.tables = index.tables.filter((entry) => allowed.has(entry.id))
    index.columns = index.columns.filter((entry) => model.columns.some((column) => column.id === entry.id && allowed.has(column.tableId)))
    index.primaryKeys = index.primaryKeys.filter((entry) => model.primaryKeys.some((key) => key.id === entry.id && allowed.has(key.tableId)))
    index.indexes = index.indexes.filter((entry) => model.indexes.some((item) => item.id === entry.id && allowed.has(item.tableId)))
    index.uniqueConstraints = index.uniqueConstraints.filter((entry) => model.uniqueConstraints.some((item) => item.id === entry.id && allowed.has(item.tableId)))
    index.foreignKeys = index.foreignKeys.filter((entry) => model.foreignKeys.some((fk) => fk.id === entry.id && allowed.has(fk.sourceTableId) && allowed.has(fk.targetTableId)))
  }
  return index
}

function scopePayload(context: AiRequestContext, scope: AiContextScope): Record<string, unknown> {
  const model = context.model
  if (scope === 'currentTable') {
    const tableId = currentTableId(context)
    const table = model.tables.find((item) => item.id === tableId)
    if (!table) {
      return { scope, message: 'No table selected. Select a table on the canvas or in the property panel first.', tables: [] }
    }
    return {
      scope,
      schemaId: table.schemaId,
      tables: [table],
      columns: model.columns.filter((column) => column.tableId === table.id),
      primaryKeys: model.primaryKeys.filter((key) => key.tableId === table.id),
      indexes: model.indexes.filter((index) => index.tableId === table.id),
      foreignKeys: model.foreignKeys.filter((fk) => fk.sourceTableId === table.id || fk.targetTableId === table.id)
    }
  }
  if (scope === 'currentDiagram') {
    const diagram = context.diagrams.find((item) => item.id === context.activeDiagramId)
    const tableIds = new Set(diagram?.tableIds ?? [])
    return {
      scope,
      diagramId: diagram?.id ?? null,
      schemaId: diagram?.schemaId ?? null,
      tables: model.tables.filter((table) => tableIds.has(table.id)),
      columns: model.columns.filter((column) => tableIds.has(column.tableId)),
      foreignKeys: model.foreignKeys.filter((fk) => tableIds.has(fk.sourceTableId) && tableIds.has(fk.targetTableId)),
      indexes: model.indexes.filter((index) => tableIds.has(index.tableId))
    }
  }
  return { scope, model }
}

function projectSummary(model: Model): Record<string, unknown> {
  return {
    tables: model.tables.map((table) => ({
      id: table.id,
      name: table.name,
      columns: model.columns.filter((column) => column.tableId === table.id).map((column) => ({ id: column.id, name: column.name }))
    })),
    foreignKeys: model.foreignKeys.map((fk) => ({ id: fk.id, name: fk.name }))
  }
}

/**
 * 组装最小必要上下文，附带名称到 ID 的映射与方言类型约束。
 */
export function buildAiContext(context: AiRequestContext, scope: AiContextScope, options: ContextBuildOptions = {}): string {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS
  const model = context.model
  const idIndex = scopedIdIndex(model, context, scope)
  const activeDiagram = context.diagrams.find((item) => item.id === context.activeDiagramId)
  idIndex.diagrams = scope === 'project'
    ? context.diagrams.map((item) => ({ id: item.id, name: item.name, type: 'diagram' }))
    : activeDiagram ? [{ id: activeDiagram.id, name: activeDiagram.name, type: 'diagram' }] : []

  if (activeDiagram) {
    const tableIds = new Set(activeDiagram.tableIds)
    idIndex.tables = [
      ...idIndex.tables.filter((entry) => tableIds.has(entry.id)),
      ...idIndex.tables.filter((entry) => !tableIds.has(entry.id))
    ]
  }

  const payload = scopePayload(context, scope)
  const envelope: Record<string, unknown> = {
    scope,
    databaseType: model.databaseType,
    dialectId: model.dialectId,
    supportedDialectIds: SUPPORTED_DIALECT_IDS,
    logicalTypes: LOGICAL_TYPES,
    idIndex,
    payload
  }

  let text = JSON.stringify(envelope)
  if (text.length > maxChars && scope === 'project') {
    envelope.payload = projectSummary(model)
    envelope.truncated = true
    text = JSON.stringify(envelope)
  }
  if (text.length > maxChars) {
    delete envelope.payload
    envelope.truncated = true
    envelope.message = 'Context trimmed to budget; only name-to-ID index and type constraints remain.'
    text = JSON.stringify(envelope)
  }
  return text
}
