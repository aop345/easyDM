import { CURRENT_SCHEMA_VERSION, DEFAULT_DIALECT_ID } from './constants'
import type {
  DatabaseConnectionConfig,
  DatabaseDialect,
  DatabaseTestResult,
  SchemaInspectionResult,
  SchemaMetadata
} from './dialects/contract'
import { getDatabaseDialect } from './dialects/registry'
import { createColumn, createDiagram, createEmptyModel, createForeignKey, createForeignKeyColumnMapping, createId, createIndex, createIndexColumn, createPrimaryKey, createSchema, createTable, createUniqueConstraint } from './factory'
import type { DatabaseDialectId, DatabaseType, PdmProjectDocument, ReferentialAction } from './types'

export type {
  ColumnMetadata,
  DatabaseConnectionConfig,
  DatabaseInspector,
  DatabaseTestResult,
  ForeignKeyMetadata,
  IndexMetadata,
  KeyMetadata,
  SchemaInspectionResult,
  SchemaMetadata,
  TableMetadata
} from './dialects/contract'

export interface ImportedProjectOptions {
  modelName: string
  databaseType: DatabaseType
  dialectId?: DatabaseDialectId
  schemas: SchemaMetadata[]
  warnings: string[]
  unsupportedFeatures: string[]
}

export interface ImportedProjectResult {
  document: PdmProjectDocument
  warnings: string[]
  unsupportedFeatures: string[]
  stats: { tables: number; columns: number; primaryKeys: number; foreignKeys: number; indexes: number }
}

/**
 * 首期只支持真实数据库连接，元数据读取须经宿主桥接。
 */
export function getInspector(dialectId: DatabaseDialectId = 'mysql8') {
  return getDatabaseDialect(dialectId).inspector
}

/**
 * 兼容旧调用：按数据库家族返回默认方言的元数据读取器。
 */
export function getInspectorForFamily(databaseType: DatabaseType) {
  return getInspector(DEFAULT_DIALECT_ID[databaseType])
}

function normalizeAction(value: ReferentialAction, dialect: DatabaseDialect): ReferentialAction {
  const actions = dialect.supportedReferentialActions()
  if (actions.includes(value)) {
    return value
  }
  return actions[0] ?? 'NO ACTION'
}

/**
 * 导入不覆盖当前项目；非法引用动作回退到方言默认值，连接配置不保存密码。
 */
export function buildImportedProject(options: ImportedProjectOptions): ImportedProjectResult {
  const dialectId = options.dialectId ?? DEFAULT_DIALECT_ID[options.databaseType]
  const dialect = getDatabaseDialect(dialectId)
  const model = createEmptyModel({ name: options.modelName, databaseType: dialect.family, dialectId })
  const warnings = [...options.warnings]
  const tables = [] as ReturnType<typeof createTable>[]
  const tableByName = new Map<string, ReturnType<typeof createTable>>()
  const columnByKey = new Map<string, ReturnType<typeof createColumn>>()

  options.schemas.forEach((schemaMeta) => {
    const schema = createSchema({ name: schemaMeta.name, description: '' })
    model.schemas.push(schema)
    schemaMeta.tables.forEach((tableMeta) => {
      const columns = tableMeta.columns.map((columnMeta, index) => {
        const conversion = dialect.convertNativeType(columnMeta.nativeType)
        if (conversion.warning) {
          warnings.push(`${schemaMeta.name}.${tableMeta.name}.${columnMeta.name}：${conversion.warning}`)
        }
        return createColumn({
          tableId: '',
          name: columnMeta.name,
          comment: columnMeta.comment,
          type: conversion.type,
          nullable: columnMeta.nullable,
          autoIncrement: columnMeta.autoIncrement,
          defaultValue: columnMeta.defaultValue,
          order: columnMeta.order ?? index
        })
      })
      const table = createTable({
        schemaId: schema.id,
        name: tableMeta.name,
        comment: tableMeta.comment,
        tableType: 'BASE TABLE',
        columnIds: columns.map((column) => column.id)
      })
      columns.forEach((column) => {
        column.tableId = table.id
        columnByKey.set(`${schemaMeta.name}.${tableMeta.name}.${column.name}`, column)
      })
      model.columns.push(...columns)
      model.tables.push(table)
      tables.push(table)
      tableByName.set(`${schemaMeta.name}.${tableMeta.name}`, table)

      tableMeta.primaryKeys.forEach((key) => {
        const ids = key.columnNames
          .map((name) => columnByKey.get(`${schemaMeta.name}.${tableMeta.name}.${name}`)?.id)
          .filter((id): id is string => Boolean(id))
        if (ids.length > 0) {
          model.primaryKeys.push(createPrimaryKey({ name: key.name, tableId: table.id, columnIds: ids }))
        } else {
          warnings.push(`${schemaMeta.name}.${tableMeta.name}.${key.name}：主键字段未找到，已跳过该主键。`)
        }
      })

      tableMeta.uniqueConstraints.forEach((key) => {
        const ids = key.columnNames
          .map((name) => columnByKey.get(`${schemaMeta.name}.${tableMeta.name}.${name}`)?.id)
          .filter((id): id is string => Boolean(id))
        if (ids.length > 0) {
          model.uniqueConstraints.push(createUniqueConstraint({ name: key.name, tableId: table.id, columnIds: ids }))
        } else {
          warnings.push(`${schemaMeta.name}.${tableMeta.name}.${key.name}：唯一约束字段未找到，已跳过。`)
        }
      })

      tableMeta.indexes.forEach((indexMeta) => {
        const columnsForIndex = indexMeta.columns
          .map((item) => {
            const column = columnByKey.get(`${schemaMeta.name}.${tableMeta.name}.${item.name}`)
            return column ? createIndexColumn(column.id, item.direction, item.prefixLength) : null
          })
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
        if (columnsForIndex.length > 0) {
          model.indexes.push(createIndex({ name: indexMeta.name, tableId: table.id, columns: columnsForIndex, unique: indexMeta.unique }))
        } else {
          warnings.push(`${schemaMeta.name}.${tableMeta.name}.${indexMeta.name}：索引字段未找到，已跳过。`)
        }
      })
    })
  })

  options.schemas.forEach((schemaMeta) => {
    schemaMeta.tables.forEach((tableMeta) => {
      tableMeta.foreignKeys.forEach((fkMeta) => {
        const sourceTable = tableByName.get(`${schemaMeta.name}.${fkMeta.sourceTable}`)
        const targetSchema = options.schemas.find((schema) => schema.tables.some((table) => table.name === fkMeta.targetTable))
        const targetTable = targetSchema ? tableByName.get(`${targetSchema.name}.${fkMeta.targetTable}`) : undefined
        if (!sourceTable || !targetTable) {
          warnings.push(`${schemaMeta.name}.${tableMeta.name}.${fkMeta.name}：外键两端表未全部选中，已跳过。`)
          return
        }
        const mappings = fkMeta.sourceColumns.map((sourceName, index) => {
          const targetName = fkMeta.targetColumns[index]
          const sourceColumn = columnByKey.get(`${schemaMeta.name}.${fkMeta.sourceTable}.${sourceName}`)
          const targetColumn = targetSchema ? columnByKey.get(`${targetSchema.name}.${fkMeta.targetTable}.${targetName}`) : undefined
          return sourceColumn && targetColumn ? createForeignKeyColumnMapping(sourceColumn.id, targetColumn.id) : null
        })
        if (mappings.some((mapping) => !mapping) || mappings.length === 0) {
          warnings.push(`${schemaMeta.name}.${tableMeta.name}.${fkMeta.name}：外键字段映射无法完整还原，已跳过。`)
          return
        }
        model.foreignKeys.push(createForeignKey({
          name: fkMeta.name?.trim() || `FK_${sourceTable.name}_${targetTable.name}`,
          sourceTableId: sourceTable.id,
          targetTableId: targetTable.id,
          columnMappings: mappings as NonNullable<typeof mappings[number]>[],
          onDelete: normalizeAction(fkMeta.onDelete, dialect),
          onUpdate: normalizeAction(fkMeta.onUpdate, dialect)
        }))
      })
    })
  })

  const diagram = createDiagram({
    name: `${options.modelName} - 导入图`,
    description: `由 ${dialect.label} 真实数据库元数据导入生成。`,
    dialectId,
    schemaId: model.schemas[0]?.id ?? '',
    tableIds: tables.map((table) => table.id)
  })

  return {
    document: { schemaVersion: CURRENT_SCHEMA_VERSION, format: 'easydm-project', model, diagrams: [diagram], connections: [] },
    warnings,
    unsupportedFeatures: options.unsupportedFeatures,
    stats: {
      tables: tables.length,
      columns: model.columns.length,
      primaryKeys: model.primaryKeys.length,
      foreignKeys: model.foreignKeys.length,
      indexes: model.indexes.length
    }
  }
}
