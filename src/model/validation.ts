import { SUPPORTED_DATABASE_TYPES } from './constants'
import { getColumnById, getTableById } from './queries'
import type {
  Model,
  Oid,
  ValidationIssue,
  ValidationLevel,
  ValidationObjectType,
  ValidationReport
} from './types'

/**
 * 校验问题携带对象 ID，供界面直接定位。
 */
function createIssue(
  level: ValidationLevel,
  code: string,
  message: string,
  objectId: Oid,
  objectType: ValidationObjectType,
  objectName?: string,
  path?: string
): ValidationIssue {
  return { level, code, message, objectId, objectType, objectName, path }
}

function isBlank(value: string): boolean {
  return value.trim().length === 0
}

/**
 * 名称规范化仅用于重复检测，不写回模型值。
 */
function normalizedName(value: string): string {
  return value.trim().toLocaleLowerCase()
}

function hasSameColumnSet(left: Oid[], right: Oid[]): boolean {
  if (left.length !== right.length) {
    return false
  }
  const rightSet = new Set(right)
  return left.every((columnId) => rightSet.has(columnId))
}

export function createValidationReport(issues: ValidationIssue[]): ValidationReport {
  const errorCount = issues.filter((issue) => issue.level === 'error').length
  const warningCount = issues.filter((issue) => issue.level === 'warning').length
  const infoCount = issues.filter((issue) => issue.level === 'info').length
  return {
    issues,
    errorCount,
    warningCount,
    infoCount,
    valid: errorCount === 0
  }
}

export function validateModel(model: Model): ValidationReport {
  const issues: ValidationIssue[] = []
  const push = (
    level: ValidationLevel,
    code: string,
    message: string,
    objectId: Oid,
    objectType: ValidationObjectType,
    objectName?: string,
    path?: string
  ): void => {
    issues.push(createIssue(level, code, message, objectId, objectType, objectName, path))
  }

  if (isBlank(model.name)) {
    push('error', 'MODEL_NAME_EMPTY', '模型名称不能为空。', model.id, 'model', model.name, 'model.name')
  }

  if (!SUPPORTED_DATABASE_TYPES.includes(model.databaseType)) {
    push('error', 'MODEL_DATABASE_TYPE_UNSUPPORTED', `不支持的目标数据库类型：${model.databaseType}。`, model.id, 'model', model.name, 'model.databaseType')
  }

  const seenObjectIds = new Map<Oid, ValidationObjectType>()
  const registerId = (id: Oid, objectType: ValidationObjectType, objectName: string): void => {
    const existingType = seenObjectIds.get(id)
    if (existingType) {
      push('error', 'DUPLICATE_OBJECT_ID', `对象 ID 重复，已被 ${existingType} 使用。`, id, objectType, objectName, 'id')
      return
    }
    seenObjectIds.set(id, objectType)
  }

  registerId(model.id, 'model', model.name)
  model.schemas.forEach((schema) => registerId(schema.id, 'schema', schema.name))
  model.tables.forEach((table) => registerId(table.id, 'table', table.name))
  model.columns.forEach((column) => registerId(column.id, 'column', column.name))
  model.primaryKeys.forEach((primaryKey) => registerId(primaryKey.id, 'primaryKey', primaryKey.name))
  model.foreignKeys.forEach((foreignKey) => registerId(foreignKey.id, 'foreignKey', foreignKey.name))
  model.indexes.forEach((index) => registerId(index.id, 'index', index.name))
  model.uniqueConstraints.forEach((constraint) => registerId(constraint.id, 'uniqueConstraint', constraint.name))

  const schemasById = new Map(model.schemas.map((schema) => [schema.id, schema]))
  const tablesById = new Map(model.tables.map((table) => [table.id, table]))
  const columnsById = new Map(model.columns.map((column) => [column.id, column]))

  const schemaNames = new Set<string>()
  model.schemas.forEach((schema) => {
    if (isBlank(schema.name)) {
      push('error', 'SCHEMA_NAME_EMPTY', 'Schema 名称不能为空。', schema.id, 'schema', schema.name, 'name')
    }
    const key = normalizedName(schema.name)
    if (schemaNames.has(key)) {
      push('error', 'SCHEMA_NAME_DUPLICATE', `Schema 名称重复：${schema.name}。`, schema.id, 'schema', schema.name, 'name')
    }
    schemaNames.add(key)
  })

  const tableNames = new Set<string>()
  model.tables.forEach((table) => {
    if (isBlank(table.name)) {
      push('error', 'TABLE_NAME_EMPTY', '表名不能为空。', table.id, 'table', table.name, 'name')
    }
    if (!schemasById.has(table.schemaId)) {
      push('error', 'TABLE_SCHEMA_MISSING', `表引用的 Schema 不存在：${table.schemaId}。`, table.id, 'table', table.name, 'schemaId')
    }
    const key = `${table.schemaId}::${normalizedName(table.name)}`
    if (tableNames.has(key)) {
      push('error', 'TABLE_NAME_DUPLICATE', `同一 Schema 内表名重复：${table.name}。`, table.id, 'table', table.name, 'name')
    }
    tableNames.add(key)
    const seenColumnIds = new Set<Oid>()
    const columnNames = new Set<string>()
    table.columnIds.forEach((columnId) => {
      if (seenColumnIds.has(columnId)) {
        push('error', 'TABLE_COLUMN_REF_DUPLICATE', `表中重复引用同一字段 ID：${columnId}。`, table.id, 'table', table.name, 'columnIds')
      }
      seenColumnIds.add(columnId)
      const column = getColumnById(model, columnId)
      if (!column) {
        push('error', 'TABLE_COLUMN_REF_MISSING', `表引用了不存在的字段 ID：${columnId}。`, table.id, 'table', table.name, 'columnIds')
        return
      }
      if (column.tableId !== table.id) {
        push('error', 'TABLE_COLUMN_OWNER_MISMATCH', `字段 ${column.name} 不属于表 ${table.name}。`, column.id, 'column', column.name, 'tableId')
      }
      if (isBlank(column.name)) {
        push('error', 'COLUMN_NAME_EMPTY', '字段名不能为空。', column.id, 'column', column.name, 'name')
      }
      const columnKey = normalizedName(column.name)
      if (columnNames.has(columnKey)) {
        push('error', 'COLUMN_NAME_DUPLICATE', `表中字段名重复：${column.name}。`, column.id, 'column', column.name, 'name')
      }
      columnNames.add(columnKey)
      if (!column.type.nativeType) {
        push('error', 'COLUMN_NATIVE_TYPE_EMPTY', `字段 ${column.name} 缺少原生类型。`, column.id, 'column', column.name, 'type.nativeType')
      }
      if (column.type.length !== undefined && column.type.length <= 0) {
        push('error', 'COLUMN_LENGTH_INVALID', `字段 ${column.name} 的长度必须大于 0。`, column.id, 'column', column.name, 'type.length')
      }
      if (column.type.precision !== undefined && column.type.precision <= 0) {
        push('error', 'COLUMN_PRECISION_INVALID', `字段 ${column.name} 的精度必须大于 0。`, column.id, 'column', column.name, 'type.precision')
      }
      if (column.type.scale !== undefined && column.type.scale < 0) {
        push('error', 'COLUMN_SCALE_INVALID', `字段 ${column.name} 的小数位不能为负数。`, column.id, 'column', column.name, 'type.scale')
      }
    })
  })

  model.columns.forEach((column) => {
    const table = tablesById.get(column.tableId)
    if (!table) {
      push('error', 'COLUMN_ORPHAN', `字段 ${column.name} 引用了不存在的表 ID：${column.tableId}。`, column.id, 'column', column.name, 'tableId')
      return
    }
    if (!table.columnIds.includes(column.id)) {
      push('error', 'COLUMN_NOT_IN_TABLE', `字段 ${column.name} 未出现在表 ${table.name} 的字段顺序中。`, column.id, 'column', column.name, 'columnIds')
    }
  })

  const primaryKeyTables = new Set<Oid>()
  model.primaryKeys.forEach((primaryKey) => {
    if (isBlank(primaryKey.name)) {
      push('error', 'PRIMARY_KEY_NAME_EMPTY', '主键约束名称不能为空。', primaryKey.id, 'primaryKey', primaryKey.name, 'name')
    }
    if (!tablesById.has(primaryKey.tableId)) {
      push('error', 'PRIMARY_KEY_TABLE_MISSING', `主键引用的表不存在：${primaryKey.tableId}。`, primaryKey.id, 'primaryKey', primaryKey.name, 'tableId')
    }
    if (primaryKeyTables.has(primaryKey.tableId)) {
      push('error', 'PRIMARY_KEY_MULTIPLE', `表 ${primaryKey.tableId} 存在多个主键定义。`, primaryKey.id, 'primaryKey', primaryKey.name, 'tableId')
    }
    primaryKeyTables.add(primaryKey.tableId)
    if (primaryKey.columnIds.length === 0) {
      push('error', 'PRIMARY_KEY_EMPTY', '主键必须至少包含一个字段。', primaryKey.id, 'primaryKey', primaryKey.name, 'columnIds')
    }
    const seen = new Set<Oid>()
    primaryKey.columnIds.forEach((columnId) => {
      if (seen.has(columnId)) {
        push('error', 'PRIMARY_KEY_COLUMN_DUPLICATE', `主键中重复引用字段 ID：${columnId}。`, primaryKey.id, 'primaryKey', primaryKey.name, 'columnIds')
      }
      seen.add(columnId)
      const column = getColumnById(model, columnId)
      if (!column) {
        push('error', 'PRIMARY_KEY_COLUMN_MISSING', `主键引用了不存在的字段 ID：${columnId}。`, primaryKey.id, 'primaryKey', primaryKey.name, 'columnIds')
        return
      }
      if (column.tableId !== primaryKey.tableId) {
        push('error', 'PRIMARY_KEY_COLUMN_OWNER_MISMATCH', `主键字段 ${column.name} 不属于主键所在表。`, primaryKey.id, 'primaryKey', primaryKey.name, 'columnIds')
      }
    })
  })

  model.uniqueConstraints.forEach((constraint) => {
    if (isBlank(constraint.name)) {
      push('error', 'UNIQUE_CONSTRAINT_NAME_EMPTY', '唯一约束名称不能为空。', constraint.id, 'uniqueConstraint', constraint.name, 'name')
    }
    if (!tablesById.has(constraint.tableId)) {
      push('error', 'UNIQUE_CONSTRAINT_TABLE_MISSING', `唯一约束引用的表不存在：${constraint.tableId}。`, constraint.id, 'uniqueConstraint', constraint.name, 'tableId')
    }
    if (constraint.columnIds.length === 0) {
      push('error', 'UNIQUE_CONSTRAINT_EMPTY', '唯一约束必须至少包含一个字段。', constraint.id, 'uniqueConstraint', constraint.name, 'columnIds')
    }
    const seen = new Set<Oid>()
    constraint.columnIds.forEach((columnId) => {
      if (seen.has(columnId)) {
        push('error', 'UNIQUE_CONSTRAINT_COLUMN_DUPLICATE', `唯一约束中重复引用字段 ID：${columnId}。`, constraint.id, 'uniqueConstraint', constraint.name, 'columnIds')
      }
      seen.add(columnId)
      const column = columnsById.get(columnId)
      if (!column) {
        push('error', 'UNIQUE_CONSTRAINT_COLUMN_MISSING', `唯一约束引用了不存在的字段 ID：${columnId}。`, constraint.id, 'uniqueConstraint', constraint.name, 'columnIds')
        return
      }
      if (column.tableId !== constraint.tableId) {
        push('error', 'UNIQUE_CONSTRAINT_COLUMN_OWNER_MISMATCH', `唯一约束字段 ${column.name} 不属于约束所在表。`, constraint.id, 'uniqueConstraint', constraint.name, 'columnIds')
      }
    })
  })

  model.indexes.forEach((index) => {
    if (isBlank(index.name)) {
      push('error', 'INDEX_NAME_EMPTY', '索引名称不能为空。', index.id, 'index', index.name, 'name')
    }
    if (!tablesById.has(index.tableId)) {
      push('error', 'INDEX_TABLE_MISSING', `索引引用的表不存在：${index.tableId}。`, index.id, 'index', index.name, 'tableId')
    }
    if (index.columns.length === 0) {
      push('error', 'INDEX_EMPTY', '索引必须至少包含一个字段。', index.id, 'index', index.name, 'columns')
    }
    const seen = new Set<Oid>()
    index.columns.forEach((indexColumn) => {
      if (seen.has(indexColumn.columnId)) {
        push('error', 'INDEX_COLUMN_DUPLICATE', `索引中重复引用字段 ID：${indexColumn.columnId}。`, index.id, 'index', index.name, 'columns')
      }
      seen.add(indexColumn.columnId)
      const column = getColumnById(model, indexColumn.columnId)
      if (!column) {
        push('error', 'INDEX_COLUMN_MISSING', `索引引用了不存在的字段 ID：${indexColumn.columnId}。`, index.id, 'index', index.name, 'columns')
        return
      }
      if (column.tableId !== index.tableId) {
        push('error', 'INDEX_COLUMN_OWNER_MISMATCH', `索引字段 ${column.name} 不属于索引所在表。`, index.id, 'index', index.name, 'columns')
      }
    })
  })

  const foreignKeyNames = new Set<string>()
  model.foreignKeys.forEach((foreignKey) => {
    if (isBlank(foreignKey.name)) {
      push('error', 'FOREIGN_KEY_NAME_EMPTY', '外键约束名称不能为空。', foreignKey.id, 'foreignKey', foreignKey.name, 'name')
    }
    const sourceTable = getTableById(model, foreignKey.sourceTableId)
    const targetTable = getTableById(model, foreignKey.targetTableId)
    const nameKey = `${sourceTable?.schemaId ?? ''}::${normalizedName(foreignKey.name)}`
    if (foreignKeyNames.has(nameKey)) {
      push('error', 'FOREIGN_KEY_NAME_DUPLICATE', `同一 Schema 内外键约束名称重复：${foreignKey.name}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'name')
    }
    foreignKeyNames.add(nameKey)
    if (!sourceTable) {
      push('error', 'FOREIGN_KEY_SOURCE_TABLE_MISSING', `外键引用的源表不存在：${foreignKey.sourceTableId}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'sourceTableId')
    }
    if (!targetTable) {
      push('error', 'FOREIGN_KEY_TARGET_TABLE_MISSING', `外键引用的目标表不存在：${foreignKey.targetTableId}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'targetTableId')
    }
    if (foreignKey.columnMappings.length === 0) {
      push('error', 'FOREIGN_KEY_EMPTY', '外键必须至少包含一个字段映射。', foreignKey.id, 'foreignKey', foreignKey.name, 'columnMappings')
    }
    const sourceColumnIds: Oid[] = []
    const targetColumnIds: Oid[] = []
    const seenSourceColumns = new Set<Oid>()
    foreignKey.columnMappings.forEach((mapping) => {
      if (seenSourceColumns.has(mapping.sourceColumnId)) {
        push('error', 'FOREIGN_KEY_SOURCE_COLUMN_DUPLICATE', `外键中重复映射源字段 ID：${mapping.sourceColumnId}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'columnMappings')
      }
      seenSourceColumns.add(mapping.sourceColumnId)
      sourceColumnIds.push(mapping.sourceColumnId)
      targetColumnIds.push(mapping.targetColumnId)
      const sourceColumn = getColumnById(model, mapping.sourceColumnId)
      const targetColumn = getColumnById(model, mapping.targetColumnId)
      if (!sourceColumn) {
        push('error', 'FOREIGN_KEY_SOURCE_COLUMN_MISSING', `外键引用了不存在的源字段 ID：${mapping.sourceColumnId}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'columnMappings')
      } else if (sourceTable && sourceColumn.tableId !== sourceTable.id) {
        push('error', 'FOREIGN_KEY_SOURCE_COLUMN_OWNER_MISMATCH', `外键源字段 ${sourceColumn.name} 不属于源表 ${sourceTable.name}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'columnMappings')
      }
      if (!targetColumn) {
        push('error', 'FOREIGN_KEY_TARGET_COLUMN_MISSING', `外键引用了不存在的目标字段 ID：${mapping.targetColumnId}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'columnMappings')
      } else if (targetTable && targetColumn.tableId !== targetTable.id) {
        push('error', 'FOREIGN_KEY_TARGET_COLUMN_OWNER_MISMATCH', `外键目标字段 ${targetColumn.name} 不属于目标表 ${targetTable.name}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'columnMappings')
      }
      if (sourceColumn && targetColumn) {
        if (sourceColumn.type.logicalType !== targetColumn.type.logicalType) {
          push('error', 'FOREIGN_KEY_TYPE_MISMATCH', `外键字段类型不兼容：${sourceColumn.name} 与 ${targetColumn.name} 的逻辑类型不同。`, foreignKey.id, 'foreignKey', foreignKey.name, 'columnMappings')
        } else if (sourceColumn.type.length !== targetColumn.type.length || sourceColumn.type.precision !== targetColumn.type.precision || sourceColumn.type.scale !== targetColumn.type.scale) {
          push('warning', 'FOREIGN_KEY_TYPE_ATTRIBUTE_MISMATCH', `外键字段类型参数不同：${sourceColumn.name} 与 ${targetColumn.name}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'columnMappings')
        }
      }
    })
    if (targetTable) {
      const candidateKeys: Oid[][] = [
        ...model.primaryKeys.filter((item) => item.tableId === targetTable.id).map((item) => item.columnIds),
        ...model.uniqueConstraints.filter((item) => item.tableId === targetTable.id).map((item) => item.columnIds),
        ...model.indexes.filter((item) => item.tableId === targetTable.id && item.unique).map((item) => item.columns.map((indexColumn) => indexColumn.columnId))
      ]
      const targetIsUnique = candidateKeys.some((columnIds) => hasSameColumnSet(columnIds, targetColumnIds))
      if (!targetIsUnique) {
        push('error', 'FOREIGN_KEY_TARGET_NOT_UNIQUE', `外键目标字段不是目标表的主键或唯一约束：${foreignKey.name}。`, foreignKey.id, 'foreignKey', foreignKey.name, 'columnMappings')
      }
    }
  })

  return createValidationReport(issues)
}
