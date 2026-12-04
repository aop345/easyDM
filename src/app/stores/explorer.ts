import { defineStore } from 'pinia'

export type ExplorerTab = 'project' | 'objects' | 'search'
export type TableSortDirection = 'asc' | 'desc'

/**
 * 资源管理器展开与搜索状态入口。
 */
export const useExplorerStore = defineStore('explorer', {
  state: () => ({
    activeTab: 'project' as ExplorerTab,
    expandedNodeIds: ['project-root', 'diagrams-group'] as string[],
    tableSearch: '',
    tableSortDirection: 'asc' as TableSortDirection,
    globalSearch: '',
    searchFocusToken: 0,
    modelPropertiesToken: 0,
    draggingTableId: null as string | null
  }),
  actions: {
    setActiveTab(tab: ExplorerTab): void {
      this.activeTab = tab
    },
    toggleNode(nodeId: string, expanded: boolean): void {
      if (expanded) {
        if (!this.expandedNodeIds.includes(nodeId)) {
          this.expandedNodeIds.push(nodeId)
        }
      } else {
        this.expandedNodeIds = this.expandedNodeIds.filter((id) => id !== nodeId)
      }
    },
    resetTreeState(): void {
      this.expandedNodeIds = ['project-root', 'diagrams-group']
    },
    focusSearch(): void {
      this.activeTab = 'search'
      this.searchFocusToken += 1
    },
    openModelProperties(): void {
      this.activeTab = 'project'
      this.modelPropertiesToken += 1
    },
    setDraggingTable(tableId: string | null): void {
      this.draggingTableId = tableId
    }
  }
})
