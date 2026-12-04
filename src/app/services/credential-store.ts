interface HostCredentialStore {
  setPassword(ref: string, password: string): Promise<void> | void
  getPassword(ref: string): Promise<string | null> | string | null
}

/**
 * 无宿主凭据存储时仅进程内兜底，绝不落盘。
 */
const memoryCredentials = new Map<string, string>()

function getHostStore(): HostCredentialStore | null {
  return (globalThis as unknown as { __EASYDM_CREDENTIALS__?: HostCredentialStore }).__EASYDM_CREDENTIALS__ ?? null
}

/**
 * 密码只写入宿主凭据存储；无宿主时仅留在进程内。
 */
export async function saveCredential(ref: string, password: string): Promise<void> {
  const host = getHostStore()
  if (host) {
    await host.setPassword(ref, password)
    return
  }
  memoryCredentials.set(ref, password)
}

export async function getCredential(ref: string): Promise<string | null> {
  const host = getHostStore()
  if (host) {
    return await host.getPassword(ref)
  }
  return memoryCredentials.get(ref) ?? null
}

export function createCredentialRef(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `cred-${crypto.randomUUID()}`
  }
  return `cred-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function hasHostCredentialStore(): boolean {
  return getHostStore() !== null
}
