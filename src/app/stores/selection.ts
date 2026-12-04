import { defineStore } from 'pinia'
import type { Oid } from '../../model/types'
import type { InspectorView, SelectionState } from '../types'

/**
 * 跨面板对象选择状态入口。
 */
export const useSelectionStore = defineStore('selection', {
  state: () => ({
    selection: { kind: 'none' } as SelectionState
  }),
  getters: {
    inspectorView(state): InspectorView {
      switch (state.selection.kind) {
        case 'none': return 'diagram'
        case 'table': return 'table'
        case 'column': return 'column'
        case 'relationship': return 'relationship'
        case 'multiple': return 'batch'
      }
    },
    selectedTableIds(state): Oid[] {
      const selection = state.selection
      if (selection.kind === 'table') {
        return [selection.tableId]
      }
      if (selection.kind === 'column') {
        return [selection.tableId]
      }
      if (selection.kind === 'multiple') {
        return [...selection.tableIds]
      }
      return []
    }
  },
  actions: {
    selectTable(tableId: Oid): void {
      this.selection = { kind: 'table', tableId }
    },
    selectColumn(tableId: Oid, columnId: Oid): void {
      this.selection = { kind: 'column', tableId, columnId }
    },
    selectRelationship(foreignKeyId: Oid): void {
      this.selection = { kind: 'relationship', foreignKeyId }
    },
    selectMultiple(tableIds: Oid[]): void {
      this.selection = { kind: 'multiple', tableIds: [...tableIds] }
    },
    apply(state: SelectionState): void {
      this.selection = state
    },
    clear(): void {
      this.selection = { kind: 'none' }
    }
  }
})
