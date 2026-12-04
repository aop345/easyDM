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
  PDM_FILE_FORMAT,
  UUID_V4_PATTERN
} from './constants'
import type {
  Column,
  ColumnType,
  DatabaseDialectId,
  DatabaseType,
  Diagram,
  DiagramDisplaySettings,
  DiagramViewport,
  NodeLayout,
  ForeignKey,
  ForeignKeyColumnMapping,
  Index,
  IndexColumn,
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

export function nowIso(): string {
  return new Date().toISOString()
}

/**
 * 优先使用 crypto.randomUUID；降级生成 UUID v4 并修正版本位与变体位。
 */
export function createId(): Oid {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16)
    const value = char === 'x' ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

export function isOid(value: unknown): value is Oid {
  return typeof value === 'string' && UUID_V4_PATTERN.test(value)
}

export interface CreateModelOptions {
  id?: Oid
  name: string
  description?: string
  databaseType?: DatabaseType
  dialectId?: DatabaseDialectId
  createdAt?: string
  updatedAt?: string
}

export function createEmptyModel(options: CreateModelOptions): Model {
  const timestamp = nowIso()
  const databaseType = options.databaseType ?? DEFAULT_DATABASE_TYPE
  return {
    id: options.id ?? createId(),
    name: options.name,
    description: options.description ?? '',
    databaseType,
    dialectId: options.dialectId ?? DEFAULT_DIALECT_ID[databaseType],
    schemas: [],
    tables: [],
    columns: [],
    primaryKeys: [],
    foreignKeys: [],
    indexes: [],
    uniqueConstraints: [],
    createdAt: options.createdAt ?? timestamp,
    updatedAt: options.updatedAt ?? timestamp
  }
}

/**
 * 生成未占用的随机 Schema 名称，避免多张 ER 图共用同一个 Schema。
 */
export function createRandomSchemaName(usedNames: Iterable<string> = []): string {
  const used = new Set(usedNames)
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const name = `Schema_${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`
    if (!used.has(name)) {
      return name
    }
  }
  return `Schema_${createId().replace(/-/g, '').slice(0, 4).toUpperCase()}`
}

export interface CreateSchemaOptions {
  id?: Oid
  name: string
  description?: string
}

export function createSchema(options: CreateSchemaOptions): Schema {
  return {
    id: options.id ?? createId(),
    name: options.name,
    description: options.description ?? ''
  }
}

export interface CreateColumnOptions {
  id?: Oid
  tableId: Oid
  name: string
  comment?: string
  type: ColumnType
  nullable?: boolean
  autoIncrement?: boolean
  defaultValue?: string | null
  order?: number
}

export function createColumn(options: CreateColumnOptions): Column {
  return {
    id: options.id ?? createId(),
    tableId: options.tableId,
    name: options.name,
    comment: options.comment ?? '',
    type: options.type,
    nullable: options.nullable ?? true,
    autoIncrement: options.autoIncrement ?? false,
    defaultValue: options.defaultValue ?? null,
    order: options.order ?? 0
  }
}

export interface CreateTableOptions {
  id?: Oid
  schemaId: Oid
  name: string
  displayName?: string
  comment?: string
  tableType?: string
  color?: string
  columnIds?: Oid[]
  createdAt?: string
  updatedAt?: string
}

export function createTable(options: CreateTableOptions): Table {
  const timestamp = nowIso()
  return {
    id: options.id ?? createId(),
    schemaId: options.schemaId,
    name: options.name,
    displayName: options.displayName,
    comment: options.comment ?? '',
    tableType: options.tableType ?? 'BASE TABLE',
    color: options.color ?? '',
    columnIds: options.columnIds ?? [],
    createdAt: options.createdAt ?? timestamp,
    updatedAt: options.updatedAt ?? timestamp
  }
}

export interface CreatePrimaryKeyOptions {
  id?: Oid
  name?: string
  tableId: Oid
  columnIds: Oid[]
}

export function createPrimaryKey(options: CreatePrimaryKeyOptions): PrimaryKey {
  return {
    id: options.id ?? createId(),
    name: options.name ?? `PK_${options.tableId.slice(0, 8)}`,
    tableId: options.tableId,
    columnIds: [...options.columnIds]
  }
}

export interface CreateForeignKeyOptions {
  id?: Oid
  name?: string
  sourceTableId: Oid
  targetTableId: Oid
  columnMappings: ForeignKeyColumnMapping[]
  onDelete?: ReferentialAction
  onUpdate?: ReferentialAction
}

export function createForeignKey(options: CreateForeignKeyOptions): ForeignKey {
  return {
    id: options.id ?? createId(),
    name: options.name ?? `FK_${options.sourceTableId.slice(0, 8)}_${options.targetTableId.slice(0, 8)}`,
    sourceTableId: options.sourceTableId,
    targetTableId: options.targetTableId,
    columnMappings: options.columnMappings.map((mapping) => ({
      sourceColumnId: mapping.sourceColumnId,
      targetColumnId: mapping.targetColumnId
    })),
    onDelete: options.onDelete ?? 'RESTRICT',
    onUpdate: options.onUpdate ?? 'RESTRICT'
  }
}

export interface CreateIndexOptions {
  id?: Oid
  name?: string
  tableId: Oid
  columns: IndexColumn[]
  unique?: boolean
}

export function createIndex(options: CreateIndexOptions): Index {
  return {
    id: options.id ?? createId(),
    name: options.name ?? `IDX_${options.tableId.slice(0, 8)}`,
    tableId: options.tableId,
    columns: options.columns.map((column) => ({
      columnId: column.columnId,
      direction: column.direction ?? 'ASC',
      prefixLength: column.prefixLength
    })),
    unique: options.unique ?? false
  }
}

export interface CreateUniqueConstraintOptions {
  id?: Oid
  name?: string
  tableId: Oid
  columnIds: Oid[]
}

export function createUniqueConstraint(options: CreateUniqueConstraintOptions): UniqueConstraint {
  return {
    id: options.id ?? createId(),
    name: options.name ?? `UQ_${options.tableId.slice(0, 8)}`,
    tableId: options.tableId,
    columnIds: [...options.columnIds]
  }
}

export interface CreateNodeLayoutOptions {
  position?: { x: number; y: number }
  size?: { width: number; height: number }
  expanded?: boolean
  visibleFieldLimit?: number
  displayOverrides?: Partial<DiagramDisplaySettings>
}

export function createNodeLayout(tableId: Oid, options: CreateNodeLayoutOptions = {}): NodeLayout {
  return {
    tableId,
    position: { x: options.position?.x ?? 80, y: options.position?.y ?? 80 },
    size: { width: options.size?.width ?? DEFAULT_NODE_WIDTH, height: options.size?.height ?? DEFAULT_NODE_HEIGHT },
    expanded: options.expanded ?? DEFAULT_NODE_EXPANDED,
    visibleFieldLimit: options.visibleFieldLimit,
    displayOverrides: options.displayOverrides
  }
}

export interface CreateDiagramViewportOptions {
  zoom?: number
  x?: number
  y?: number
}

export function createDiagramViewport(options: CreateDiagramViewportOptions = {}): DiagramViewport {
  return {
    zoom: options.zoom ?? DEFAULT_DIAGRAM_ZOOM,
    x: options.x ?? 0,
    y: options.y ?? 0
  }
}

export interface CreateDiagramDisplaySettingsOptions {
  showGrid?: boolean
  density?: DiagramDisplaySettings['density']
  defaultNodeWidth?: number
  defaultNodeHeight?: number
  fieldDisplayLimit?: number
  showFieldTypes?: boolean
  showNullability?: boolean
  showComments?: boolean
}

export function createDiagramDisplaySettings(options: CreateDiagramDisplaySettingsOptions = {}): DiagramDisplaySettings {
  return {
    showGrid: options.showGrid ?? true,
    density: options.density ?? 'balanced',
    defaultNodeWidth: options.defaultNodeWidth ?? DEFAULT_NODE_WIDTH,
    defaultNodeHeight: options.defaultNodeHeight ?? DEFAULT_NODE_HEIGHT,
    fieldDisplayLimit: options.fieldDisplayLimit ?? DEFAULT_FIELD_DISPLAY_LIMIT,
    showFieldTypes: options.showFieldTypes ?? true,
    showNullability: options.showNullability ?? true,
    showComments: options.showComments ?? false
  }
}

export interface CreateDiagramOptions {
  id?: Oid
  name: string
  description?: string
  dialectId?: DatabaseDialectId
  schemaId?: Oid
  tableIds?: Oid[]
  nodeLayouts?: Record<Oid, NodeLayout>
  viewport?: DiagramViewport
  displaySettings?: DiagramDisplaySettings
  order?: number
  createdAt?: string
  updatedAt?: string
}

export function createDiagram(options: CreateDiagramOptions): Diagram {
  const timestamp = nowIso()
  const tableIds = options.tableIds ?? []
  const nodeLayouts: Record<Oid, NodeLayout> = { ...options.nodeLayouts }
  tableIds.forEach((tableId, index) => {
    if (!nodeLayouts[tableId]) {
      nodeLayouts[tableId] = createNodeLayout(tableId, {
        position: { x: 80 + (index % 3) * DEFAULT_NODE_SPACING_X, y: 80 + Math.floor(index / 3) * DEFAULT_NODE_SPACING_Y }
      })
    }
  })
  return {
    id: options.id ?? createId(),
    name: options.name,
    description: options.description ?? '',
    dialectId: options.dialectId ?? DEFAULT_DIALECT_ID.mysql,
    schemaId: options.schemaId ?? '',
    tableIds: [...tableIds],
    nodeLayouts,
    viewport: options.viewport ?? createDiagramViewport(),
    displaySettings: options.displaySettings ?? createDiagramDisplaySettings(),
    order: options.order ?? 0,
    createdAt: options.createdAt ?? timestamp,
    updatedAt: options.updatedAt ?? timestamp
  }
}

export type CreateDiagramReferenceOptions = CreateDiagramOptions

export function createDiagramReference(options: CreateDiagramReferenceOptions): Diagram {
  return createDiagram(options)
}

export interface CreateEmptyProjectDocumentOptions {
  modelName: string
  databaseType?: DatabaseType
  dialectId?: DatabaseDialectId
  diagramName?: string
}

export function createEmptyProjectDocument(options: CreateEmptyProjectDocumentOptions): PdmProjectDocument {
  const model = createEmptyModel({
    name: options.modelName,
    databaseType: options.databaseType ?? DEFAULT_DATABASE_TYPE,
    dialectId: options.dialectId
  })
  model.schemas.push(createSchema({ name: createRandomSchemaName(model.schemas.map((schema) => schema.name)) }))
  const diagram = createDiagramReference({
    name: options.diagramName ?? '默认 ER 图',
    dialectId: model.dialectId,
    schemaId: model.schemas[0].id
  })
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    format: PDM_FILE_FORMAT,
    model,
    diagrams: [diagram],
    connections: []
  }
}

export function createColumnType(
  logicalType: ColumnType['logicalType'],
  nativeType: string,
  options: Partial<Omit<ColumnType, 'logicalType' | 'nativeType'>> = {}
): ColumnType {
  return {
    logicalType,
    nativeType,
    length: options.length,
    precision: options.precision,
    scale: options.scale,
    unsigned: options.unsigned,
    timezone: options.timezone
  }
}

export function createIndexColumn(columnId: Oid, direction: SortDirection = 'ASC', prefixLength?: number): IndexColumn {
  return { columnId, direction, prefixLength }
}

export function createForeignKeyColumnMapping(sourceColumnId: Oid, targetColumnId: Oid): ForeignKeyColumnMapping {
  return { sourceColumnId, targetColumnId }
}
