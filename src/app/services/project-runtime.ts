import { ElMessageBox } from 'element-plus'
import { ProjectService } from './project-service'
import type { ProjectStorage } from './project-service'

/**
 * 浏览器兜底文件存储，不保存凭据。
 */
const BROWSER_FILES_KEY = 'easydm.browserProjectFiles.v1'
const LAST_PROJECT_PATH_KEY = 'easydm.lastProjectPath.v1'

export function readLastProjectPath(): string | null {
  try {
    return localStorage.getItem(LAST_PROJECT_PATH_KEY)
  } catch {
    return null
  }
}

export function writeLastProjectPath(path: string | null): void {
  try {
    if (path) {
      localStorage.setItem(LAST_PROJECT_PATH_KEY, path)
    } else {
      localStorage.removeItem(LAST_PROJECT_PATH_KEY)
    }
  } catch {
    return
  }
}

interface FileSystemHandleLike {
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>
}

interface HostFileBridge {
  chooseProjectSavePath?: (defaultName: string) => Promise<string | null> | string | null
  chooseProjectOpenFile?: () => Promise<{ path: string; text: string } | null> | { path: string; text: string } | null
  chooseDatabaseFilePath?: () => Promise<string | null> | string | null
  writeProjectFile?: (path: string, text: string) => Promise<void> | void
  readRecentProjects?: () => Promise<string[]> | string[]
  writeRecentProjects?: (paths: string[]) => Promise<void> | void
}

/**
 * 浏览器 File System Access 句柄，仅进程内保留。
 */
const fileHandles = new Map<string, FileSystemHandleLike>()

function getHostBridge(): HostFileBridge | null {
  return (globalThis as unknown as { __EASYDM_FILES__?: HostFileBridge }).__EASYDM_FILES__ ?? null
}

/**
 * 桌面端把最近项目写入 ~/.easyDM/recent.json；浏览器环境保留 localStorage 作为兜底。
 */
export async function readRecentProjects(): Promise<string[] | null> {
  const host = getHostBridge()
  return host?.readRecentProjects ? await host.readRecentProjects() : null
}

export function writeRecentProjects(paths: string[]): void {
  const host = getHostBridge()
  if (!host?.writeRecentProjects) {
    return
  }
  try {
    void Promise.resolve(host.writeRecentProjects([...paths])).catch(() => undefined)
  } catch {
    // 最近项目写入失败不应中断项目操作
  }
}

function readBrowserFiles(): Record<string, string> {
  try {
    const raw = localStorage.getItem(BROWSER_FILES_KEY)
    return raw ? JSON.parse(raw) as Record<string, string> : {}
  } catch {
    return {}
  }
}

function writeBrowserFiles(files: Record<string, string>): void {
  localStorage.setItem(BROWSER_FILES_KEY, JSON.stringify(files))
}

export function registerBrowserProjectFile(path: string, text: string): void {
  const files = readBrowserFiles()
  files[path] = text
  writeBrowserFiles(files)
}

export function projectDisplayName(path: string): string {
  const normalized = path.replace(/\\/g, '/')
  return normalized.split('/').filter(Boolean).pop() ?? path
}

/**
 * 优先使用系统原生对话框，浏览器预览环境按能力降级。
 */
export async function chooseProjectSavePath(defaultName: string): Promise<string | null> {
  const host = getHostBridge()
  if (host?.chooseProjectSavePath) {
    return await host.chooseProjectSavePath(defaultName)
  }
  const picker = (window as unknown as { showSaveFilePicker?: (options: Record<string, unknown>) => Promise<FileSystemHandleLike> }).showSaveFilePicker
  if (picker) {
    try {
      const handle = await picker({
        suggestedName: defaultName,
        types: [{ description: 'easyDM 项目文件', accept: { 'application/json': ['.pdmx'] } }]
      })
      fileHandles.set(handle.name, handle)
      return handle.name
    } catch {
      return null
    }
  }
  const path = window.prompt('请输入项目保存路径（.pdmx）：', defaultName)
  if (!path) {
    return null
  }
  if (readBrowserFiles()[path]) {
    try {
      await ElMessageBox.confirm(`目标文件已存在：${path}。覆盖后原内容无法通过本操作恢复。`, '覆盖已有文件', { type: 'warning', confirmButtonText: '覆盖', cancelButtonText: '取消' })
    } catch {
      return null
    }
  }
  return path
}

export async function chooseProjectOpenFile(): Promise<{ path: string; text: string } | null> {
  const host = getHostBridge()
  if (host?.chooseProjectOpenFile) {
    const picked = await host.chooseProjectOpenFile()
    if (picked) {
      registerBrowserProjectFile(picked.path, picked.text)
    }
    return picked
  }
  const picker = (window as unknown as { showOpenFilePicker?: (options: Record<string, unknown>) => Promise<FileSystemHandleLike[]> }).showOpenFilePicker
  if (picker) {
    try {
      const [handle] = await picker({ types: [{ description: 'easyDM 项目文件', accept: { 'application/json': ['.pdmx'] } }], multiple: false })
      if (!handle) {
        return null
      }
      const text = await (await handle.getFile()).text()
      fileHandles.set(handle.name, handle)
      registerBrowserProjectFile(handle.name, text)
      return { path: handle.name, text }
    } catch {
      return null
    }
  }
  return await new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.pdmx,application/json'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) {
        resolve(null)
        return
      }
      const path = (file as File & { path?: string }).path ?? file.name
      const text = await file.text()
      registerBrowserProjectFile(path, text)
      registerBrowserProjectFile(path, text)
      resolve({ path, text })
    }
    input.oncancel = () => resolve(null)
    input.click()
  })
}

/**
 * 选择本地数据库文件；桌面端使用原生对话框，浏览器返回文件名。
 */
export async function chooseDatabaseFilePath(): Promise<string | null> {
  const host = getHostBridge()
  if (host?.chooseDatabaseFilePath) {
    return await host.chooseDatabaseFilePath()
  }
  return await new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.db,.sqlite,.sqlite3'
    input.onchange = () => {
      const file = input.files?.[0]
      resolve(file ? (file as File & { path?: string }).path ?? file.name : null)
    }
    input.oncancel = () => resolve(null)
    input.click()
  })
}

/**
 * 按运行环境选择宿主文件桥接或浏览器兜底存储。
 */
const storage: ProjectStorage = {
  readText(path): string {
    const files = readBrowserFiles()
    if (files[path] !== undefined) {
      return files[path]
    }
    throw new Error(`文件不存在或未被当前会话读取：${path}。请通过「打开项目」重新选择。`)
  },
  async writeText(path, text): Promise<void> {
    const handle = fileHandles.get(path)
    if (handle) {
      const writable = await handle.createWritable()
      await writable.write(text)
      await writable.close()
      registerBrowserProjectFile(path, text)
      return
    }
    const host = getHostBridge()
    if (host?.writeProjectFile) {
      await host.writeProjectFile(path, text)
      return
    }
    registerBrowserProjectFile(path, text)
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = projectDisplayName(path)
    anchor.click()
    URL.revokeObjectURL(url)
  }
}

/**
 * UI 打开与保存项目的统一入口。
 */
export const projectService = new ProjectService(storage)
