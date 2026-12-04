import { defineStore } from 'pinia'
import { CommandBus } from '../command'
import type { Command, CommandResult } from '../command'
import { nowIso } from '../../model/factory'
import type { PdmProjectDocument } from '../../model/types'
import type { SaveStatus } from '../types'
import { readLastProjectPath, writeLastProjectPath } from '../services/project-runtime'
import { useOperationLogStore } from './operationLog'
import { useValidationStore } from './validation'

/**
 * 进程内唯一命令总线，模型与布局变更都必须经过它。
 */
let commandBus: CommandBus | null = null

function cloneDocument(document: PdmProjectDocument): PdmProjectDocument {
  return JSON.parse(JSON.stringify(document)) as PdmProjectDocument
}

export interface ProjectSaveServiceLike {
  save(path: string, document: PdmProjectDocument): Promise<void> | void
}

/**
 * 当前项目文档与命令执行入口。
 */
export const useProjectStore = defineStore('project', {
  state: () => ({
    document: null as PdmProjectDocument | null,
    currentPath: readLastProjectPath(),
    saveStatus: 'saved' as SaveStatus,
    lastSavedAt: null as string | null,
    errorMessage: null as string | null,
    historyVersion: 0
  }),
  getters: {
    model(state) {
      return state.document?.model ?? null
    },
    diagrams(state) {
      return state.document?.diagrams ?? []
    },
    isDirty(state): boolean {
      return state.saveStatus === 'dirty'
    },
    canUndo(): boolean {
      void this.historyVersion
      return commandBus?.canUndo() ?? false
    },
    canRedo(): boolean {
      void this.historyVersion
      return commandBus?.canRedo() ?? false
    }
  },
  actions: {
    loadDocument(document: PdmProjectDocument): void {
      const copied = cloneDocument(document)
      this.document = copied
      commandBus = new CommandBus({ model: copied.model, diagrams: copied.diagrams, connections: copied.connections ?? [] }, {
        onChange: (snapshot) => {
          if (!this.document) {
            return
          }
          this.document = { ...this.document, model: snapshot.model, diagrams: snapshot.diagrams, connections: snapshot.connections }
          this.saveStatus = 'dirty'
        },
        onRecord: (record) => {
          useOperationLogStore().appendCommandRecord(record)
        }
      })
      this.historyVersion++
      this.saveStatus = 'saved'
      this.lastSavedAt = nowIso()
      this.errorMessage = null
      useValidationStore().refreshFromProject(this.document)
    },
    execute(command: Command): CommandResult | null {
      if (!commandBus) {
        this.errorMessage = '没有打开的项目，无法执行命令。'
        return null
      }
      const result = commandBus.execute(command)
      this.historyVersion++
      if (result.success) {
        useValidationStore().refreshFromProject(this.document)
      }
      return result
    },
    undo(): CommandResult | null {
      if (!commandBus) {
        return null
      }
      const result = commandBus.undo()
      this.historyVersion++
      if (result) {
        useValidationStore().refreshFromProject(this.document)
      }
      return result
    },
    redo(): CommandResult | null {
      if (!commandBus) {
        return null
      }
      const result = commandBus.redo()
      this.historyVersion++
      if (result) {
        useValidationStore().refreshFromProject(this.document)
      }
      return result
    },
    setCurrentPath(path: string | null): void {
      this.currentPath = path
      writeLastProjectPath(path)
    },
    markSaving(): void {
      this.saveStatus = 'saving'
      this.errorMessage = null
    },
    markSaved(): void {
      this.saveStatus = 'saved'
      this.lastSavedAt = nowIso()
      this.errorMessage = null
    },
    markSaveFailed(reason: string): void {
      this.saveStatus = 'error'
      this.errorMessage = reason
    },
    async saveWith(service: ProjectSaveServiceLike, path: string): Promise<boolean> {
      if (!this.document) {
        this.markSaveFailed('没有打开的项目，无法保存。')
        return false
      }
      this.markSaving()
      try {
        await service.save(path, cloneDocument(this.document))
        this.markSaved()
        return true
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        this.markSaveFailed(`项目保存失败：${reason}`)
        return false
      }
    }
  }
})
