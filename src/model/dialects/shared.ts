import { LOGICAL_TYPES } from '../constants'
import type { Column, ColumnType, DatabaseType, LogicalType, Oid, ReferentialAction, Table } from '../types'
import type { DatabaseDialectId } from '../types'
import type {
  ColumnTypeOption,
  DatabaseConnectionConfig,
  DatabaseDialect,
  DatabaseInspector,
  DatabaseTestResult,
  NativeTypeConversion,
  SchemaInspectionResult
} from './contract'

export interface DialectConfig {
  id: DatabaseDialectId
  label: string
  family: DatabaseType
  nativeTypes: Partial<Record<LogicalType, string>>
  lengthTypes: LogicalType[]
  precisionTypes: LogicalType[]
  unsignedTypes: LogicalType[]
  supportsUnsigned: boolean
  quote: (name: string) => string
  createSchema: (name: string) => string[]
  renderAutoIncrement: (column: Column, primaryKeyColumns: Oid[]) => string
  inlineColumnComment?: (column: Column, comment: string) => string
  tableComment: (table: Table, comment: string, qualifiedName: string) => string[]
  columnComment: (table: Table, column: Column, comment: string, qualifiedName: string) => string[]
  referentialActions: ReferentialAction[]
  tableTypes: string[]
}

interface HostDatabaseBridge {
  testConnection(config: DatabaseConnectionConfig, password: string): Promise<DatabaseTestResult> | DatabaseTestResult
  inspectSchema(config: DatabaseConnectionConfig, password: string): Promise<SchemaInspectionResult> | SchemaInspectionResult
}

export function escapeSqlText(value: string, escapeBackslash = false): string {
  const singleLine = value.replace(/\r\n?|\n/g, ' ').replace(/[\u0000-\u001f]/g, '')
  const escaped = escapeBackslash ? singleLine.replace(/\\/g, '\\\\') : singleLine
  return escaped.replace(/'/g, "''")
}

export function createHostInspector(label: string): DatabaseInspector {
  const getBridge = (): HostDatabaseBridge | null => {
    return (globalThis as unknown as { __EASYDM_DATABASE__?: HostDatabaseBridge }).__EASYDM_DATABASE__ ?? null
  }
  return {
    async testConnection(config, password) {
      const bridge = getBridge()
      if (!bridge) {
        return { success: false, message: `当前运行环境未提供 ${label} 数据库连接桥接，请在 easyDM 桌面客户端中测试连接。` }
      }
      try {
        return await bridge.testConnection(config, password)
      } catch (error) {
        return { success: false, message: error instanceof Error ? `连接失败：${error.message}` : '连接失败，请检查主机、端口、账号与网络。' }
      }
    },
    async inspectSchema(config, password) {
      const bridge = getBridge()
      if (!bridge) {
        throw new Error(`当前运行环境未提供 ${label} 数据库桥接，请在 easyDM 桌面客户端中执行逆向工程。`)
      }
      return await bridge.inspectSchema(config, password)
    }
  }
}

export function createDialect(config: DialectConfig): DatabaseDialect {
  const getSupportedColumnTypes = (): ColumnTypeOption[] => LOGICAL_TYPES.map((logicalType) => ({
    logicalType,
    nativeType: config.nativeTypes[logicalType] ?? logicalType.toUpperCase(),
    supportsLength: config.lengthTypes.includes(logicalType),
    supportsPrecision: config.precisionTypes.includes(logicalType),
    supportsScale: config.precisionTypes.includes(logicalType),
    supportsUnsigned: config.supportsUnsigned && config.unsignedTypes.includes(logicalType)
  }))

  const renderColumnType = (type: ColumnType): string => {
    const base = config.nativeTypes[type.logicalType] ?? type.logicalType.toUpperCase()
    let suffix = ''
    if (config.lengthTypes.includes(type.logicalType) && type.length !== undefined && !base.includes('(')) {
      suffix = `(${type.length})`
    } else if (config.precisionTypes.includes(type.logicalType) && type.precision !== undefined && !base.includes('(')) {
      suffix = type.scale !== undefined ? `(${type.precision},${type.scale})` : `(${type.precision})`
    }
    const unsigned = config.supportsUnsigned && config.unsignedTypes.includes(type.logicalType) && type.unsigned ? ' UNSIGNED' : ''
    return `${base}${suffix}${unsigned}`
  }

  const getColumnTypeCompatibilityIssue = (type: ColumnType): string | null => {
    const option = getSupportedColumnTypes().find((item) => item.logicalType === type.logicalType)
    if (!option) {
      return `${config.label} 不支持逻辑类型 ${type.logicalType}。`
    }
    if (type.length !== undefined && !option.supportsLength) {
      return `${option.nativeType} 不支持长度参数。`
    }
    if ((type.precision !== undefined || type.scale !== undefined) && !option.supportsPrecision) {
      return `${option.nativeType} 不支持精度或小数位。`
    }
    if (type.unsigned && !option.supportsUnsigned) {
      return `${option.nativeType} 不支持无符号参数。`
    }
    return null
  }

  const convertNativeType = (nativeType: string): NativeTypeConversion => {
    const raw = nativeType.trim()
    const typeText = raw.replace(/\b(UNSIGNED|ZEROFILL|SIGNED|IDENTITY|AUTOINCREMENT)\b/gi, '').trim()
    const upper = typeText.toUpperCase()
    const options = [...getSupportedColumnTypes()].sort((left, right) => right.nativeType.length - left.nativeType.length)
    const option = options.find((item) => upper === item.nativeType.toUpperCase())
      ?? options.find((item) => upper.startsWith(`${item.nativeType.toUpperCase()}(`))
      ?? options.find((item) => upper.startsWith(item.nativeType.toUpperCase()))
    if (!option) {
      return {
        type: { logicalType: 'text', nativeType: raw, unsigned: undefined, timezone: undefined, length: undefined, precision: undefined, scale: undefined },
        warning: `无法识别 ${config.label} 类型 ${raw}，已按 TEXT 占位并保留原生类型，请人工确认。`
      }
    }
    const params = typeText.match(/\(\s*(\d+)\s*(?:,\s*(\d+)\s*)?\)/)
    const first = params ? Number(params[1]) : undefined
    const second = params?.[2] ? Number(params[2]) : undefined
    return {
      type: {
        logicalType: option.logicalType,
        nativeType: raw,
        unsigned: config.supportsUnsigned && /\bUNSIGNED\b/i.test(raw) ? true : undefined,
        timezone: /\bWITH TIME ZONE\b/i.test(raw) || /\bTIMESTAMPTZ\b/i.test(raw) ? true : undefined,
        length: option.supportsLength ? first : undefined,
        precision: option.supportsPrecision && !config.nativeTypes[option.logicalType]?.includes('(') ? first : undefined,
        scale: option.supportsPrecision && !config.nativeTypes[option.logicalType]?.includes('(') ? second : undefined
      }
    }
  }

  return {
    id: config.id,
    label: config.label,
    family: config.family,
    nativeTypes: config.nativeTypes,
    lengthTypes: config.lengthTypes,
    precisionTypes: config.precisionTypes,
    unsignedTypes: config.unsignedTypes,
    supportsUnsigned: config.supportsUnsigned,
    quoteIdentifier: config.quote,
    renderCreateSchema: config.createSchema,
    renderColumnType,
    renderAutoIncrement: config.renderAutoIncrement,
    renderInlineColumnComment: config.inlineColumnComment ?? (() => ''),
    renderTableComment: config.tableComment,
    renderColumnComment: config.columnComment,
    getSupportedColumnTypes,
    getNativeType: (logicalType) => config.nativeTypes[logicalType] ?? logicalType.toUpperCase(),
    getColumnTypeCompatibilityIssue,
    convertNativeType,
    supportedReferentialActions: () => [...config.referentialActions],
    supportedTableTypes: () => [...config.tableTypes],
    inspector: createHostInspector(config.label)
  }
}
