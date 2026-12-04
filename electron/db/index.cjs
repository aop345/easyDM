const config = require('./config.cjs')
const connections = require('./connections.cjs')
const mysqlInspector = require('./inspectors/mysql.cjs')
const postgresqlInspector = require('./inspectors/postgresql.cjs')
const sqlServerInspector = require('./inspectors/sqlserver.cjs')
const oracleInspector = require('./inspectors/oracle.cjs')
const sqliteInspector = require('./inspectors/sqlite.cjs')

const INSPECTORS = {
  mysql8: mysqlInspector,
  mysql57: mysqlInspector,
  postgresql: postgresqlInspector,
  sqlserver: sqlServerInspector,
  oracle: oracleInspector,
  sqlite: sqliteInspector
}

/**
 * 创建数据库连接服务；drivers 参数供测试注入桩驱动。
 */
function createDatabaseService(options = {}) {
  const overrides = options.drivers || {}

  async function open(normalized, password) {
    return config.withTimeout(
      connections.createConnection(normalized, password, overrides),
      normalized.timeoutSeconds * 1000,
      '连接数据库'
    )
  }

  async function close(context) {
    if (!context) return
    try {
      await context.close()
    } catch {
      // 关闭失败不影响已取得的连接测试结果
    }
  }

  async function testConnection(input, password) {
    const started = Date.now()
    let context = null
    try {
      const normalized = config.normalizeConfig(input)
      context = await open(normalized, password)
      await config.withTimeout(context.probe(), normalized.timeoutSeconds * 1000, '连接探测')
      return { success: true, message: '连接成功。', latencyMs: Date.now() - started }
    } catch (error) {
      return {
        success: false,
        message: config.sanitizeError(error, password),
        latencyMs: Date.now() - started
      }
    } finally {
      await close(context)
    }
  }

  async function inspectSchema(input, password) {
    let context = null
    try {
      const normalized = config.normalizeConfig(input)
      context = await open(normalized, password)
      const inspector = INSPECTORS[normalized.dialectId]
      const metadataMs = Math.min(60000, normalized.timeoutSeconds * 3000)
      return await config.withTimeout(
        Promise.resolve().then(() => inspector.inspect(context.client, normalized)),
        metadataMs,
        '读取元数据'
      )
    } catch (error) {
      throw new Error(config.sanitizeError(error, password))
    } finally {
      await close(context)
    }
  }

  return { testConnection, inspectSchema }
}

module.exports = { createDatabaseService }
