import { parsePdmDocument, serializePdmDocument } from '../../model/project-file'
import type { MigrationResult } from '../../model/project-file'
import type { PdmProjectDocument } from '../../model/types'

export interface ProjectStorage {
  readText(path: string): Promise<string> | string
  writeText(path: string, text: string): Promise<void> | void
}

export class ProjectService {
  private storage: ProjectStorage

  constructor(storage: ProjectStorage) {
    this.storage = storage
  }

  async openWithMigration(path: string): Promise<MigrationResult> {
    const text = await this.storage.readText(path)
    return parsePdmDocument(text)
  }

  async open(path: string): Promise<PdmProjectDocument> {
    return (await this.openWithMigration(path)).document
  }

  async save(path: string, document: PdmProjectDocument): Promise<void> {
    const text = serializePdmDocument(document)
    await this.storage.writeText(path, text)
  }
}

export function createMemoryProjectStorage(initial: Record<string, string> = {}): ProjectStorage {
  const files = { ...initial }
  return {
    readText(path): string {
      const text = files[path]
      if (text === undefined) {
        throw new Error(`文件不存在：${path}`)
      }
      return text
    },
    writeText(path, text): void {
      files[path] = text
    }
  }
}
