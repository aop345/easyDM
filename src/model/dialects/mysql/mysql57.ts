import type { DatabaseDialect } from '../contract'
import { createMysqlDialect } from './common'

/**
 * MySQL 5.7 方言实现，复用 MySQL 公共能力，后续差异只在此文件扩展。
 */
export const mysql57Dialect: DatabaseDialect = createMysqlDialect('mysql57', 'MySQL 5.7')
