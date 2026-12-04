/**
 * 驱动按需加载，避免主进程启动时加载不必要的原生模块。
 */
const DRIVER_LOADERS = {
  mysql2: () => require('mysql2/promise'),
  pg: () => require('pg'),
  mssql: () => require('mssql'),
  oracledb: () => require('oracledb'),
  'better-sqlite3': () => require('better-sqlite3')
}

function loadDriver(name, overrides) {
  if (overrides && typeof overrides[name] !== 'undefined') {
    return overrides[name]
  }
  return DRIVER_LOADERS[name]()
}

/**
 * 建立方言对应的数据库连接，返回探测与关闭函数。
 */
async function createConnection(config, password, overrides = {}) {
  const timeoutMs = config.timeoutSeconds * 1000

  if (config.dialectId === 'mysql8' || config.dialectId === 'mysql57') {
    const mysql = loadDriver('mysql2', overrides)
    const client = await mysql.createConnection({
      host: config.host,
      port: config.port,
      user: config.username,
      password,
      database: config.database,
      ssl: config.ssl ? { rejectUnauthorized: false } : undefined,
      connectTimeout: timeoutMs
    })
    return {
      client,
      probe: () => client.query('SELECT 1 AS ok'),
      close: async () => { await client.end() }
    }
  }

  if (config.dialectId === 'postgresql') {
    const { Client } = loadDriver('pg', overrides)
    const client = new Client({
      host: config.host,
      port: config.port,
      user: config.username,
      password,
      database: config.database,
      ssl: config.ssl ? { rejectUnauthorized: false } : undefined,
      connectionTimeoutMillis: timeoutMs
    })
    await client.connect()
    return {
      client,
      probe: () => client.query('SELECT 1 AS ok'),
      close: async () => { await client.end() }
    }
  }

  if (config.dialectId === 'sqlserver') {
    const sql = loadDriver('mssql', overrides)
    const pool = await sql.connect({
      server: config.host,
      port: config.port,
      user: config.username,
      password,
      database: config.database,
      connectionTimeout: timeoutMs,
      requestTimeout: timeoutMs,
      options: {
        encrypt: config.ssl,
        trustServerCertificate: config.ssl,
        appName: 'easyDM'
      },
      pool: { max: 1, min: 0, idleTimeoutMillis: 1000 }
    })
    return {
      client: pool,
      probe: () => pool.request().query('SELECT 1 AS ok'),
      close: async () => { await pool.close() }
    }
  }

  if (config.dialectId === 'oracle') {
    const oracledb = loadDriver('oracledb', overrides)
    const client = await oracledb.getConnection({
      user: config.username,
      password,
      connectString: `${config.host}:${config.port}/${config.database}`
    })
    return {
      client,
      probe: () => client.execute('SELECT 1 AS OK FROM DUAL', [], { outFormat: oracledb.OUT_FORMAT_OBJECT }),
      close: async () => { await client.close() }
    }
  }

  const Database = loadDriver('better-sqlite3', overrides)
  const client = new Database(config.filePath, { readonly: true, fileMustExist: true })
  return {
    client,
    probe: async () => client.prepare('SELECT 1 AS ok').get(),
    close: async () => { client.close() }
  }
}

module.exports = { createConnection, loadDriver }
