const DEFAULT_DIALECT_BY_TYPE = {
  mysql: 'mysql8',
  postgresql: 'postgresql',
  sqlserver: 'sqlserver',
  oracle: 'oracle',
  sqlite: 'sqlite'
}

const DIALECT_IDS = new Set(Object.keys(DEFAULT_DIALECT_BY_TYPE).map((key) => DEFAULT_DIALECT_BY_TYPE[key]).concat('mysql57'))

const DEFAULT_PORTS = {
  mysql8: 3306,
  mysql57: 3306,
  postgresql: 5432,
  sqlserver: 1433,
  oracle: 1521,
  sqlite: 0
}

const REFERENTIAL_ACTIONS = {
  mysql8: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'],
  mysql57: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'],
  postgresql: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION', 'SET DEFAULT'],
  sqlserver: ['NO ACTION', 'CASCADE', 'SET NULL', 'SET DEFAULT'],
  oracle: ['NO ACTION', 'CASCADE', 'SET NULL'],
  sqlite: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION']
}

/**
 * 清洗错误信息，确保密码不会进入返回值或日志。
 */
function sanitizeError(error, password) {
  let text = error instanceof Error ? error.message : String(error ?? '未知错误')
  if (typeof password === 'string' && password.length > 0) {
    text = text.split(password).join('[REDACTED]')
  }
  text = text.replace(/(password|pwd|secret|token)\s*[=:]\s*[^\s;,)]+/gi, '$1=[REDACTED]')
  return text.slice(0, 500)
}

/**
 * 校验并规范化渲染层传入的连接配置。
 */
function normalizeConfig(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('连接配置无效。')
  }
  const dialectId = input.dialectId || DEFAULT_DIALECT_BY_TYPE[input.databaseType]
  if (!DIALECT_IDS.has(dialectId)) {
    throw new Error(`不支持的数据库方言：${String(dialectId)}`)
  }
  const timeoutSeconds = Math.min(300, Math.max(1, Number(input.timeoutSeconds) || 15))
  const port = Number(input.port) || DEFAULT_PORTS[dialectId]
  const ssl = Boolean(input.ssl)

  if (dialectId === 'sqlite') {
    if (typeof input.filePath !== 'string' || input.filePath.trim().length === 0) {
      throw new Error('请选择 SQLite 数据库文件。')
    }
    return {
      ...input,
      dialectId,
      host: '',
      port: 0,
      database: '',
      username: '',
      filePath: input.filePath.trim(),
      ssl: false,
      timeoutSeconds
    }
  }

  if (typeof input.host !== 'string' || input.host.trim().length === 0) {
    throw new Error('请填写主机地址。')
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('端口必须在 1 到 65535 之间。')
  }
  if (typeof input.username !== 'string' || input.username.trim().length === 0) {
    throw new Error('请填写用户名。')
  }
  if (typeof input.database !== 'string' || input.database.trim().length === 0) {
    throw new Error('请填写数据库名或服务名。')
  }
  return {
    ...input,
    dialectId,
    host: input.host.trim(),
    port,
    database: input.database.trim(),
    username: input.username.trim(),
    ssl,
    timeoutSeconds
  }
}

/**
 * 按方言返回元数据读取使用的 schema / owner。
 */
function getSchemaName(config) {
  if (config.dialectId === 'mysql8' || config.dialectId === 'mysql57') {
    return config.database
  }
  if (config.dialectId === 'postgresql') return 'public'
  if (config.dialectId === 'sqlserver') return 'dbo'
  if (config.dialectId === 'oracle') return String(config.username).toUpperCase()
  return 'main'
}

/**
 * 将数据库返回的外键动作归一到方言支持的动作集合。
 */
function normalizeAction(value, dialectId) {
  const allowed = REFERENTIAL_ACTIONS[dialectId] || REFERENTIAL_ACTIONS.mysql8
  const normalized = String(value ?? '').toUpperCase().replace(/_/g, ' ').trim()
  return allowed.includes(normalized) ? normalized : allowed[0]
}

/**
 * 为连接与查询设置硬超时，避免 UI 长时间阻塞。
 */
function withTimeout(promise, milliseconds, label) {
  let timer = null
  const guarded = Promise.race([
    Promise.resolve(promise),
    new Promise((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}超时。`)), milliseconds)
    })
  ])
  return guarded.finally(() => {
    if (timer) clearTimeout(timer)
  })
}

module.exports = {
  DIALECT_IDS,
  DEFAULT_PORTS,
  REFERENTIAL_ACTIONS,
  sanitizeError,
  normalizeConfig,
  getSchemaName,
  normalizeAction,
  withTimeout
}
