import { defineStore } from 'pinia'
import type { DiagramViewport, NodeLayout, Oid } from '../../model/types'

export type CanvasTool = 'select' | 'relation' | 'createTable' | 'paint'

export interface CopiedTable {
  tableId: Oid
  name: string
  layout: NodeLayout
}

export interface RelationshipWizardPrefill {
  sourceTableId?: Oid
  targetTableId?: Oid
  sourceColumnId?: Oid
  targetColumnId?: Oid
}

/**
 * 画布交互与视口状态入口。
 */
export const useCanvasStore = defineStore('canvas', {
  state: () => ({
    tool: 'select' as CanvasTool,
    paintColor: '#dbeafe',
    spacePressed: false,
    zoomRequest: 0,
    zoomDelta: 0,
    fitRequestToken: 0,
    autoLayoutRequestToken: 0,
    deleteRequestToken: 0,
    selectAllRequestToken: 0,
    copyRequestToken: 0,
    pasteRequestToken: 0,
    settingsVisible: false,
    relationshipWizardVisible: false,
    relationshipWizardToken: 0,
    relationshipWizardPrefill: {} as RelationshipWizardPrefill,
    copiedTables: [] as CopiedTable[]
  }),
  actions: {
    setTool(tool: CanvasTool): void {
      this.tool = tool
    },
    setPaintColor(color: string): void {
      this.paintColor = color
    },
    setSpacePressed(pressed: boolean): void {
      this.spacePressed = pressed
    },
    requestZoom(delta: number): void {
      this.zoomDelta = delta
      this.zoomRequest += 1
    },
    requestFit(): void {
      this.fitRequestToken += 1
    },
    requestAutoLayout(): void {
      this.autoLayoutRequestToken += 1
    },
    requestDelete(): void {
      this.deleteRequestToken += 1
    },
    requestSelectAll(): void {
      this.selectAllRequestToken += 1
    },
    requestCopy(): void {
      this.copyRequestToken += 1
    },
    requestPaste(): void {
      this.pasteRequestToken += 1
    },
    openSettings(): void {
      this.settingsVisible = true
    },
    openRelationshipWizard(prefill: RelationshipWizardPrefill = {}): void {
      this.relationshipWizardPrefill = prefill
      this.relationshipWizardVisible = true
      this.relationshipWizardToken += 1
    },
    copyTables(tables: CopiedTable[]): void {
      this.copiedTables = JSON.parse(JSON.stringify(tables)) as CopiedTable[]
    },
    clearCopiedTables(): void {
      this.copiedTables = []
    },
    captureViewport(viewport: DiagramViewport): DiagramViewport {
      return { ...viewport }
    }
  }
})
