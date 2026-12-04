import type { DatabaseDialect } from '../contract'
import { createDialect, escapeSqlText } from '../shared'

const quote = (name: string): string => `[${name.replace(/]/g, ']]')}]`

/**
 * SQL Server 方言实现。
 */
export const sqlServerDialect: DatabaseDialect = createDialect({
  id: 'sqlserver',
  label: 'SQL Server',
  family: 'sqlserver',
  nativeTypes: {
    tinyint: 'TINYINT', smallint: 'SMALLINT', int: 'INT', bigint: 'BIGINT',
    decimal: 'DECIMAL', float: 'REAL', double: 'FLOAT', boolean: 'BIT',
    char: 'CHAR', varchar: 'VARCHAR', text: 'NVARCHAR(MAX)', date: 'DATE', time: 'TIME',
    datetime: 'DATETIME2', timestamp: 'DATETIME2', json: 'NVARCHAR(MAX)', blob: 'VARBINARY(MAX)',
    uuid: 'UNIQUEIDENTIFIER', enum: 'NVARCHAR(64)'
  },
  lengthTypes: ['char', 'varchar', 'enum'],
  precisionTypes: ['decimal'],
  unsignedTypes: [],
  supportsUnsigned: false,
  quote,
  createSchema: (name) => [`IF SCHEMA_ID(N'${escapeSqlText(name)}') IS NULL EXEC(N'CREATE SCHEMA ${quote(name)}');`],
  renderAutoIncrement: (column) => column.autoIncrement ? ' IDENTITY(1,1)' : '',
  tableComment: (table, comment) => [`-- 表 ${table.name}: ${escapeSqlText(comment)}`],
  columnComment: (_table, column, comment) => [`-- 字段 ${column.name}: ${escapeSqlText(comment)}`],
  referentialActions: ['NO ACTION', 'CASCADE', 'SET NULL', 'SET DEFAULT'],
  tableTypes: ['BASE TABLE', 'PARTITIONED TABLE']
})
