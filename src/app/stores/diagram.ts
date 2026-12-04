import { defineStore } from 'pinia'
import type { Diagram, Oid } from '../../model/types'
import type { InspectorTab, LoadingState, TableInspectorSection } from '../types'
import { useProjectStore } from './project'
import { useSelectionStore } from './selection'

/**
 * 当前 ER 图切换与图级 UI 状态入口。
 */
export const useDiagramStore = defineStore('diagram', {
  state: () => ({
    openDiagramIds: [] as Oid[],
    activeDiagramId: null as Oid | null,
    inspectorTab: 'properties' as InspectorTab,
    tableSection: 'basic' as TableInspectorSection,
    loading: {} as LoadingState
  }),
  getters: {
    activeDiagram(state): Diagram | null {
      if (!state.activeDiagramId) {
        return null
      }
      return useProjectStore().diagrams.find((diagram) => diagram.id === state.activeDiagramId) ?? null
    },
    openDiagrams(state): Diagram[] {
      const diagrams = useProjectStore().diagrams
      return state.openDiagramIds
        .map((id) => diagrams.find((diagram) => diagram.id === id))
        .filter((diagram): diagram is Diagram => Boolean(diagram))
    }
  },
  actions: {
    openDiagram(diagramId: Oid): void {
      if (!this.openDiagramIds.includes(diagramId)) {
        this.openDiagramIds.push(diagramId)
      }
      this.activateDiagram(diagramId)
    },
    closeDiagram(diagramId: Oid): void {
      this.openDiagramIds = this.openDiagramIds.filter((id) => id !== diagramId)
      if (this.activeDiagramId === diagramId) {
        this.activateDiagram(this.openDiagramIds[this.openDiagramIds.length - 1] ?? null)
      }
    },
    setActiveDiagram(diagramId: Oid): void {
      if (this.openDiagramIds.includes(diagramId)) {
        this.activateDiagram(diagramId)
      }
    },
    activateDiagram(diagramId: Oid | null): void {
      if (this.activeDiagramId === diagramId) {
        return
      }
      this.activeDiagramId = diagramId
      useSelectionStore().clear()
    },
    setInspectorTab(tab: InspectorTab): void {
      this.inspectorTab = tab
    },
    setTableSection(section: TableInspectorSection): void {
      this.tableSection = section
    },
    setLoading(key: string, loading: boolean): void {
      this.loading[key] = loading
    },
    clearLoading(key: string): void {
      delete this.loading[key]
    },
    closeAll(): void {
      this.openDiagramIds = []
      this.activateDiagram(null)
    }
  }
})
