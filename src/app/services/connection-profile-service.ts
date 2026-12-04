import { DEFAULT_DIALECT_ID } from '../../model/constants'
import type { DatabaseConnectionConfig } from '../../model/reverse-engineering'
import { createCredentialRef, hasHostCredentialStore, saveCredential } from './credential-store'

/**
 * 普通配置只保存非敏感连接信息与凭据引用。
 */
const STORAGE_KEY = 'easydm.connectionProfiles.v1'

function readProfiles(): DatabaseConnectionConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw) as DatabaseConnectionConfig[]
    return Array.isArray(parsed)
      ? parsed.map((config) => ({ ...config, dialectId: config.dialectId ?? DEFAULT_DIALECT_ID[config.databaseType] }))
      : []
  } catch {
    return []
  }
}

function writeProfiles(profiles: DatabaseConnectionConfig[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles))
}

export function listConnectionProfiles(): DatabaseConnectionConfig[] {
  return readProfiles()
}

/**
 * 只保存非敏感连接配置，密码按引用交给凭据存储。
 */
export async function saveConnectionProfile(config: DatabaseConnectionConfig, password: string): Promise<DatabaseConnectionConfig> {
  const profiles = readProfiles()
  const credentialRef = config.credentialRef || createCredentialRef()
  const safeConfig: DatabaseConnectionConfig = { ...config, credentialRef, password: undefined } as DatabaseConnectionConfig
  await saveCredential(credentialRef, password)
  const next = profiles.some((item) => item.id === safeConfig.id)
    ? profiles.map((item) => item.id === safeConfig.id ? safeConfig : item)
    : [...profiles, safeConfig]
  writeProfiles(next)
  return safeConfig
}

/**
 * 删除配置时按引用移除凭据，避免残留敏感数据。
 */
export function deleteConnectionProfile(id: string): void {
  writeProfiles(readProfiles().filter((config) => config.id !== id))
}

export function credentialStorageNote(): string {
  return hasHostCredentialStore()
    ? '密码由操作系统凭据存储保存，配置文件仅保存凭据引用。'
    : '当前为浏览器预览环境，密码仅保存在进程内存，不写入配置文件；关闭页面后需重新输入。'
}
