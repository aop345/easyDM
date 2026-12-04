const mappers = require('../mappers.cjs')
const { normalizeAction } = require('../config.cjs')

/**
 * 安全引用 SQLite 标识符。
 */
function quote(name) {
  return `"${String(name).replace(/"/g, '""')}"`
}

/**
 * 通过 sqlite_master 与 PRAGMA 读取本地 SQLite 文件元数据。
 */
function inspect(client) {
  const result = mappers.createResult()
  const schema = mappers.upsertSchema(result, 'main')

  const tables = client.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
  ).all()
  tables.forEach((row) => mappers.upsertTable(schema, row.name))

  const views = client.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'view' ORDER BY name`
  ).all()
  if (views.length > 0) {
    result.unsupportedFeatures.push(`视图未纳入导入：${views.map((row) => row.name).join('、')}`)
  }

  tables.forEach((tableRow) => {
    const tableName = tableRow.name
    const table = mappers.upsertTable(schema, tableName)
    const definition = client.prepare(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`
    ).get(tableName)
    const autoIncrement = /AUTOINCREMENT/i.test(String(definition?.sql ?? ''))

    const columns = client.prepare(`PRAGMA table_info(${quote(tableName)})`).all()
    columns.forEach((row) => {
      mappers.addColumn(table, {
        name: row.name,
        nativeType: row.type || '',
        nullable: !row.notnull,
        autoIncrement: autoIncrement && row.pk > 0,
        defaultValue: row.dflt_value ?? null,
        comment: '',
        order: row.cid
      })
    })

    const primaryColumns = [...columns].filter((row) => row.pk > 0).sort((left, right) => left.pk - right.pk)
    if (primaryColumns.length > 0) {
      mappers.addKey(table.primaryKeys, `pk_${tableName}`, primaryColumns.map((row) => row.name))
    }

    const foreignKeys = client.prepare(`PRAGMA foreign_key_list(${quote(tableName)})`).all()
    mappers.groupBy(foreignKeys, (row) => row.id).forEach((rows) => {
      const ordered = [...rows].sort((left, right) => left.seq - right.seq)
      const first = ordered[0]
      mappers.addForeignKey(table, {
        name: `fk_${tableName}_${first.table}`,
        sourceTable: tableName,
        sourceColumns: ordered.map((row) => row.from),
        targetTable: first.table,
        targetColumns: ordered.map((row) => row.to || 'rowid'),
        onDelete: normalizeAction(first.on_delete, 'sqlite'),
        onUpdate: normalizeAction(first.on_update, 'sqlite')
      })
    })

    const indexList = client.prepare(`PRAGMA index_list(${quote(tableName)})`).all()
    indexList.forEach((indexRow) => {
      const columnsForIndex = client.prepare(`PRAGMA index_info(${quote(indexRow.name)})`).all()
        .slice()
        .sort((left, right) => left.seqno - right.seqno)
        .map((row) => ({ name: row.name, direction: 'ASC' }))
      if (columnsForIndex.length === 0) return
      if (indexRow.origin === 'pk') return
      if (indexRow.origin === 'u') {
        mappers.addKey(table.uniqueConstraints, indexRow.name, columnsForIndex.map((item) => item.name))
        return
      }
      mappers.addIndex(table, {
        name: indexRow.name,
        unique: Boolean(indexRow.unique),
        columns: columnsForIndex
      })
    })
  })

  return mappers.finalize(result)
}

module.exports = { inspect }
