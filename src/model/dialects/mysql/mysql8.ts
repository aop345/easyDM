import type { DatabaseDialect } from '../contract'
import { createMysqlDialect } from './common'

/**
 * MySQL 8.x 方言实现。
 */
export const mysql8Dialect: DatabaseDialect = createMysqlDialect('mysql8', 'MySQL 8.x')
