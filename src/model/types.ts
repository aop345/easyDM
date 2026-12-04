/**
 * PDM 与 ER 图布局核心数据结构定义。
 * 对象关系：Model 1—N Schema / Table；Table N—1 Schema；Table 1—N Column。
 * PrimaryKey / ForeignKey / Index / UniqueConstraint 均通过对象 ID 引用 Column。
 * 一份 PDM 可被多张 Diagram 共享，同一 Table 可在多张图中出现但只保留一份结构定义。
 * 以 UI PRD 第 23 节的多 ER 图基线为准；产品 PRD 原「每项目一图」决策不再作为实现依据。
 * Diagram 只保存布局与表 ID 引用，连线由 PDM 外键派生，节点移动不会修改 PDM 结构。
 */
export type Oid = string

export type DatabaseType = 'mysql' | 'postgresql' | 'sqlserver' | 'sqlite' | 'oracle'

/**
 * 具体方言 ID，用于区分同族数据库的不同版本。
 */
export type DatabaseDialectId = 'mysql8' | 'mysql57' | 'sqlserver' | 'oracle' | 'postgresql' | 'sqlite'

export interface DatabaseConnectionConfig {
  id: Oid
  name: string
  databaseType: DatabaseType
  dialectId?: DatabaseDialectId
  host: string
  port: number
  database: string
  username: string
  credentialRef: string
  ssl: boolean
  timeoutSeconds: number
  filePath?: string
}

export type LogicalType =
  | 'tinyint'
  | 'smallint'
  | 'int'
  | 'bigint'
  | 'decimal'
  | 'float'
  | 'double'
  | 'boolean'
  | 'char'
  | 'varchar'
  | 'text'
  | 'date'
  | 'time'
  | 'datetime'
  | 'timestamp'
  | 'json'
  | 'blob'
  | 'uuid'
  | 'enum'

export type SortDirection = 'ASC' | 'DESC'

export type ReferentialAction =
  | 'RESTRICT'
  | 'CASCADE'
  | 'SET NULL'
  | 'NO ACTION'
  | 'SET DEFAULT'

export interface ColumnType {
  logicalType: LogicalType
  nativeType: string
  length?: number
  precision?: number
  scale?: number
  unsigned?: boolean
  timezone?: boolean
}

export interface Model {
  id: Oid
  name: string
  description: string
  databaseType: DatabaseType
  dialectId: DatabaseDialectId
  schemas: Schema[]
  tables: Table[]
  columns: Column[]
  primaryKeys: PrimaryKey[]
  foreignKeys: ForeignKey[]
  indexes: Index[]
  uniqueConstraints: UniqueConstraint[]
  createdAt: string
  updatedAt: string
}

export interface Schema {
  id: Oid
  name: string
  description: string
}

export interface Column {
  id: Oid
  tableId: Oid
  name: string
  comment: string
  type: ColumnType
  nullable: boolean
  autoIncrement: boolean
  defaultValue: string | null
  order: number
}

export interface Table {
  id: Oid
  schemaId: Oid
  name: string
  displayName?: string
  comment: string
  tableType: string
  color?: string
  columnIds: Oid[]
  createdAt: string
  updatedAt: string
}

export interface PrimaryKey {
  id: Oid
  name: string
  tableId: Oid
  columnIds: Oid[]
}

export interface ForeignKeyColumnMapping {
  sourceColumnId: Oid
  targetColumnId: Oid
}

export interface ForeignKey {
  id: Oid
  name: string
  sourceTableId: Oid
  targetTableId: Oid
  columnMappings: ForeignKeyColumnMapping[]
  onDelete: ReferentialAction
  onUpdate: ReferentialAction
}

export interface IndexColumn {
  columnId: Oid
  direction: SortDirection
  prefixLength?: number
}

export interface Index {
  id: Oid
  name: string
  tableId: Oid
  columns: IndexColumn[]
  unique: boolean
}

export interface UniqueConstraint {
  id: Oid
  name: string
  tableId: Oid
  columnIds: Oid[]
}

export type NodeDisplayDensity = 'compact' | 'balanced' | 'detailed'

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface DiagramViewport {
  zoom: number
  x: number
  y: number
}

export interface DiagramDisplaySettings {
  showGrid: boolean
  density: NodeDisplayDensity
  defaultNodeWidth: number
  defaultNodeHeight: number
  fieldDisplayLimit: number
  showFieldTypes: boolean
  showNullability: boolean
  showComments: boolean
}

export interface NodeLayout {
  tableId: Oid
  position: Point
  size: Size
  expanded: boolean
  visibleFieldLimit?: number
  displayOverrides?: Partial<DiagramDisplaySettings>
}

export type DiagramEdgeCardinality = '1:1' | '1:N'

export interface DiagramEdge {
  id: Oid
  foreignKeyId: Oid
  name: string
  sourceTableId: Oid
  targetTableId: Oid
  columnMappings: ForeignKeyColumnMapping[]
  cardinality: DiagramEdgeCardinality
}

export interface Diagram {
  id: Oid
  name: string
  description: string
  dialectId: DatabaseDialectId
  schemaId: Oid
  tableIds: Oid[]
  nodeLayouts: Record<Oid, NodeLayout>
  viewport: DiagramViewport
  displaySettings: DiagramDisplaySettings
  order: number
  createdAt: string
  updatedAt: string
}

export type DiagramReference = Diagram

export interface PdmProjectDocument {
  schemaVersion: number
  format: string
  model: Model
  diagrams: Diagram[]
  connections: DatabaseConnectionConfig[]
}

export type ValidationLevel = 'error' | 'warning' | 'info'

export type ValidationObjectType =
  | 'model'
  | 'schema'
  | 'table'
  | 'column'
  | 'primaryKey'
  | 'foreignKey'
  | 'index'
  | 'uniqueConstraint'
  | 'diagram'

export interface ValidationIssue {
  level: ValidationLevel
  code: string
  message: string
  objectId: Oid
  objectType: ValidationObjectType
  objectName?: string
  path?: string
}

export interface ValidationReport {
  issues: ValidationIssue[]
  errorCount: number
  warningCount: number
  infoCount: number
  valid: boolean
}

export type DeleteImpactKind =
  | 'column'
  | 'primaryKey'
  | 'foreignKey'
  | 'index'
  | 'uniqueConstraint'
  | 'diagram'

export interface DeleteImpactItem {
  kind: DeleteImpactKind
  id: Oid
  name: string
  reason: string
}

export interface DeleteTableImpact {
  tableId: Oid
  tableName: string
  schemaId: Oid
  items: DeleteImpactItem[]
  foreignKeyIds: Oid[]
  diagramIds: Oid[]
}

export interface DeleteTableResult {
  model: Model
  impact: DeleteTableImpact
  removedObjectIds: Oid[]
}

export interface ColumnConstraintFlags {
  primary: boolean
  foreign: boolean
  unique: boolean
  indexed: boolean
}
