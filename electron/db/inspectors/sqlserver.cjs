const mappers = require('../mappers.cjs')
const { getSchemaName, normalizeAction } = require('../config.cjs')

const LENGTH_TYPES = new Set(['char', 'varchar', 'nchar', 'nvarchar', 'binary', 'varbinary'])

/**
 * 根据 sys.columns 的宽精度信息还原 SQL Server 类型字符串。
 */
function buildNativeType(row) {
  const base = String(row.base_type ?? '').toLowerCase()
  if (LENGTH_TYPES.has(base)) {
    const length = Number(row.max_length)
    if (length === -1) return `${base}(max)`
    return `${base}(${base.startsWith('n') ? Math.floor(length / 2) : length})`
  }
  if (base === 'decimal' || base === 'numeric') {
    return `${base}(${row.precision},${row.scale})`
  }
  if (base === 'datetime2' || base === 'datetimeoffset' || base === 'time') {
    return `${base}(${row.scale})`
  }
  return base
}

/**
 * 去掉 SQL Server 默认约束的多余括号。
 */
function cleanDefault(value) {
  if (value === null || value === undefined) return null
  let text = String(value)
  while (/^\(.*\)$/.test(text)) {
    text = text.slice(1, -1)
  }
  return text
}

/**
 * 批量执行带 @schema 参数的查询。
 */
async function query(pool, text, schemaName) {
  const result = await pool.request().input('schema', schemaName).query(text)
  return result.recordset || []
}

/**
 * 通过 sys catalog 读取 SQL Server 元数据。
 */
async function inspect(client, config) {
  const result = mappers.createResult()
  const schemaName = getSchemaName(config)
  const schema = mappers.upsertSchema(result, schemaName)

  const tables = await query(client,
    `SELECT t.name AS table_name, ep.value AS comment
       FROM sys.tables t
       JOIN sys.schemas s ON s.schema_id = t.schema_id
       LEFT JOIN sys.extended_properties ep
         ON ep.major_id = t.object_id AND ep.minor_id = 0 AND ep.name = 'MS_Description'
      WHERE s.name = @schema
      ORDER BY t.name`,
    schemaName
  )
  tables.forEach((row) => mappers.upsertTable(schema, row.table_name, row.comment))

  const views = await query(client,
    `SELECT v.name AS view_name
       FROM sys.views v
       JOIN sys.schemas s ON s.schema_id = v.schema_id
      WHERE s.name = @schema`,
    schemaName
  )
  if (views.length > 0) {
    result.unsupportedFeatures.push(`视图未纳入导入：${views.map((row) => row.view_name).join('、')}`)
  }

  const columns = await query(client,
    `SELECT t.name AS table_name, c.name AS column_name,
            TYPE_NAME(c.user_type_id) AS base_type,
            c.max_length, c.precision, c.scale,
            c.is_nullable, c.is_identity,
            dc.definition AS default_value,
            ep.value AS comment,
            c.column_id
       FROM sys.columns c
       JOIN sys.tables t ON t.object_id = c.object_id
       JOIN sys.schemas s ON s.schema_id = t.schema_id
       LEFT JOIN sys.default_constraints dc
         ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
       LEFT JOIN sys.extended_properties ep
         ON ep.major_id = c.object_id AND ep.minor_id = c.column_id AND ep.name = 'MS_Description'
      WHERE s.name = @schema
      ORDER BY t.name, c.column_id`,
    schemaName
  )
  columns.forEach((row) => {
    const table = mappers.upsertTable(schema, row.table_name)
    mappers.addColumn(table, {
      name: row.column_name,
      nativeType: buildNativeType(row),
      nullable: Boolean(row.is_nullable),
      autoIncrement: Boolean(row.is_identity),
      defaultValue: cleanDefault(row.default_value),
      comment: row.comment,
      order: row.column_id
    })
  })

  const keys = await query(client,
    `SELECT t.name AS table_name, kc.name AS constraint_name,
            kc.type_desc, c.name AS column_name, ic.key_ordinal
       FROM sys.key_constraints kc
       JOIN sys.tables t ON t.object_id = kc.parent_object_id
       JOIN sys.schemas s ON s.schema_id = t.schema_id
       JOIN sys.index_columns ic
         ON ic.object_id = kc.parent_object_id
        AND ic.index_id = kc.unique_index_id
        AND ic.is_included_column = 0
       JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
      WHERE s.name = @schema
      ORDER BY t.name, kc.name, ic.key_ordinal`,
    schemaName
  )
  mappers.groupBy(keys, (row) => `${row.table_name}|${row.constraint_name}|${row.type_desc}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.key_ordinal - right.key_ordinal)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.table_name)
    const names = ordered.map((row) => row.column_name)
    if (first.type_desc === 'PRIMARY_KEY_CONSTRAINT') {
      mappers.addKey(table.primaryKeys, first.constraint_name, names)
    } else {
      mappers.addKey(table.uniqueConstraints, first.constraint_name, names)
    }
  })

  const foreignKeys = await query(client,
    `SELECT s.name AS schema_name,
            OBJECT_NAME(fk.parent_object_id) AS source_table,
            fk.name AS constraint_name,
            c.name AS source_column,
            OBJECT_NAME(fk.referenced_object_id) AS target_table,
            rc.name AS target_column,
            fk.delete_referential_action_desc,
            fk.update_referential_action_desc,
            fkc.constraint_column_id
       FROM sys.foreign_keys fk
       JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
       JOIN sys.tables t ON t.object_id = fk.parent_object_id
       JOIN sys.schemas s ON s.schema_id = t.schema_id
       JOIN sys.columns c ON c.object_id = fkc.parent_object_id AND c.column_id = fkc.parent_column_id
       JOIN sys.columns rc ON rc.object_id = fkc.referenced_object_id AND rc.column_id = fkc.referenced_column_id
      WHERE s.name = @schema
      ORDER BY source_table, fk.name, fkc.constraint_column_id`,
    schemaName
  )
  mappers.groupBy(foreignKeys, (row) => `${row.source_table}|${row.constraint_name}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.constraint_column_id - right.constraint_column_id)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.source_table)
    mappers.addForeignKey(table, {
      name: first.constraint_name,
      sourceTable: first.source_table,
      sourceColumns: ordered.map((row) => row.source_column),
      targetTable: first.target_table,
      targetColumns: ordered.map((row) => row.target_column),
      onDelete: normalizeAction(first.delete_referential_action_desc, config.dialectId),
      onUpdate: normalizeAction(first.update_referential_action_desc, config.dialectId)
    })
  })

  const indexes = await query(client,
    `SELECT t.name AS table_name, i.name AS index_name,
            i.is_unique, c.name AS column_name,
            ic.key_ordinal, ic.is_descending_key
       FROM sys.indexes i
       JOIN sys.tables t ON t.object_id = i.object_id
       JOIN sys.schemas s ON s.schema_id = t.schema_id
       JOIN sys.index_columns ic
         ON ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.is_included_column = 0
       JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
      WHERE s.name = @schema
        AND i.is_primary_key = 0 AND i.is_unique_constraint = 0 AND i.type_desc <> 'HEAP'
      ORDER BY t.name, i.name, ic.key_ordinal`,
    schemaName
  )
  mappers.groupBy(indexes, (row) => `${row.table_name}|${row.index_name}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.key_ordinal - right.key_ordinal)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.table_name)
    mappers.addIndex(table, {
      name: first.index_name,
      unique: Boolean(first.is_unique),
      columns: ordered.map((row) => ({
        name: row.column_name,
        direction: row.is_descending_key ? 'DESC' : 'ASC'
      }))
    })
  })

  return mappers.finalize(result)
}

module.exports = { inspect }
