import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_DATABASE_TYPE,
  DEFAULT_DIALECT_ID,
  DEFAULT_DIAGRAM_ZOOM,
  DEFAULT_FIELD_DISPLAY_LIMIT,
  DEFAULT_NODE_EXPANDED,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_NODE_SPACING_X,
  DEFAULT_NODE_SPACING_Y,
  DEFAULT_NODE_WIDTH,
  LOGICAL_TYPES,
  NODE_DISPLAY_DENSITIES,
  PDM_FILE_FORMAT,
  REFERENTIAL_ACTIONS,
  SORT_DIRECTIONS,
  SUPPORTED_DATABASE_TYPES,
  SUPPORTED_DIALECT_IDS
} from './constants'
import { createId, nowIso } from './factory'
import type {
  Column,
  ColumnType,
  DatabaseConnectionConfig,
  DatabaseDialectId,
  DatabaseType,
  Diagram,
  DiagramDisplaySettings,
  DiagramViewport,
  NodeDisplayDensity,
  NodeLayout,
  Point,
  Size,
  ForeignKey,
  ForeignKeyColumnMapping,
  Index,
  IndexColumn,
  LogicalType,
  Model,
  Oid,
  PdmProjectDocument,
  PrimaryKey,
  ReferentialAction,
  Schema,
  SortDirection,
  Table,
  UniqueConstraint
} from './types'

type UnknownRecord = Record<string, unknown>

export interface MigrationResult {
  document: PdmProjectDocument
  fromVersion: number
  toVersion: number
  migrations: string[]
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireRecord(value: unknown, field: string): UnknownRecord {
  if (!isRecord(value)) {
    throw new Error(`${field} 必须是对象。`)
  }
  return value
}

function readString(value: unknown, field: string, fallback?: string): string {
  if (typeof value === 'string') {
    return value
  }
  if (fallback !== undefined) {
    return fallback
  }
  throw new Error(`${field} 必须是字符串。`)
}

function readNullableString(value: unknown, field: string): string | null {
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value === 'string') {
    return value
  }
  throw new Error(`${field} 必须是字符串或 null。`)
}

function readBoolean(value: unknown, field: string, fallback: boolean): boolean {
  if (typeof value === 'boolean') {
    return value
  }
  if (value === undefined) {
    return fallback
  }
  throw new Error(`${field} 必须是布尔值。`)
}

function readNumber(value: unknown, field: string, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (value === undefined) {
    return fallback
  }
  throw new Error(`${field} 必须是数字。`)
}

function readOptionalNumber(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null) {
    return undefined
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  throw new Error(`${field} 必须是数字或 null。`)
}

function readOptionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined || value === null) {
    return undefined
  }
  if (typeof value === 'boolean') {
    return value
  }
  throw new Error(`${field} 必须是布尔值或 null。`)
}

function readEnum<T extends string>(value: unknown, field: string, allowed: readonly T[], fallback?: T): T {
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T
  }
  if (value === undefined && fallback !== undefined) {
    return fallback
  }
  throw new Error(`${field} 的取值不合法：${String(value)}。`)
}

function readObjectArray(value: unknown, field: string): UnknownRecord[] {
  if (value === undefined || value === null) {
    return []
  }
  if (!Array.isArray(value)) {
    throw new Error(`${field} 必须是数组。`)
  }
  return value.map((item, index) => requireRecord(item, `${field}[${index}]`))
}

function readIdArray(value: unknown, field: string): Oid[] {
  if (value === undefined || value === null) {
    return []
  }
  if (!Array.isArray(value)) {
    throw new Error(`${field} 必须是数组。`)
  }
  return value.map((item, index) => readString(item, `${field}[${index}]`))
}

function normalizeColumnType(value: unknown, ownerId: Oid): ColumnType {
  const raw = requireRecord(value, `columns[${ownerId}].type`)
  return {
    ...raw,
    logicalType: readEnum<LogicalType>(raw.logicalType, `columns[${ownerId}].type.logicalType`, LOGICAL_TYPES),
    nativeType: readString(raw.nativeType, `columns[${ownerId}].type.nativeType`),
    length: readOptionalNumber(raw.length, `columns[${ownerId}].type.length`),
    precision: readOptionalNumber(raw.precision, `columns[${ownerId}].type.precision`),
    scale: readOptionalNumber(raw.scale, `columns[${ownerId}].type.scale`),
    unsigned: readOptionalBoolean(raw.unsigned, `columns[${ownerId}].type.unsigned`),
    timezone: readOptionalBoolean(raw.timezone, `columns[${ownerId}].type.timezone`)
  } as ColumnType
}

function normalizeColumn(value: UnknownRecord, index: number): Column {
  const id = readString(value.id, `columns[${index}].id`, createId())
  return {
    ...value,
    id,
    tableId: readString(value.tableId, `columns[${index}].tableId`),
    name: readString(value.name, `columns[${index}].name`, ''),
    comment: readString(value.comment, `columns[${index}].comment`, ''),
    type: normalizeColumnType(value.type, id),
    nullable: readBoolean(value.nullable, `columns[${index}].nullable`, true),
    autoIncrement: readBoolean(value.autoIncrement, `columns[${index}].autoIncrement`, false),
    defaultValue: readNullableString(value.defaultValue, `columns[${index}].defaultValue`),
    order: readNumber(value.order, `columns[${index}].order`, index)
  } as Column
}

function normalizeSchema(value: UnknownRecord, index: number): Schema {
  return {
    ...value,
    id: readString(value.id, `schemas[${index}].id`, createId()),
    name: readString(value.name, `schemas[${index}].name`, ''),
    description: readString(value.description, `schemas[${index}].description`, '')
  } as Schema
}

function normalizeTable(value: UnknownRecord, index: number): Table {
  const timestamp = nowIso()
  return {
    ...value,
    id: readString(value.id, `tables[${index}].id`, createId()),
    schemaId: readString(value.schemaId, `tables[${index}].schemaId`),
    name: readString(value.name, `tables[${index}].name`, ''),
    displayName: typeof value.displayName === 'string' ? value.displayName : undefined,
    comment: readString(value.comment, `tables[${index}].comment`, ''),
    tableType: readString(value.tableType, `tables[${index}].tableType`, 'BASE TABLE'),
    color: readString(value.color, `tables[${index}].color`, ''),
    columnIds: readIdArray(value.columnIds, `tables[${index}].columnIds`),
    createdAt: readString(value.createdAt, `tables[${index}].createdAt`, timestamp),
    updatedAt: readString(value.updatedAt, `tables[${index}].updatedAt`, timestamp)
  } as Table
}

function normalizePrimaryKey(value: UnknownRecord, index: number): PrimaryKey {
  const id = readString(value.id, `primaryKeys[${index}].id`, createId())
  return {
    ...value,
    id,
    name: readString(value.name, `primaryKeys[${index}].name`, `PK_${id.slice(0, 8)}`),
    tableId: readString(value.tableId, `primaryKeys[${index}].tableId`),
    columnIds: readIdArray(value.columnIds, `primaryKeys[${index}].columnIds`)
  } as PrimaryKey
}

function normalizeForeignKeyMapping(value: UnknownRecord, index: number): ForeignKeyColumnMapping {
  return {
    sourceColumnId: readString(value.sourceColumnId, `columnMappings[${index}].sourceColumnId`),
    targetColumnId: readString(value.targetColumnId, `columnMappings[${index}].targetColumnId`)
  }
}

function normalizeForeignKey(value: UnknownRecord, index: number): ForeignKey {
  const id = readString(value.id, `foreignKeys[${index}].id`, createId())
  return {
    ...value,
    id,
    name: readString(value.name, `foreignKeys[${index}].name`, `FK_${id.slice(0, 8)}`),
    sourceTableId: readString(value.sourceTableId, `foreignKeys[${index}].sourceTableId`),
    targetTableId: readString(value.targetTableId, `foreignKeys[${index}].targetTableId`),
    columnMappings: readObjectArray(value.columnMappings, `foreignKeys[${index}].columnMappings`).map(normalizeForeignKeyMapping),
    onDelete: readEnum<ReferentialAction>(value.onDelete, `foreignKeys[${index}].onDelete`, REFERENTIAL_ACTIONS, 'RESTRICT'),
    onUpdate: readEnum<ReferentialAction>(value.onUpdate, `foreignKeys[${index}].onUpdate`, REFERENTIAL_ACTIONS, 'RESTRICT')
  } as ForeignKey
}

function normalizeIndexColumn(value: UnknownRecord, index: number): IndexColumn {
  return {
    columnId: readString(value.columnId, `columns[${index}].columnId`),
    direction: readEnum<SortDirection>(value.direction, `columns[${index}].direction`, SORT_DIRECTIONS, 'ASC'),
    prefixLength: readOptionalNumber(value.prefixLength, `columns[${index}].prefixLength`)
  }
}

function normalizeIndex(value: UnknownRecord, index: number): Index {
  const id = readString(value.id, `indexes[${index}].id`, createId())
  return {
    ...value,
    id,
    name: readString(value.name, `indexes[${index}].name`, `IDX_${id.slice(0, 8)}`),
    tableId: readString(value.tableId, `indexes[${index}].tableId`),
    columns: readObjectArray(value.columns, `indexes[${index}].columns`).map(normalizeIndexColumn),
    unique: readBoolean(value.unique, `indexes[${index}].unique`, false)
  } as Index
}

function normalizeUniqueConstraint(value: UnknownRecord, index: number): UniqueConstraint {
  const id = readString(value.id, `uniqueConstraints[${index}].id`, createId())
  return {
    ...value,
    id,
    name: readString(value.name, `uniqueConstraints[${index}].name`, `UQ_${id.slice(0, 8)}`),
    tableId: readString(value.tableId, `uniqueConstraints[${index}].tableId`),
    columnIds: readIdArray(value.columnIds, `uniqueConstraints[${index}].columnIds`)
  } as UniqueConstraint
}

function normalizeModel(value: unknown): Model {
  const raw = requireRecord(value, 'model')
  const timestamp = nowIso()
  const id = readString(raw.id, 'model.id', createId())
  const databaseType = readEnum<DatabaseType>(raw.databaseType, 'model.databaseType', SUPPORTED_DATABASE_TYPES, DEFAULT_DATABASE_TYPE)
  return {
    ...raw,
    id,
    name: readString(raw.name, 'model.name', '未命名模型'),
    description: readString(raw.description, 'model.description', ''),
    databaseType,
    dialectId: readEnum<DatabaseDialectId>(raw.dialectId, 'model.dialectId', SUPPORTED_DIALECT_IDS, DEFAULT_DIALECT_ID[databaseType]),
    schemas: readObjectArray(raw.schemas, 'model.schemas').map(normalizeSchema),
    tables: readObjectArray(raw.tables, 'model.tables').map(normalizeTable),
    columns: readObjectArray(raw.columns, 'model.columns').map(normalizeColumn),
    primaryKeys: readObjectArray(raw.primaryKeys, 'model.primaryKeys').map(normalizePrimaryKey),
    foreignKeys: readObjectArray(raw.foreignKeys, 'model.foreignKeys').map(normalizeForeignKey),
    indexes: readObjectArray(raw.indexes, 'model.indexes').map(normalizeIndex),
    uniqueConstraints: readObjectArray(raw.uniqueConstraints, 'model.uniqueConstraints').map(normalizeUniqueConstraint),
    createdAt: readString(raw.createdAt, 'model.createdAt', timestamp),
    updatedAt: readString(raw.updatedAt, 'model.updatedAt', timestamp)
  } as Model
}

function readRecordOrDefault(value: unknown, field: string): UnknownRecord {
  if (value === undefined || value === null) {
    return {}
  }
  return requireRecord(value, field)
}

function normalizePoint(value: unknown, field: string): Point {
  const raw = requireRecord(value, field)
  return {
    ...raw,
    x: readNumber(raw.x, `${field}.x`, 0),
    y: readNumber(raw.y, `${field}.y`, 0)
  } as Point
}

function normalizeSize(value: unknown, field: string): Size {
  const raw = requireRecord(value, field)
  return {
    ...raw,
    width: readNumber(raw.width, `${field}.width`, DEFAULT_NODE_WIDTH),
    height: readNumber(raw.height, `${field}.height`, DEFAULT_NODE_HEIGHT)
  } as Size
}

function normalizeViewport(value: unknown, field: string): DiagramViewport {
  const raw = readRecordOrDefault(value, field)
  return {
    ...raw,
    zoom: readNumber(raw.zoom, `${field}.zoom`, DEFAULT_DIAGRAM_ZOOM),
    x: readNumber(raw.x, `${field}.x`, 0),
    y: readNumber(raw.y, `${field}.y`, 0)
  } as DiagramViewport
}

function normalizeDisplaySettings(value: unknown, field: string): DiagramDisplaySettings {
  const raw = readRecordOrDefault(value, field)
  return {
    ...raw,
    showGrid: readBoolean(raw.showGrid, `${field}.showGrid`, true),
    density: readEnum<NodeDisplayDensity>(raw.density, `${field}.density`, NODE_DISPLAY_DENSITIES, 'balanced'),
    defaultNodeWidth: readNumber(raw.defaultNodeWidth, `${field}.defaultNodeWidth`, DEFAULT_NODE_WIDTH),
    defaultNodeHeight: readNumber(raw.defaultNodeHeight, `${field}.defaultNodeHeight`, DEFAULT_NODE_HEIGHT),
    fieldDisplayLimit: readNumber(raw.fieldDisplayLimit, `${field}.fieldDisplayLimit`, DEFAULT_FIELD_DISPLAY_LIMIT),
    showFieldTypes: readBoolean(raw.showFieldTypes, `${field}.showFieldTypes`, true),
    showNullability: readBoolean(raw.showNullability, `${field}.showNullability`, true),
    showComments: readBoolean(raw.showComments, `${field}.showComments`, false)
  } as DiagramDisplaySettings
}

function normalizeDisplayOverrides(value: unknown, field: string): Partial<DiagramDisplaySettings> {
  if (value === undefined || value === null) {
    return {}
  }
  const raw = requireRecord(value, field)
  const overrides: Partial<DiagramDisplaySettings> = { ...raw }
  if (raw.showGrid !== undefined) {
    overrides.showGrid = readBoolean(raw.showGrid, `${field}.showGrid`, true)
  }
  if (raw.density !== undefined) {
    overrides.density = readEnum<NodeDisplayDensity>(raw.density, `${field}.density`, NODE_DISPLAY_DENSITIES, 'balanced')
  }
  if (raw.defaultNodeWidth !== undefined) {
    overrides.defaultNodeWidth = readNumber(raw.defaultNodeWidth, `${field}.defaultNodeWidth`, DEFAULT_NODE_WIDTH)
  }
  if (raw.defaultNodeHeight !== undefined) {
    overrides.defaultNodeHeight = readNumber(raw.defaultNodeHeight, `${field}.defaultNodeHeight`, DEFAULT_NODE_HEIGHT)
  }
  if (raw.fieldDisplayLimit !== undefined) {
    overrides.fieldDisplayLimit = readNumber(raw.fieldDisplayLimit, `${field}.fieldDisplayLimit`, DEFAULT_FIELD_DISPLAY_LIMIT)
  }
  if (raw.showFieldTypes !== undefined) {
    overrides.showFieldTypes = readBoolean(raw.showFieldTypes, `${field}.showFieldTypes`, true)
  }
  if (raw.showNullability !== undefined) {
    overrides.showNullability = readBoolean(raw.showNullability, `${field}.showNullability`, true)
  }
  if (raw.showComments !== undefined) {
    overrides.showComments = readBoolean(raw.showComments, `${field}.showComments`, false)
  }
  return overrides
}

function normalizeNodeLayout(value: unknown, field: string): NodeLayout {
  const raw = requireRecord(value, field)
  return {
    ...raw,
    tableId: readString(raw.tableId, `${field}.tableId`),
    position: normalizePoint(raw.position, `${field}.position`),
    size: normalizeSize(raw.size, `${field}.size`),
    expanded: readBoolean(raw.expanded, `${field}.expanded`, DEFAULT_NODE_EXPANDED),
    visibleFieldLimit: readOptionalNumber(raw.visibleFieldLimit, `${field}.visibleFieldLimit`),
    displayOverrides: normalizeDisplayOverrides(raw.displayOverrides, `${field}.displayOverrides`)
  } as NodeLayout
}

function normalizeNodeLayoutMap(value: unknown, field: string, tableIds: Oid[]): Record<Oid, NodeLayout> {
  const raw = readRecordOrDefault(value, field)
  const layouts: Record<Oid, NodeLayout> = {}
  Object.entries(raw).forEach(([key, layoutValue]) => {
    const layout = normalizeNodeLayout(layoutValue, `${field}.${key}`)
    layouts[layout.tableId] = layout
  })
  tableIds.forEach((tableId, index) => {
    if (!layouts[tableId]) {
      layouts[tableId] = {
        tableId,
        position: { x: 80 + (index % 3) * DEFAULT_NODE_SPACING_X, y: 80 + Math.floor(index / 3) * DEFAULT_NODE_SPACING_Y },
        size: { width: DEFAULT_NODE_WIDTH, height: DEFAULT_NODE_HEIGHT },
        expanded: DEFAULT_NODE_EXPANDED
      }
    }
  })
  return layouts
}

function normalizeDiagram(value: UnknownRecord, index: number): Diagram {
  const timestamp = nowIso()
  const id = readString(value.id, `diagrams[${index}].id`, createId())
  const tableIds = readIdArray(value.tableIds, `diagrams[${index}].tableIds`)
  return {
    ...value,
    id,
    name: readString(value.name, `diagrams[${index}].name`, '未命名 ER 图'),
    description: readString(value.description, `diagrams[${index}].description`, ''),
    dialectId: readEnum<DatabaseDialectId>(value.dialectId, `diagrams[${index}].dialectId`, SUPPORTED_DIALECT_IDS, DEFAULT_DIALECT_ID.mysql),
    schemaId: readString(value.schemaId, `diagrams[${index}].schemaId`, ''),
    tableIds,
    nodeLayouts: normalizeNodeLayoutMap(value.nodeLayouts, `diagrams[${index}].nodeLayouts`, tableIds),
    viewport: normalizeViewport(value.viewport, `diagrams[${index}].viewport`),
    displaySettings: normalizeDisplaySettings(value.displaySettings, `diagrams[${index}].displaySettings`),
    order: readNumber(value.order, `diagrams[${index}].order`, index),
    createdAt: readString(value.createdAt, `diagrams[${index}].createdAt`, timestamp),
    updatedAt: readString(value.updatedAt, `diagrams[${index}].updatedAt`, timestamp)
  } as Diagram
}

function normalizeConnection(value: UnknownRecord, index: number): DatabaseConnectionConfig {
  const databaseType = readEnum<DatabaseType>(value.databaseType, `connections[${index}].databaseType`, SUPPORTED_DATABASE_TYPES, DEFAULT_DATABASE_TYPE)
  return {
    id: readString(value.id, `connections[${index}].id`, createId()),
    name: readString(value.name, `connections[${index}].name`, '未命名连接'),
    databaseType,
    dialectId: readEnum<DatabaseDialectId>(value.dialectId, `connections[${index}].dialectId`, SUPPORTED_DIALECT_IDS, DEFAULT_DIALECT_ID[databaseType]),
    host: readString(value.host, `connections[${index}].host`, '127.0.0.1'),
    port: readNumber(value.port, `connections[${index}].port`, 3306),
    database: readString(value.database, `connections[${index}].database`, ''),
    username: readString(value.username, `connections[${index}].username`, ''),
    credentialRef: readString(value.credentialRef, `connections[${index}].credentialRef`, createId()),
    ssl: readBoolean(value.ssl, `connections[${index}].ssl`, false),
    timeoutSeconds: readNumber(value.timeoutSeconds, `connections[${index}].timeoutSeconds`, 15),
    filePath: typeof value.filePath === 'string' ? value.filePath : undefined
  }
}

function normalizeDocument(value: UnknownRecord): PdmProjectDocument {
  const model = normalizeModel(value.model)
  const defaultSchemaId = model.schemas[0]?.id ?? ''
  return {
    ...value,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    format: readString(value.format, 'format', PDM_FILE_FORMAT),
    model,
    diagrams: readObjectArray(value.diagrams, 'diagrams').map((diagram, index) => {
      const normalized = normalizeDiagram(diagram, index)
      return { ...normalized, schemaId: normalized.schemaId || defaultSchemaId }
    }),
    connections: readObjectArray(value.connections, 'connections').map(normalizeConnection)
  } as PdmProjectDocument
}

/**
 * 读取外部文件时保留未知字段并补齐缺失 ID，支持格式前向兼容。
 */
export function migratePdmDocument(input: unknown): MigrationResult {
  const raw = requireRecord(input, '项目文件')
  const rawVersion = raw.schemaVersion
  const version = typeof rawVersion === 'number' && Number.isInteger(rawVersion) ? rawVersion : 0
  if (version < 0) {
    throw new Error(`项目文件 schemaVersion 不合法：${version}。`)
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(`项目文件 schemaVersion=${version} 高于当前支持版本 ${CURRENT_SCHEMA_VERSION}，请升级应用后再打开。`)
  }
  const document = normalizeDocument(raw)
  const migrations: string[] = []
  if (version < 1) {
    migrations.push('v0 → v1：补充 schemaVersion、format、Diagram 布局与模型集合默认值。')
  }
  if (version < 2) {
    migrations.push('v1 → v2：补充 ER 图方言/Schema 与项目数据库连接。')
  }
  return { document, fromVersion: version, toVersion: CURRENT_SCHEMA_VERSION, migrations }
}

export function parsePdmDocument(text: string): MigrationResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`项目文件 JSON 解析失败：${reason}`)
  }
  return migratePdmDocument(raw)
}

export function serializePdmDocument(document: PdmProjectDocument): string {
  const migrated = migratePdmDocument(document)
  return JSON.stringify(migrated.document, null, 2)
}
