/**
 * 统一构造 SchemaInspectionResult，避免各方言返回结构漂移。
 */
function createResult() {
  return { schemas: [], warnings: [], unsupportedFeatures: [] }
}

/**
 * 创建或取得 schema 节点。
 */
function upsertSchema(result, name) {
  const schemaName = String(name ?? 'main')
  let schema = result.schemas.find((item) => item.name === schemaName)
  if (!schema) {
    schema = { name: schemaName, tables: [] }
    result.schemas.push(schema)
  }
  return schema
}

/**
 * 创建或取得表节点。
 */
function upsertTable(schema, name, comment = '') {
  const tableName = String(name ?? '')
  let table = schema.tables.find((item) => item.name === tableName)
  if (!table) {
    table = {
      name: tableName,
      comment: String(comment ?? ''),
      columns: [],
      primaryKeys: [],
      foreignKeys: [],
      indexes: [],
      uniqueConstraints: []
    }
    schema.tables.push(table)
  }
  return table
}

/**
 * 添加字段元数据。
 */
function addColumn(table, column) {
  table.columns.push({
    name: String(column.name),
    nativeType: String(column.nativeType ?? ''),
    nullable: Boolean(column.nullable),
    autoIncrement: Boolean(column.autoIncrement),
    defaultValue: column.defaultValue === undefined ? null : column.defaultValue,
    comment: String(column.comment ?? ''),
    order: Number(column.order) || 0
  })
}

/**
 * 添加主键或唯一约束；同名的多列约束会合并。
 */
function addKey(list, name, columnNames) {
  const keyName = String(name ?? '')
  const names = columnNames.map((item) => String(item))
  const existing = list.find((item) => item.name === keyName)
  if (existing) {
    names.forEach((columnName) => {
      if (!existing.columnNames.includes(columnName)) existing.columnNames.push(columnName)
    })
    return
  }
  list.push({ name: keyName, columnNames: names })
}

/**
 * 添加索引；同名的多列索引会合并。
 */
function addIndex(table, index) {
  const indexName = String(index.name ?? '')
  const existing = table.indexes.find((item) => item.name === indexName)
  const columns = (index.columns || []).map((column) => ({
    name: String(column.name),
    direction: column.direction === 'DESC' ? 'DESC' : 'ASC',
    ...(column.prefixLength === undefined ? {} : { prefixLength: Number(column.prefixLength) })
  }))
  if (existing) {
    columns.forEach((column) => {
      if (!existing.columns.some((item) => item.name === column.name)) existing.columns.push(column)
    })
    return
  }
  table.indexes.push({ name: indexName, unique: Boolean(index.unique), columns })
}

/**
 * 添加外键元数据。
 */
function addForeignKey(table, foreignKey) {
  table.foreignKeys.push({
    name: String(foreignKey.name ?? ''),
    sourceTable: String(foreignKey.sourceTable ?? table.name),
    sourceColumns: (foreignKey.sourceColumns || []).map((item) => String(item)),
    targetTable: String(foreignKey.targetTable ?? ''),
    targetColumns: (foreignKey.targetColumns || []).map((item) => String(item)),
    onDelete: foreignKey.onDelete,
    onUpdate: foreignKey.onUpdate
  })
}

/**
 * 按行分组，便于聚合多列键与索引。
 */
function groupBy(rows, getKey) {
  const groups = new Map()
  rows.forEach((row) => {
    const key = getKey(row)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  })
  return groups
}

/**
 * 排序并去重，作为返回前的统一收尾。
 */
function finalize(result) {
  result.schemas.sort((left, right) => left.name.localeCompare(right.name))
  result.schemas.forEach((schema) => {
    schema.tables.sort((left, right) => left.name.localeCompare(right.name))
    schema.tables.forEach((table) => {
      table.columns.sort((left, right) => left.order - right.order || left.name.localeCompare(right.name))
      table.primaryKeys.sort((left, right) => left.name.localeCompare(right.name))
      table.uniqueConstraints.sort((left, right) => left.name.localeCompare(right.name))
      table.indexes.sort((left, right) => left.name.localeCompare(right.name))
      table.foreignKeys.sort((left, right) => left.name.localeCompare(right.name))
    })
  })
  result.warnings = [...new Set(result.warnings.filter(Boolean))]
  result.unsupportedFeatures = [...new Set(result.unsupportedFeatures.filter(Boolean))]
  return result
}

module.exports = {
  createResult,
  upsertSchema,
  upsertTable,
  addColumn,
  addKey,
  addIndex,
  addForeignKey,
  groupBy,
  finalize
}
