import type { DatabaseDialectId, DatabaseType, LogicalType, NodeDisplayDensity, ReferentialAction, SortDirection } from './types'

/**
 * 格式版本，读取旧文件时据此选择迁移路径。
 */
export const CURRENT_SCHEMA_VERSION = 2

/**
 * 项目文件类型标识，用于拒绝非 easyDM 文档。
 */
export const PDM_FILE_FORMAT = 'easydm-project'

/**
 * 新建模型优先 MySQL，其他方言属于后置能力。
 */
export const DEFAULT_DATABASE_TYPE: DatabaseType = 'mysql'

/**
 * 方言白名单，UI 选项与模型校验共用。
 */
export const SUPPORTED_DATABASE_TYPES: readonly DatabaseType[] = [
  'mysql',
  'postgresql',
  'sqlserver',
  'sqlite',
  'oracle'
]

/**
 * 具体方言 ID 白名单，UI 与生成服务共用。
 */
export const SUPPORTED_DIALECT_IDS: readonly DatabaseDialectId[] = [
  'mysql8',
  'mysql57',
  'sqlserver',
  'oracle',
  'postgresql',
  'sqlite'
]

/**
 * 数据库家族到默认具体方言的映射，兼容旧项目中的 databaseType。
 */
export const DEFAULT_DIALECT_ID: Record<DatabaseType, DatabaseDialectId> = {
  mysql: 'mysql8',
  postgresql: 'postgresql',
  sqlserver: 'sqlserver',
  sqlite: 'sqlite',
  oracle: 'oracle'
}

/**
 * 各方言默认端口，用于连接表单初始值。
 */
export const DEFAULT_CONNECTION_PORTS: Record<DatabaseDialectId, number> = {
  mysql8: 3306,
  mysql57: 3306,
  postgresql: 5432,
  sqlserver: 1433,
  oracle: 1521,
  sqlite: 0
}

/**
 * 方言展示名称。
 */
export const DIALECT_LABELS: Record<DatabaseDialectId, string> = {
  mysql8: 'MySQL 8.x',
  mysql57: 'MySQL 5.7',
  sqlserver: 'SQL Server',
  oracle: 'Oracle 12c+',
  postgresql: 'PostgreSQL',
  sqlite: 'SQLite'
}

/**
 * 跨方言稳定的逻辑类型全集，UI 选项由此派生。
 */
export const LOGICAL_TYPES: readonly LogicalType[] = [
  'tinyint',
  'smallint',
  'int',
  'bigint',
  'decimal',
  'float',
  'double',
  'boolean',
  'char',
  'varchar',
  'text',
  'date',
  'time',
  'datetime',
  'timestamp',
  'json',
  'blob',
  'uuid',
  'enum'
]

/**
 * 外键引用动作白名单。
 */
export const REFERENTIAL_ACTIONS: readonly ReferentialAction[] = [
  'RESTRICT',
  'CASCADE',
  'SET NULL',
  'NO ACTION',
  'SET DEFAULT'
]

/**
 * 索引字段排序方向。
 */
export const SORT_DIRECTIONS: readonly SortDirection[] = ['ASC', 'DESC']

/**
 * 节点字段展示密度档位。
 */
export const NODE_DISPLAY_DENSITIES: readonly NodeDisplayDensity[] = ['compact', 'balanced', 'detailed']

/**
 * 新建图的初始缩放比例。
 */
export const DEFAULT_DIAGRAM_ZOOM = 1

/**
 * 节点默认宽度。
 */
export const DEFAULT_NODE_WIDTH = 280

/**
 * 节点宽度下限，防止字段列表被压塌。
 */
export const MIN_NODE_WIDTH = 220

/**
 * 节点宽度上限。
 */
export const MAX_NODE_WIDTH = 380

/**
 * 节点默认高度。
 */
export const DEFAULT_NODE_HEIGHT = 200

/**
 * 新节点默认折叠字段列表。
 */
export const DEFAULT_NODE_EXPANDED = false

/**
 * 折叠状态显示的字段数量上限。
 */
export const DEFAULT_FIELD_DISPLAY_LIMIT = 12

/**
 * 画布网格间距。
 */
export const DEFAULT_GRID_SIZE = 20

/**
 * 自动布局横向间距。
 */
export const DEFAULT_NODE_SPACING_X = 360

/**
 * 自动布局纵向间距。
 */
export const DEFAULT_NODE_SPACING_Y = 240

/**
 * 识别历史文件中的 UUID v4 文本，新建对象统一由 createId 生成。
 */
export const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
