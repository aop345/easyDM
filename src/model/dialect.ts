import { DEFAULT_DIALECT_ID, SUPPORTED_DATABASE_TYPES } from './constants'
import { getDatabaseDialect } from './dialects/registry'
import type { ColumnType, DatabaseType, LogicalType } from './types'

export type { ColumnTypeOption, NativeTypeConversion } from './dialects/contract'
export {
  getDatabaseDialect,
  getDefaultDialectId,
  getSupportedDialectIds,
  getSupportedDialects
} from './dialects/registry'

/**
 * 兼容旧调用：按数据库家族返回默认具体方言。
 */
function resolveLegacyDialect(databaseType: DatabaseType) {
  return getDatabaseDialect(DEFAULT_DIALECT_ID[databaseType])
}

export function getSupportedDatabaseTypes(): DatabaseType[] {
  return [...SUPPORTED_DATABASE_TYPES]
}

export function getSupportedReferentialActions(databaseType: DatabaseType) {
  return resolveLegacyDialect(databaseType).supportedReferentialActions()
}

export function getSupportedTableTypes(databaseType: DatabaseType): string[] {
  return resolveLegacyDialect(databaseType).supportedTableTypes()
}

export function getSupportedColumnTypes(databaseType: DatabaseType) {
  return resolveLegacyDialect(databaseType).getSupportedColumnTypes()
}

export function getNativeType(databaseType: DatabaseType, logicalType: LogicalType): string {
  return resolveLegacyDialect(databaseType).getNativeType(logicalType)
}

export function getColumnTypeCompatibilityIssue(databaseType: DatabaseType, type: ColumnType): string | null {
  return resolveLegacyDialect(databaseType).getColumnTypeCompatibilityIssue(type)
}

export function convertNativeType(databaseType: DatabaseType, nativeType: string) {
  return resolveLegacyDialect(databaseType).convertNativeType(nativeType)
}
