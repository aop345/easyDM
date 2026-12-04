const mappers = require('../mappers.cjs')
const { getSchemaName, normalizeAction } = require('../config.cjs')

const PG_ACTIONS = {
  a: 'NO ACTION',
  r: 'RESTRICT',
  c: 'CASCADE',
  n: 'SET NULL',
  d: 'SET DEFAULT'
}

/**
 * 将 format_type 输出归一到方言可识别的类型名。
 */
function normalizeType(raw) {
  let text = String(raw ?? '').trim()
  text = text.replace(/^character varying/i, 'varchar')
  text = text.replace(/^character(?=\s*\()/i, 'char')
  text = text.replace(/^timestamp\(\d+\) without time zone/i, 'timestamp')
  text = text.replace(/^timestamp without time zone/i, 'timestamp')
  text = text.replace(/^timestamp\(\d+\) with time zone/i, 'timestamptz')
  text = text.replace(/^timestamp with time zone/i, 'timestamptz')
  text = text.replace(/^time\(\d+\) without time zone/i, 'time')
  text = text.replace(/^time without time zone/i, 'time')
  return text
}

/**
 * 通过 pg_catalog 与 information_schema 批量读取 PostgreSQL 元数据。
 */
async function inspect(client, config) {
  const result = mappers.createResult()
  const schemaName = getSchemaName(config)
  const schema = mappers.upsertSchema(result, schemaName)

  const { rows: tables } = await client.query(
    `SELECT c.relname AS table_name, obj_description(c.oid, 'pg_class') AS comment
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1 AND c.relkind IN ('r', 'p')
      ORDER BY c.relname`,
    [schemaName]
  )
  tables.forEach((row) => mappers.upsertTable(schema, row.table_name, row.comment))

  const { rows: views } = await client.query(
    `SELECT c.relname AS table_name
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1 AND c.relkind = 'v'`,
    [schemaName]
  )
  if (views.length > 0) {
    result.unsupportedFeatures.push(`视图未纳入导入：${views.map((row) => row.table_name).join('、')}`)
  }

  const { rows: columns } = await client.query(
    `SELECT c.relname AS table_name,
            a.attname AS column_name,
            format_type(a.atttypid, a.atttypmod) AS native_type,
            NOT a.attnotnull AS nullable,
            pg_get_expr(d.adbin, d.adrelid) LIKE 'nextval%' AS auto_increment,
            pg_get_expr(d.adbin, d.adrelid) AS default_value,
            col_description(c.oid, a.attnum) AS comment,
            a.attnum AS ordinal
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
       LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
      WHERE n.nspname = $1 AND c.relkind IN ('r', 'p')
      ORDER BY c.relname, a.attnum`,
    [schemaName]
  )
  columns.forEach((row) => {
    const table = mappers.upsertTable(schema, row.table_name)
    mappers.addColumn(table, {
      name: row.column_name,
      nativeType: normalizeType(row.native_type),
      nullable: Boolean(row.nullable),
      autoIncrement: Boolean(row.auto_increment),
      defaultValue: row.default_value ?? null,
      comment: row.comment,
      order: row.ordinal
    })
  })

  const { rows: keys } = await client.query(
    `SELECT c.relname AS table_name,
            con.conname AS constraint_name,
            con.contype,
            a.attname AS column_name,
            u.ord
       FROM pg_constraint con
       JOIN pg_class c ON c.oid = con.conrelid
       JOIN unnest(con.conkey) WITH ORDINALITY AS u(attnum, ord) ON TRUE
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = u.attnum
      WHERE con.connamespace = (SELECT oid FROM pg_namespace WHERE nspname = $1)
        AND con.contype IN ('p', 'u')
      ORDER BY c.relname, con.conname, u.ord`,
    [schemaName]
  )
  mappers.groupBy(keys, (row) => `${row.table_name}|${row.constraint_name}|${row.contype}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.ord - right.ord)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.table_name)
    const names = ordered.map((row) => row.column_name)
    if (first.contype === 'p') {
      mappers.addKey(table.primaryKeys, first.constraint_name, names)
    } else {
      mappers.addKey(table.uniqueConstraints, first.constraint_name, names)
    }
  })

  const { rows: foreignKeys } = await client.query(
    `SELECT source.relname AS source_table,
            con.conname AS constraint_name,
            a.attname AS source_column,
            target.relname AS target_table,
            ta.attname AS target_column,
            con.confdeltype,
            con.confupdtype,
            u.ord
       FROM pg_constraint con
       JOIN pg_class source ON source.oid = con.conrelid
       JOIN pg_class target ON target.oid = con.confrelid
       JOIN unnest(con.conkey, con.confkey) WITH ORDINALITY AS u(src_attnum, tgt_attnum, ord) ON TRUE
       JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = u.src_attnum
       JOIN pg_attribute ta ON ta.attrelid = con.confrelid AND ta.attnum = u.tgt_attnum
      WHERE con.connamespace = (SELECT oid FROM pg_namespace WHERE nspname = $1)
        AND con.contype = 'f'
      ORDER BY source.relname, con.conname, u.ord`,
    [schemaName]
  )
  mappers.groupBy(foreignKeys, (row) => `${row.source_table}|${row.constraint_name}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.ord - right.ord)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.source_table)
    mappers.addForeignKey(table, {
      name: first.constraint_name,
      sourceTable: first.source_table,
      sourceColumns: ordered.map((row) => row.source_column),
      targetTable: first.target_table,
      targetColumns: ordered.map((row) => row.target_column),
      onDelete: normalizeAction(PG_ACTIONS[String(first.confdeltype).toLowerCase()], config.dialectId),
      onUpdate: normalizeAction(PG_ACTIONS[String(first.confupdtype).toLowerCase()], config.dialectId)
    })
  })

  const { rows: indexes } = await client.query(
    `SELECT t.relname AS table_name,
            i.relname AS index_name,
            ix.indisunique AS is_unique,
            a.attname AS column_name,
            u.ord,
            (ix.indoption[(u.ord - 1)::int] & 1) = 1 AS is_desc
       FROM pg_index ix
       JOIN pg_class t ON t.oid = ix.indrelid
       JOIN pg_class i ON i.oid = ix.indexrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       JOIN unnest(ix.indkey) WITH ORDINALITY AS u(attnum, ord) ON TRUE
       JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
      WHERE n.nspname = $1 AND NOT ix.indisprimary
      ORDER BY t.relname, i.relname, u.ord`,
    [schemaName]
  )
  mappers.groupBy(indexes, (row) => `${row.table_name}|${row.index_name}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.ord - right.ord)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.table_name)
    mappers.addIndex(table, {
      name: first.index_name,
      unique: Boolean(first.is_unique),
      columns: ordered.map((row) => ({
        name: row.column_name,
        direction: row.is_desc ? 'DESC' : 'ASC'
      }))
    })
  })

  return mappers.finalize(result)
}

module.exports = { inspect }
