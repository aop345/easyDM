import { DEFAULT_DIALECT_ID } from '../constants'
import type { DatabaseDialectId, DatabaseType } from '../types'
import type { DatabaseDialect } from './contract'
import { mysql57Dialect } from './mysql/mysql57'
import { mysql8Dialect } from './mysql/mysql8'
import { oracleDialect } from './oracle'
import { postgresDialect } from './postgresql'
import { sqlServerDialect } from './sqlserver'
import { sqliteDialect } from './sqlite'

const DIALECTS: Record<DatabaseDialectId, DatabaseDialect> = {
  mysql8: mysql8Dialect,
  mysql57: mysql57Dialect,
  sqlserver: sqlServerDialect,
  oracle: oracleDialect,
  postgresql: postgresDialect,
  sqlite: sqliteDialect
}

/**
 * 方言注册表，所有正向与逆向能力都从这里取用。
 */
export function getDatabaseDialect(id: DatabaseDialectId): DatabaseDialect {
  return DIALECTS[id]
}

export function getDefaultDialectId(family: DatabaseType): DatabaseDialectId {
  return DEFAULT_DIALECT_ID[family]
}

export function getSupportedDialects(): DatabaseDialect[] {
  return Object.values(DIALECTS)
}

export function getSupportedDialectIds(): DatabaseDialectId[] {
  return Object.keys(DIALECTS) as DatabaseDialectId[]
}
