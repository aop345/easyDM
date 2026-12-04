const mappers = require('../mappers.cjs')
const { normalizeAction } = require('../config.cjs')

/**
 * 通过 information_schema 批量读取 MySQL 8.x / 5.7 元数据。
 */
async function inspect(client, config) {
  const result = mappers.createResult()
  const schema = mappers.upsertSchema(result, config.database)

  const [tables] = await client.query(
    `SELECT TABLE_NAME, TABLE_COMMENT
       FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
      ORDER BY TABLE_NAME`,
    [config.database]
  )
  tables.forEach((row) => mappers.upsertTable(schema, row.TABLE_NAME, row.TABLE_COMMENT))

  const [views] = await client.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'VIEW'`,
    [config.database]
  )
  if (views.length > 0) {
    result.unsupportedFeatures.push(`视图未纳入导入：${views.map((row) => row.TABLE_NAME).join('、')}`)
  }

  const [columns] = await client.query(
    `SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE,
            IS_NULLABLE = 'YES' AS NULLABLE,
            EXTRA LIKE '%auto_increment%' AS AUTO_INCREMENT,
            COLUMN_DEFAULT, COLUMN_COMMENT, ORDINAL_POSITION
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
      ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    [config.database]
  )
  columns.forEach((row) => {
    const table = mappers.upsertTable(schema, row.TABLE_NAME)
    mappers.addColumn(table, {
      name: row.COLUMN_NAME,
      nativeType: row.COLUMN_TYPE,
      nullable: Boolean(row.NULLABLE),
      autoIncrement: Boolean(row.AUTO_INCREMENT),
      defaultValue: row.COLUMN_DEFAULT ?? null,
      comment: row.COLUMN_COMMENT,
      order: row.ORDINAL_POSITION
    })
  })

  const [keys] = await client.query(
    `SELECT tc.TABLE_NAME, tc.CONSTRAINT_NAME, tc.CONSTRAINT_TYPE,
            kcu.COLUMN_NAME, kcu.ORDINAL_POSITION
       FROM information_schema.TABLE_CONSTRAINTS tc
       JOIN information_schema.KEY_COLUMN_USAGE kcu
         ON kcu.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA
        AND kcu.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
        AND kcu.TABLE_NAME = tc.TABLE_NAME
      WHERE tc.TABLE_SCHEMA = ?
        AND tc.CONSTRAINT_TYPE IN ('PRIMARY KEY', 'UNIQUE')
      ORDER BY tc.TABLE_NAME, tc.CONSTRAINT_NAME, kcu.ORDINAL_POSITION`,
    [config.database]
  )
  mappers.groupBy(keys, (row) => `${row.TABLE_NAME}|${row.CONSTRAINT_NAME}|${row.CONSTRAINT_TYPE}`).forEach((rows) => {
    const first = rows[0]
    const table = mappers.upsertTable(schema, first.TABLE_NAME)
    const names = [...rows].sort((left, right) => left.ORDINAL_POSITION - right.ORDINAL_POSITION).map((row) => row.COLUMN_NAME)
    if (first.CONSTRAINT_TYPE === 'PRIMARY KEY') {
      mappers.addKey(table.primaryKeys, first.CONSTRAINT_NAME, names)
    } else {
      mappers.addKey(table.uniqueConstraints, first.CONSTRAINT_NAME, names)
    }
  })

  const [foreignKeys] = await client.query(
    `SELECT kcu.TABLE_NAME AS SOURCE_TABLE, kcu.CONSTRAINT_NAME,
            kcu.COLUMN_NAME, kcu.REFERENCED_TABLE_NAME AS TARGET_TABLE,
            kcu.REFERENCED_COLUMN_NAME AS TARGET_COLUMN,
            rc.DELETE_RULE, rc.UPDATE_RULE, kcu.ORDINAL_POSITION
       FROM information_schema.KEY_COLUMN_USAGE kcu
       JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
         ON rc.CONSTRAINT_SCHEMA = kcu.TABLE_SCHEMA
        AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
        AND rc.TABLE_NAME = kcu.TABLE_NAME
      WHERE kcu.TABLE_SCHEMA = ? AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
      ORDER BY kcu.TABLE_NAME, kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION`,
    [config.database]
  )
  mappers.groupBy(foreignKeys, (row) => `${row.SOURCE_TABLE}|${row.CONSTRAINT_NAME}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.ORDINAL_POSITION - right.ORDINAL_POSITION)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.SOURCE_TABLE)
    mappers.addForeignKey(table, {
      name: first.CONSTRAINT_NAME,
      sourceTable: first.SOURCE_TABLE,
      sourceColumns: ordered.map((row) => row.COLUMN_NAME),
      targetTable: first.TARGET_TABLE,
      targetColumns: ordered.map((row) => row.TARGET_COLUMN),
      onDelete: normalizeAction(first.DELETE_RULE, config.dialectId),
      onUpdate: normalizeAction(first.UPDATE_RULE, config.dialectId)
    })
  })

  const [indexes] = await client.query(
    `SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE = 0 AS IS_UNIQUE,
            COLUMN_NAME, SEQ_IN_INDEX, SUB_PART, COLLATION
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = ? AND INDEX_NAME <> 'PRIMARY'
      ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`,
    [config.database]
  )
  mappers.groupBy(indexes, (row) => `${row.TABLE_NAME}|${row.INDEX_NAME}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.SEQ_IN_INDEX - right.SEQ_IN_INDEX)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.TABLE_NAME)
    mappers.addIndex(table, {
      name: first.INDEX_NAME,
      unique: Boolean(first.IS_UNIQUE),
      columns: ordered.map((row) => ({
        name: row.COLUMN_NAME,
        direction: row.COLLATION === 'D' ? 'DESC' : 'ASC',
        ...(row.SUB_PART === null || row.SUB_PART === undefined ? {} : { prefixLength: row.SUB_PART })
      }))
    })
  })

  return mappers.finalize(result)
}

module.exports = { inspect }
