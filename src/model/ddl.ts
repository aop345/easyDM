import { DEFAULT_DIALECT_ID } from './constants'
import type { DdlGenerationOptions, DdlGenerationResult, DatabaseDialect } from './dialects/contract'
import { getDatabaseDialect } from './dialects/registry'
import { escapeSqlText } from './dialects/shared'
import { nowIso } from './factory'
import type { Column, Model, Oid, Table, ValidationIssue } from './types'

export type { DdlGenerationOptions, DdlGenerationResult } from './dialects/contract'

/**
 * 默认生成选项，向导启动时按当前模型覆盖方言。
 */
export const DEFAULT_DDL_OPTIONS: DdlGenerationOptions = {
  dialectId: 'mysql8',
  dialect: 'mysql',
  includePrimaryKeys: true,
  includeForeignKeys: true,
  includeIndexes: true,
  includeUniqueConstraints: true,
  includeComments: true
}

/**
 * 按外键依赖拓扑排序，DFS 报告循环分组；范围外与自引用不参与排序。
 */
function sortTables(model: Model, tableIds: Oid[]): { ordered: Oid[]; cycleGroups: Oid[][] } {
  const selected = new Set(tableIds)
  const edges = new Map<Oid, Oid[]>()
  tableIds.forEach((id) => edges.set(id, []))
  model.foreignKeys.forEach((fk) => {
    if (!selected.has(fk.sourceTableId) || !selected.has(fk.targetTableId) || fk.sourceTableId === fk.targetTableId) {
      return
    }
    edges.get(fk.sourceTableId)?.push(fk.targetTableId)
  })
  const visiting = new Set<Oid>()
  const visited = new Set<Oid>()
  const ordered: Oid[] = []
  const cycleGroups: Oid[][] = []
  const reportCycle = (group: Oid[]): void => {
    const normalized = [...new Set(group)].sort()
    if (!cycleGroups.some((existing) => existing.length === normalized.length && existing.every((id) => normalized.includes(id)))) {
      cycleGroups.push(normalized)
    }
  }
  const visit = (id: Oid, stack: Oid[]): void => {
    if (visiting.has(id)) {
      const index = stack.indexOf(id)
      reportCycle(index >= 0 ? stack.slice(index) : [...stack, id])
      return
    }
    if (visited.has(id)) {
      return
    }
    visiting.add(id)
    edges.get(id)?.forEach((target) => visit(target, [...stack, id]))
    visiting.delete(id)
    visited.add(id)
    ordered.push(id)
  }
  tableIds.forEach((id) => visit(id, []))
  return { ordered, cycleGroups }
}

function tableColumns(model: Model, table: Table): Column[] {
  const map = new Map(model.columns.map((column) => [column.id, column]))
  return table.columnIds.map((id) => map.get(id)).filter((column): column is Column => Boolean(column))
}

function primaryKeyColumns(model: Model, table: Table): Oid[] {
  return model.primaryKeys.find((key) => key.tableId === table.id)?.columnIds ?? []
}

function constraintName(prefix: string, table: Table, id: Oid): string {
  return `${prefix}_${table.name}_${id.slice(0, 8)}`
}

function renderTableName(table: Table, dialect: DatabaseDialect, options: DdlGenerationOptions): string {
  const name = dialect.quoteIdentifier(table.name)
  const schema = options.schemaName?.trim()
  return schema && dialect.id !== 'sqlite' ? `${dialect.quoteIdentifier(schema)}.${name}` : name
}

function renderDefaultValue(column: Column, dialect: DatabaseDialect): string {
  if (column.autoIncrement || column.defaultValue === undefined || column.defaultValue === null || column.defaultValue === '') {
    return ''
  }
  const value = column.defaultValue.trim()
  if (!value) {
    return ''
  }
  if (/^NULL$/i.test(value) || /^CURRENT_TIMESTAMP/i.test(value)) {
    return ` DEFAULT ${value.toUpperCase()}`
  }
  if (/^-?\d+(\.\d+)?$/.test(value)) {
    return ` DEFAULT ${value}`
  }
  return ` DEFAULT '${escapeSqlText(value, dialect.family === 'mysql')}'`
}

function renderCreateTable(
  model: Model,
  table: Table,
  columns: Column[],
  dialect: DatabaseDialect,
  options: DdlGenerationOptions
): string {
  const pkColumns = options.includePrimaryKeys ? primaryKeyColumns(model, table) : []
  const sqliteInlinePk = dialect.id === 'sqlite' && pkColumns.length === 1 && columns.find((column) => column.id === pkColumns[0])?.autoIncrement ? pkColumns[0] : null
  const lines = columns.map((column) => {
    const name = dialect.quoteIdentifier(column.name)
    if (sqliteInlinePk === column.id) {
      return `  ${name} INTEGER PRIMARY KEY AUTOINCREMENT${renderDefaultValue(column, dialect)}`
    }
    const inlineComment = options.includeComments ? dialect.renderInlineColumnComment(column, column.comment) : ''
    const autoIncrement = dialect.renderAutoIncrement(column, pkColumns)
    return `  ${name} ${dialect.renderColumnType(column.type)}${autoIncrement}${renderDefaultValue(column, dialect)}${column.nullable ? '' : ' NOT NULL'}${inlineComment}`
  })
  if (pkColumns.length > 0 && sqliteInlinePk === null) {
    const names = pkColumns.map((id) => dialect.quoteIdentifier(columns.find((column) => column.id === id)?.name ?? id))
    lines.push(`  PRIMARY KEY (${names.join(', ')})`)
  }
  if (options.includeUniqueConstraints) {
    model.uniqueConstraints.filter((constraint) => constraint.tableId === table.id).forEach((constraint) => {
      const names = constraint.columnIds.map((id) => dialect.quoteIdentifier(columns.find((column) => column.id === id)?.name ?? id))
      lines.push(`  CONSTRAINT ${dialect.quoteIdentifier(constraint.name || constraintName('UQ', table, constraint.id))} UNIQUE (${names.join(', ')})`)
    })
  }
  return `CREATE TABLE ${renderTableName(table, dialect, options)} (\n${lines.join(',\n')}\n);`
}

function renderIndexes(
  model: Model,
  table: Table,
  dialect: DatabaseDialect,
  options: DdlGenerationOptions
): string[] {
  if (!options.includeIndexes) {
    return []
  }
  const columns = tableColumns(model, table)
  return model.indexes.filter((index) => index.tableId === table.id).map((index) => {
    const names = index.columns.map((item) => {
      const name = dialect.quoteIdentifier(columns.find((column) => column.id === item.columnId)?.name ?? item.columnId)
      return dialect.family === 'mysql' && item.prefixLength !== undefined ? `${name}(${item.prefixLength})` : name
    })
    const unique = index.unique ? 'UNIQUE ' : ''
    return `CREATE ${unique}INDEX ${dialect.quoteIdentifier(index.name || constraintName('IDX', table, index.id))} ON ${renderTableName(table, dialect, options)} (${names.join(', ')});`
  })
}

function renderReferentialAction(action: string, dialect: DatabaseDialect): string {
  const normalized = action.replace(/_/g, ' ').toUpperCase() as 'RESTRICT' | 'CASCADE' | 'SET NULL' | 'NO ACTION' | 'SET DEFAULT'
  const supported = dialect.supportedReferentialActions()
  return supported.includes(normalized) ? normalized : supported[0]
}

function renderForeignKeys(
  model: Model,
  tables: Table[],
  dialect: DatabaseDialect,
  options: DdlGenerationOptions
): string[] {
  if (!options.includeForeignKeys) {
    return []
  }
  const selected = new Set(tables.map((table) => table.id))
  return model.foreignKeys
    .filter((fk) => selected.has(fk.sourceTableId) && selected.has(fk.targetTableId))
    .map((fk) => {
      const source = tables.find((table) => table.id === fk.sourceTableId)!
      const target = tables.find((table) => table.id === fk.targetTableId)!
      const sourceNames = fk.columnMappings.map((mapping) => dialect.quoteIdentifier(model.columns.find((column) => column.id === mapping.sourceColumnId)?.name ?? mapping.sourceColumnId))
      const targetNames = fk.columnMappings.map((mapping) => dialect.quoteIdentifier(model.columns.find((column) => column.id === mapping.targetColumnId)?.name ?? mapping.targetColumnId))
      const onDelete = renderReferentialAction(fk.onDelete, dialect)
      const onUpdate = renderReferentialAction(fk.onUpdate, dialect)
      return `ALTER TABLE ${renderTableName(source, dialect, options)} ADD CONSTRAINT ${dialect.quoteIdentifier(fk.name || constraintName('FK', source, fk.id))} FOREIGN KEY (${sourceNames.join(', ')}) REFERENCES ${renderTableName(target, dialect, options)} (${targetNames.join(', ')}) ON DELETE ${onDelete} ON UPDATE ${onUpdate};`
    })
}

/**
 * 只生成 SQL；连接数据库与执行语句不属于正向工程职责。
 */
export function generateDDL(model: Model, options: DdlGenerationOptions): DdlGenerationResult {
  const dialectId = options.dialectId ?? DEFAULT_DIALECT_ID[options.dialect ?? 'mysql']
  const dialect = getDatabaseDialect(dialectId)
  const warnings: string[] = []
  const tableIds = options.tableIds && options.tableIds.length > 0
    ? options.tableIds.filter((id) => model.tables.some((table) => table.id === id))
    : model.tables.map((table) => table.id)
  const { ordered, cycleGroups } = sortTables(model, tableIds)
  if (cycleGroups.length > 0) {
    warnings.push(`检测到 ${cycleGroups.length} 组循环外键，已按稳定顺序输出表，外键统一在全部表创建后添加。`)
  }
  if (dialect.id === 'sqlite' && options.includeComments) {
    warnings.push('SQLite 无原生表/字段注释，已使用 SQL 注释表达。')
  }
  if (dialect.id === 'sqlserver' && options.includeComments) {
    warnings.push('SQL Server 注释以 SQL 注释文本输出，未生成扩展属性脚本。')
  }
  if (dialect.id === 'oracle') {
    warnings.push('Oracle 自增使用 IDENTITY 语法，需 12c 及以上版本。')
  }

  const sections: string[] = [
    `-- easydm forward engineering`,
    `-- dialect: ${dialect.label} (${dialect.id})`,
    `-- generatedAt: ${nowIso()}`,
    ''
  ]
  const tableMap = new Map(model.tables.map((table) => [table.id, table]))
  cycleGroups.forEach((group, index) => {
    sections.push(`-- cycle ${index + 1}: ${group.map((id) => tableMap.get(id)?.name ?? id).join(' ↔ ')}`)
  })
  if (cycleGroups.length > 0) {
    sections.push('')
  }
  const schemaName = options.schemaName?.trim()
  if (schemaName) {
    const schemaStatements = dialect.renderCreateSchema(schemaName)
    if (schemaStatements.length > 0) {
      schemaStatements.forEach((line) => sections.push(line))
      sections.push('')
    }
  }

  ordered.forEach((tableId) => {
    const table = tableMap.get(tableId)
    if (!table) {
      return
    }
    const columns = tableColumns(model, table)
    sections.push(renderCreateTable(model, table, columns, dialect, options))
    const qualifiedName = renderTableName(table, dialect, options)
    if (options.includeComments && table.comment) {
      dialect.renderTableComment(table, table.comment, qualifiedName).forEach((line) => sections.push(line))
    }
    if (options.includeComments) {
      columns.filter((column) => column.comment).forEach((column) => {
        dialect.renderColumnComment(table, column, column.comment, qualifiedName).forEach((line) => sections.push(line))
      })
    }
    renderIndexes(model, table, dialect, options).forEach((line) => sections.push(line))
    sections.push('')
  })

  renderForeignKeys(model, ordered.map((id) => tableMap.get(id)!).filter(Boolean), dialect, options).forEach((line) => sections.push(line))
  if (options.includeForeignKeys) {
    sections.push('')
  }

  const normalizedOptions: DdlGenerationOptions = {
    ...options,
    dialectId: dialect.id,
    dialect: dialect.family,
    tableIds: [...(options.tableIds ?? [])]
  }
  return {
    sql: sections.join('\n').trimEnd() + '\n',
    dialect: dialect.family,
    dialectId: dialect.id,
    orderedTableIds: ordered,
    cycleGroups,
    warnings,
    generatedAt: nowIso(),
    options: normalizedOptions
  }
}

export function createDdlGenerationIssueReport(issues: ValidationIssue[]): { blocking: ValidationIssue[]; warnings: ValidationIssue[] } {
  return {
    blocking: issues.filter((issue) => issue.level === 'error'),
    warnings: issues.filter((issue) => issue.level === 'warning')
  }
}
