import type { DatabaseDialect } from '../contract'
import { createDialect, escapeSqlText } from '../shared'

const quote = (name: string): string => `"${name.replace(/"/g, '""')}"`

/**
 * SQLite 方言实现。
 */
export const sqliteDialect: DatabaseDialect = createDialect({
  id: 'sqlite',
  label: 'SQLite',
  family: 'sqlite',
  nativeTypes: {
    tinyint: 'INTEGER', smallint: 'INTEGER', int: 'INTEGER', bigint: 'INTEGER',
    decimal: 'NUMERIC', float: 'REAL', double: 'REAL', boolean: 'INTEGER',
    char: 'TEXT', varchar: 'TEXT', text: 'TEXT', date: 'TEXT', time: 'TEXT',
    datetime: 'TEXT', timestamp: 'TEXT', json: 'TEXT', blob: 'BLOB',
    uuid: 'TEXT', enum: 'TEXT'
  },
  lengthTypes: [],
  precisionTypes: [],
  unsignedTypes: [],
  supportsUnsigned: false,
  quote,
  createSchema: () => [],
  renderAutoIncrement: (column, primaryKeyColumns) => column.autoIncrement && primaryKeyColumns.length === 1 && primaryKeyColumns[0] === column.id ? ' AUTOINCREMENT' : '',
  tableComment: (table, comment) => [`-- 表 ${table.name}: ${escapeSqlText(comment)}`],
  columnComment: (_table, column, comment) => [`-- 字段 ${column.name}: ${escapeSqlText(comment)}`],
  referentialActions: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'],
  tableTypes: ['BASE TABLE', 'VIEW']
})
