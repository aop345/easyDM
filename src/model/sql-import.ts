import type { ReferentialAction } from './types'
import type {
  ColumnMetadata,
  ForeignKeyMetadata,
  IndexMetadata,
  KeyMetadata,
  SchemaMetadata,
  TableMetadata
} from './reverse-engineering'

export interface SqlImportResult {
  schemas: SchemaMetadata[]
  warnings: string[]
  unsupportedFeatures: string[]
}

interface RawColumn {
  name: string
  nativeType: string
  nullable: boolean
  autoIncrement: boolean
  defaultValue: string | null
  comment: string
  order: number
}

interface RawTable {
  name: string
  comment: string
  columns: RawColumn[]
  primaryKeys: KeyMetadata[]
  foreignKeys: ForeignKeyMetadata[]
  indexes: IndexMetadata[]
  uniqueConstraints: KeyMetadata[]
}

const CREATE_TABLE_START = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([`"[\]]?[\w$]+[`"[\]]?(?:\.[`"[\]]?[\w$]+[`"[\]]?)?)\s*\(/gi

function cleanIdentifier(raw: string): string {
  return raw.replace(/[`"[\]]/g, '').split('.').pop() ?? ''
}

function findMatchingParen(sql: string, start: number): number {
  let depth = 0
  let quote: string | null = null
  for (let i = start; i < sql.length; i += 1) {
    const char = sql[i]
    if (quote) {
      if (char === quote && sql[i - 1] !== '\\') {
        quote = null
      }
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
    } else if (char === '(') {
      depth += 1
    } else if (char === ')') {
      depth -= 1
      if (depth === 0) {
        return i
      }
    }
  }
  return -1
}

function splitStatements(body: string): string[] {
  const parts: string[] = []
  let current = ''
  let depth = 0
  let quote: string | null = null
  for (const char of body) {
    if (quote) {
      current += char
      if (char === quote) {
        quote = null
      }
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
      current += char
      continue
    }
    if (char === '(') {
      depth += 1
    } else if (char === ')') {
      depth -= 1
    } else if (char === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim()) {
    parts.push(current.trim())
  }
  return parts
}

function parseNames(list: string): string[] {
  return list.split(',').map((item) => cleanIdentifier(item.trim().replace(/\(\s*\d+\s*\)\s*$/, '').replace(/^(ASC|DESC)\s+/i, ''))).filter(Boolean)
}

function parseReferentialAction(value: string | undefined, fallback: ReferentialAction): ReferentialAction {
  const normalized = value?.trim().toUpperCase().replace(/\s+/g, '_')
  return normalized && ['RESTRICT', 'CASCADE', 'SET_NULL', 'SET_DEFAULT', 'NO_ACTION'].includes(normalized) ? normalized as ReferentialAction : fallback
}

function parseNativeType(rest: string): string {
  const match = rest.match(/^\s*([A-Za-z][\w]*(?:\s*\([^)]*\))?(?:\s+(?:UNSIGNED|ZEROFILL))?(?:\s+CHARACTER\s+SET\s+\w+)?(?:\s+COLLATE\s+\w+)?)/i)
  return match?.[1]?.trim() ?? 'VARCHAR(255)'
}

function parseColumn(statement: string, order: number): RawColumn | null {
  const match = statement.match(/^([`"[\]]?[\w$]+[`"[\]]?)\s+([\s\S]+)$/)
  if (!match) {
    return null
  }
  const rest = match[2]
  const comment = rest.match(/COMMENT\s+['"]((?:[^'"]|'')*)['"]/i)?.[1] ?? ''
  const autoIncrement = /\bAUTO_INCREMENT\b|\bIDENTITY\b|\bSERIAL\b/i.test(rest)
  const isPrimary = /\bPRIMARY\s+KEY\b/i.test(rest)
  const nullable = !/\bNOT\s+NULL\b/i.test(rest) && !isPrimary
  const defaultMatch = rest.match(/\bDEFAULT\s+('(?:[^']|'')*'|"[^"]*"|[^\s,]+)/i)
  const defaultValue = defaultMatch ? defaultMatch[1].replace(/^['"]|['"]$/g, '').replace(/''/g, "'") : null
  return { name: cleanIdentifier(match[1]), nativeType: parseNativeType(rest), nullable, autoIncrement, defaultValue, comment, order }
}

function parseTable(body: string, tableName: string, options: string, warnings: string[]): RawTable {
  const table: RawTable = {
    name: tableName,
    comment: options.match(/COMMENT\s*=\s*['"]((?:[^'"]|'')*)['"]/i)?.[1] ?? '',
    columns: [],
    primaryKeys: [],
    foreignKeys: [],
    indexes: [],
    uniqueConstraints: []
  }
  const statements = splitStatements(body)
  statements.forEach((statement, index) => {
    const upper = statement.toUpperCase().replace(/\s+/g, ' ')
    if (upper.startsWith('PRIMARY KEY')) {
      const names = parseNames(statement.match(/PRIMARY\s+KEY\s*\(([^)]*)\)/i)?.[1] ?? '')
      table.primaryKeys.push({ name: `PK_${table.name}`, columnNames: names })
      return
    }
    if (upper.includes('FOREIGN KEY')) {
      const source = statement.match(/FOREIGN\s+KEY\s*\(([^)]*)\)/i)?.[1] ?? ''
      const target = statement.match(/REFERENCES\s+([`"\w.]+)\s*\(([^)]*)\)/i)
      if (target) {
        table.foreignKeys.push({
          name: cleanIdentifier(statement.match(/CONSTRAINT\s+([`"\w]+)/i)?.[1] ?? `FK_${table.name}_${index}`),
          sourceTable: tableName,
          sourceColumns: parseNames(source),
          targetTable: cleanIdentifier(target[1]),
          targetColumns: parseNames(target[2]),
          onDelete: parseReferentialAction(statement.match(/ON\s+DELETE\s+(CASCADE|RESTRICT|SET\s+NULL|SET\s+DEFAULT|NO\s+ACTION)/i)?.[1], 'RESTRICT'),
          onUpdate: parseReferentialAction(statement.match(/ON\s+UPDATE\s+(CASCADE|RESTRICT|SET\s+NULL|SET\s+DEFAULT|NO\s+ACTION)/i)?.[1], 'RESTRICT')
        })
      }
      return
    }
    if (upper.startsWith('UNIQUE KEY') || upper.startsWith('UNIQUE INDEX') || upper.startsWith('CONSTRAINT') && upper.includes('UNIQUE')) {
      const name = cleanIdentifier(statement.match(/(?:KEY|INDEX|CONSTRAINT)\s+([`"\w]+)/i)?.[1] ?? `UQ_${table.name}_${index}`)
      table.uniqueConstraints.push({ name, columnNames: parseNames(statement.match(/\(([^)]*)\)/)?.[1] ?? '') })
      return
    }
    if (upper.startsWith('KEY') || upper.startsWith('INDEX')) {
      const name = cleanIdentifier(statement.match(/(?:KEY|INDEX)\s+([`"\w]+)/i)?.[1] ?? `IDX_${table.name}_${index}`)
      const columns = statement.match(/\(([^)]*)\)/)?.[1] ?? ''
      table.indexes.push({
        name,
        unique: false,
        columns: splitStatements(columns).map((item) => {
          const parts = item.trim().split(/\s+/)
          return { name: cleanIdentifier(parts[0]), direction: (parts[1]?.toUpperCase() === 'DESC' ? 'DESC' : 'ASC') as 'ASC' | 'DESC' }
        }).filter((item) => Boolean(item.name))
      })
      return
    }
    if (upper.includes('CHECK')) {
      warnings.push(`表 ${table.name} 的 CHECK 约束已跳过。`)
      return
    }
    const column = parseColumn(statement, table.columns.length)
    if (column) {
      table.columns.push(column)
      if (isPrimaryInline(statement)) {
        table.primaryKeys.push({ name: `PK_${table.name}`, columnNames: [column.name] })
      }
    }
  })
  const inlineKeys = table.primaryKeys.filter((key) => key.columnNames.length === 1)
  if (inlineKeys.length > 1) {
    table.primaryKeys = [{ name: `PK_${table.name}`, columnNames: inlineKeys.flatMap((key) => key.columnNames) }]
  }
  return table
}

function isPrimaryInline(statement: string): boolean {
  return /\bPRIMARY\s+KEY\b/i.test(statement) && !/^CONSTRAINT/i.test(statement.trim())
}

/**
 * 解析 CREATE TABLE 语句为通用表元数据；不支持的语句以警告形式返回。
 */
export function parseSqlDdl(sql: string): SqlImportResult {
  const warnings: string[] = []
  const unsupportedFeatures: string[] = []
  const tables: RawTable[] = []
  for (const match of sql.matchAll(CREATE_TABLE_START)) {
    const tableName = cleanIdentifier(match[1])
    if (!tableName) {
      continue
    }
    const openParen = (match.index ?? 0) + match[0].length - 1
    const closeParen = findMatchingParen(sql, openParen)
    if (closeParen < 0) {
      warnings.push(`表 ${tableName} 的 CREATE TABLE 语句不完整。`)
      continue
    }
    const options = sql.slice(closeParen + 1, sql.indexOf(';', closeParen) === -1 ? sql.length : sql.indexOf(';', closeParen))
    tables.push(parseTable(sql.slice(openParen + 1, closeParen), tableName, options, warnings))
  }
  if (/\bCREATE\s+(OR\s+REPLACE\s+)?(VIEW|TRIGGER|PROCEDURE|FUNCTION)\b/i.test(sql)) {
    unsupportedFeatures.push('视图、存储过程、触发器与函数不在导入范围内。')
  }
  if (/\bALTER\s+TABLE\b/i.test(sql)) {
    unsupportedFeatures.push('ALTER TABLE 语句未解析，请检查主键/外键是否完整。')
  }
  if (tables.length === 0) {
    warnings.push('未解析到 CREATE TABLE 语句。')
  }
  const schemas: SchemaMetadata[] = [{
    name: 'imported',
    tables: tables.map((table): TableMetadata => ({
      name: table.name,
      comment: table.comment,
      columns: table.columns.map((column): ColumnMetadata => ({
        name: column.name,
        nativeType: column.nativeType,
        nullable: column.nullable,
        autoIncrement: column.autoIncrement,
        defaultValue: column.defaultValue,
        comment: column.comment,
        order: column.order
      })),
      primaryKeys: table.primaryKeys,
      foreignKeys: table.foreignKeys,
      indexes: table.indexes,
      uniqueConstraints: table.uniqueConstraints
    }))
  }]
  return { schemas, warnings, unsupportedFeatures }
}
