import type {
  Column,
  ColumnType,
  DatabaseConnectionConfig,
  DatabaseType,
  LogicalType,
  Model,
  Oid,
  ReferentialAction,
  Table
} from '../types'
import type { DatabaseDialectId } from '../types'

export type { DatabaseConnectionConfig } from '../types'

export interface ColumnTypeOption {
  logicalType: LogicalType
  nativeType: string
  supportsLength: boolean
  supportsPrecision: boolean
  supportsScale: boolean
  supportsUnsigned: boolean
}

export interface NativeTypeConversion {
  type: ColumnType
  warning?: string
}

export interface DdlGenerationOptions {
  dialectId: DatabaseDialectId
  dialect?: DatabaseType
  schemaName?: string
  tableIds?: Oid[]
  includePrimaryKeys: boolean
  includeForeignKeys: boolean
  includeIndexes: boolean
  includeUniqueConstraints: boolean
  includeComments: boolean
}

export interface DdlGenerationResult {
  sql: string
  dialect: DatabaseType
  dialectId: DatabaseDialectId
  orderedTableIds: Oid[]
  cycleGroups: Oid[][]
  warnings: string[]
  generatedAt: string
  options: DdlGenerationOptions
}

export interface DatabaseTestResult {
  success: boolean
  message: string
  latencyMs?: number
}

export interface ColumnMetadata {
  name: string
  nativeType: string
  nullable: boolean
  autoIncrement: boolean
  defaultValue: string | null
  comment: string
  order: number
}

export interface KeyMetadata {
  name: string
  columnNames: string[]
}

export interface IndexMetadata {
  name: string
  unique: boolean
  columns: Array<{ name: string; direction: 'ASC' | 'DESC'; prefixLength?: number }>
}

export interface ForeignKeyMetadata {
  name: string
  sourceTable: string
  sourceColumns: string[]
  targetTable: string
  targetColumns: string[]
  onDelete: ReferentialAction
  onUpdate: ReferentialAction
}

export interface TableMetadata {
  name: string
  comment: string
  columns: ColumnMetadata[]
  primaryKeys: KeyMetadata[]
  foreignKeys: ForeignKeyMetadata[]
  indexes: IndexMetadata[]
  uniqueConstraints: KeyMetadata[]
}

export interface SchemaMetadata {
  name: string
  tables: TableMetadata[]
}

export interface SchemaInspectionResult {
  schemas: SchemaMetadata[]
  warnings: string[]
  unsupportedFeatures: string[]
}

export interface DatabaseInspector {
  testConnection(config: DatabaseConnectionConfig, password: string): Promise<DatabaseTestResult>
  inspectSchema(config: DatabaseConnectionConfig, password: string): Promise<SchemaInspectionResult>
}

export interface DatabaseDialect {
  id: DatabaseDialectId
  label: string
  family: DatabaseType
  nativeTypes: Partial<Record<LogicalType, string>>
  lengthTypes: LogicalType[]
  precisionTypes: LogicalType[]
  unsignedTypes: LogicalType[]
  supportsUnsigned: boolean
  quoteIdentifier(name: string): string
  renderCreateSchema(name: string): string[]
  renderColumnType(type: ColumnType): string
  renderAutoIncrement(column: Column, primaryKeyColumns: Oid[]): string
  renderInlineColumnComment(column: Column, comment: string): string
  renderTableComment(table: Table, comment: string, qualifiedName: string): string[]
  renderColumnComment(table: Table, column: Column, comment: string, qualifiedName: string): string[]
  getSupportedColumnTypes(): ColumnTypeOption[]
  getNativeType(logicalType: LogicalType): string
  getColumnTypeCompatibilityIssue(type: ColumnType): string | null
  convertNativeType(nativeType: string): NativeTypeConversion
  supportedReferentialActions(): ReferentialAction[]
  supportedTableTypes(): string[]
  inspector: DatabaseInspector
}

export type DdlRenderModel = Model
