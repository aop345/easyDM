const mappers = require('../mappers.cjs')
const { getSchemaName, normalizeAction } = require('../config.cjs')

const OUT_FORMAT_OBJECT = 4002

/**
 * 批量执行绑定 owner 的查询，返回对象数组。
 */
async function run(client, text, owner) {
  const result = await client.execute(text, [owner], { outFormat: OUT_FORMAT_OBJECT })
  return result.rows || []
}

/**
 * 通过 ALL_* 视图读取 Oracle 元数据。
 */
async function inspect(client, config) {
  const result = mappers.createResult()
  const owner = getSchemaName(config)
  const schema = mappers.upsertSchema(result, owner)

  const tables = await run(client,
    `SELECT TABLE_NAME, COMMENTS
       FROM ALL_TAB_COMMENTS
      WHERE OWNER = :owner AND TABLE_TYPE = 'TABLE'
      ORDER BY TABLE_NAME`,
    owner
  )
  tables.forEach((row) => mappers.upsertTable(schema, row.TABLE_NAME, row.COMMENTS))

  const views = await run(client,
    `SELECT TABLE_NAME FROM ALL_VIEWS WHERE OWNER = :owner`,
    owner
  )
  if (views.length > 0) {
    result.unsupportedFeatures.push(`视图未纳入导入：${views.map((row) => row.TABLE_NAME).join('、')}`)
  }

  const columns = await run(client,
    `SELECT c.TABLE_NAME, c.COLUMN_NAME,
            c.DATA_TYPE || CASE
              WHEN c.DATA_TYPE IN ('VARCHAR2', 'CHAR', 'NVARCHAR2', 'NCHAR', 'RAW')
                THEN '(' || c.DATA_LENGTH || ')'
              WHEN c.DATA_TYPE = 'NUMBER' AND c.DATA_PRECISION IS NOT NULL
                THEN '(' || c.DATA_PRECISION || ',' || NVL(c.DATA_SCALE, 0) || ')'
              ELSE ''
            END AS NATIVE_TYPE,
            CASE WHEN c.NULLABLE = 'Y' THEN 1 ELSE 0 END AS NULLABLE,
            c.IDENTITY_COLUMN, c.DATA_DEFAULT, cc.COMMENTS, c.COLUMN_ID
       FROM ALL_TAB_COLUMNS c
       LEFT JOIN ALL_COL_COMMENTS cc
         ON cc.OWNER = c.OWNER AND cc.TABLE_NAME = c.TABLE_NAME AND cc.COLUMN_NAME = c.COLUMN_NAME
      WHERE c.OWNER = :owner
      ORDER BY c.TABLE_NAME, c.COLUMN_ID`,
    owner
  )
  columns.forEach((row) => {
    const table = mappers.upsertTable(schema, row.TABLE_NAME)
    mappers.addColumn(table, {
      name: row.COLUMN_NAME,
      nativeType: row.NATIVE_TYPE,
      nullable: Boolean(row.NULLABLE),
      autoIncrement: String(row.IDENTITY_COLUMN ?? '') === 'YES',
      defaultValue: row.DATA_DEFAULT ?? null,
      comment: row.COMMENTS,
      order: row.COLUMN_ID
    })
  })

  const keys = await run(client,
    `SELECT cc.TABLE_NAME, cc.CONSTRAINT_NAME, cc.CONSTRAINT_TYPE,
            acc.COLUMN_NAME, acc.POSITION
       FROM ALL_CONSTRAINTS cc
       JOIN ALL_CONS_COLUMNS acc
         ON acc.OWNER = cc.OWNER AND acc.CONSTRAINT_NAME = cc.CONSTRAINT_NAME
      WHERE cc.OWNER = :owner AND cc.CONSTRAINT_TYPE IN ('P', 'U')
      ORDER BY cc.TABLE_NAME, cc.CONSTRAINT_NAME, acc.POSITION`,
    owner
  )
  mappers.groupBy(keys, (row) => `${row.TABLE_NAME}|${row.CONSTRAINT_NAME}|${row.CONSTRAINT_TYPE}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.POSITION - right.POSITION)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.TABLE_NAME)
    const names = ordered.map((row) => row.COLUMN_NAME)
    if (first.CONSTRAINT_TYPE === 'P') {
      mappers.addKey(table.primaryKeys, first.CONSTRAINT_NAME, names)
    } else {
      mappers.addKey(table.uniqueConstraints, first.CONSTRAINT_NAME, names)
    }
  })

  const foreignKeys = await run(client,
    `SELECT fk.TABLE_NAME AS SOURCE_TABLE, fk.CONSTRAINT_NAME,
            acc.COLUMN_NAME AS SOURCE_COLUMN,
            ref.TABLE_NAME AS TARGET_TABLE,
            refcol.COLUMN_NAME AS TARGET_COLUMN,
            fk.DELETE_RULE, fk.UPDATE_RULE, acc.POSITION
       FROM ALL_CONSTRAINTS fk
       JOIN ALL_CONS_COLUMNS acc
         ON acc.OWNER = fk.OWNER AND acc.CONSTRAINT_NAME = fk.CONSTRAINT_NAME
       JOIN ALL_CONSTRAINTS ref
         ON ref.OWNER = fk.R_OWNER AND ref.CONSTRAINT_NAME = fk.R_CONSTRAINT_NAME
       JOIN ALL_CONS_COLUMNS refcol
         ON refcol.OWNER = ref.OWNER
        AND refcol.CONSTRAINT_NAME = ref.CONSTRAINT_NAME
        AND refcol.POSITION = acc.POSITION
      WHERE fk.OWNER = :owner AND fk.CONSTRAINT_TYPE = 'R'
      ORDER BY fk.TABLE_NAME, fk.CONSTRAINT_NAME, acc.POSITION`,
    owner
  )
  mappers.groupBy(foreignKeys, (row) => `${row.SOURCE_TABLE}|${row.CONSTRAINT_NAME}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.POSITION - right.POSITION)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.SOURCE_TABLE)
    mappers.addForeignKey(table, {
      name: first.CONSTRAINT_NAME,
      sourceTable: first.SOURCE_TABLE,
      sourceColumns: ordered.map((row) => row.SOURCE_COLUMN),
      targetTable: first.TARGET_TABLE,
      targetColumns: ordered.map((row) => row.TARGET_COLUMN),
      onDelete: normalizeAction(first.DELETE_RULE, config.dialectId),
      onUpdate: normalizeAction(first.UPDATE_RULE, config.dialectId)
    })
  })

  const indexes = await run(client,
    `SELECT i.TABLE_NAME, i.INDEX_NAME, i.UNIQUENESS,
            c.COLUMN_NAME, c.COLUMN_POSITION, c.DESCEND
       FROM ALL_INDEXES i
       JOIN ALL_IND_COLUMNS c
         ON c.INDEX_OWNER = i.OWNER AND c.INDEX_NAME = i.INDEX_NAME
      WHERE i.OWNER = :owner
        AND i.INDEX_TYPE = 'NORMAL'
        AND NVL(i.GENERATED, 'N') = 'N'
      ORDER BY i.TABLE_NAME, i.INDEX_NAME, c.COLUMN_POSITION`,
    owner
  )
  mappers.groupBy(indexes, (row) => `${row.TABLE_NAME}|${row.INDEX_NAME}`).forEach((rows) => {
    const ordered = [...rows].sort((left, right) => left.COLUMN_POSITION - right.COLUMN_POSITION)
    const first = ordered[0]
    const table = mappers.upsertTable(schema, first.TABLE_NAME)
    mappers.addIndex(table, {
      name: first.INDEX_NAME,
      unique: String(first.UNIQUENESS ?? '').toUpperCase() === 'UNIQUE',
      columns: ordered.map((row) => ({
        name: row.COLUMN_NAME,
        direction: String(row.DESCEND ?? '').toUpperCase() === 'DESC' ? 'DESC' : 'ASC'
      }))
    })
  })

  return mappers.finalize(result)
}

module.exports = { inspect }
