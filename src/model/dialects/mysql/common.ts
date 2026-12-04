import type { DatabaseDialectId } from '../../types'
import type { DatabaseDialect } from '../contract'
import { createDialect, escapeSqlText } from '../shared'

export function createMysqlDialect(id: DatabaseDialectId, label: string): DatabaseDialect {
  return createDialect({
    id,
    label,
    family: 'mysql',
    nativeTypes: {
      tinyint: 'TINYINT', smallint: 'SMALLINT', int: 'INT', bigint: 'BIGINT',
      decimal: 'DECIMAL', float: 'FLOAT', double: 'DOUBLE', boolean: 'TINYINT(1)',
      char: 'CHAR', varchar: 'VARCHAR', text: 'TEXT', date: 'DATE', time: 'TIME',
      datetime: 'DATETIME', timestamp: 'TIMESTAMP', json: 'JSON', blob: 'BLOB',
      uuid: 'CHAR(36)', enum: 'VARCHAR'
    },
    lengthTypes: ['char', 'varchar', 'enum'],
    precisionTypes: ['decimal'],
    unsignedTypes: ['tinyint', 'smallint', 'int', 'bigint', 'decimal', 'float', 'double'],
    supportsUnsigned: true,
    quote: (name) => `\`${name.replace(/`/g, '``')}\``,
    createSchema: (name) => [`CREATE DATABASE IF NOT EXISTS \`${name.replace(/`/g, '``')}\`;`],
    renderAutoIncrement: (column) => column.autoIncrement ? ' AUTO_INCREMENT' : '',
    inlineColumnComment: (column, comment) => column.comment || comment ? ` COMMENT '${escapeSqlText(comment, true)}'` : '',
    tableComment: (_table, comment, qualifiedName) => [`ALTER TABLE ${qualifiedName} COMMENT = '${escapeSqlText(comment, true)}';`],
    columnComment: () => [],
    referentialActions: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'],
    tableTypes: ['BASE TABLE', 'VIEW']
  })
}
