<template>
  <div class="global-search">
    <el-input ref="inputRef" v-model="input" size="small" clearable :placeholder="`搜索表、字段或 ER 图（${shortcut}）`">
      <template #prefix><Search :size="13" /></template>
    </el-input>

    <div v-if="!query" class="search-hint">
      输入关键词搜索表名、字段名、表注释、字段注释与 ER 图名称。
    </div>
    <div v-else-if="results.length === 0" class="search-hint">未找到与“{{ query }}”匹配的对象。</div>
    <div v-else class="result-groups">
      <div v-for="group in groupedResults" :key="group.kind" class="result-group">
        <div class="group-title">{{ group.title }} ({{ group.items.length }})</div>
        <button v-for="result in group.items" :key="result.id" type="button" class="result-item" @click="activate(result)">
          <span class="result-title">{{ result.title }}</span>
          <span class="result-subtitle">{{ result.subtitle }}</span>
          <span class="result-snippet">{{ result.snippet }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import { Search } from 'lucide-vue-next'
import { LocatorService } from '../../app/services/locator-service'
import { useTableOperations } from '../../app/services/table-operation-service'
import { formatShortcut } from '../../app/shortcuts'
import type { Oid } from '../../model/types'
import { useDiagramStore } from '../../app/stores/diagram'
import { useExplorerStore } from '../../app/stores/explorer'
import { useLayoutStore } from '../../app/stores/layout'
import { useProjectStore } from '../../app/stores/project'
import { useSelectionStore } from '../../app/stores/selection'

interface SearchResult {
  id: string
  kind: 'diagram' | 'table' | 'column'
  title: string
  subtitle: string
  snippet: string
  diagramId?: Oid
  tableId?: Oid
  columnId?: Oid
}

const project = useProjectStore()
const diagramStore = useDiagramStore()
const explorer = useExplorerStore()
const layout = useLayoutStore()
const selection = useSelectionStore()
const tableOperations = useTableOperations()

const inputRef = ref<{ focus: () => void } | null>(null)
const input = ref('')
const query = ref('')
const shortcut = formatShortcut('K')
let debounceTimer: ReturnType<typeof setTimeout> | null = null

const locator = new LocatorService(() => project.diagrams)

watch(input, (value) => {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
  }
  debounceTimer = setTimeout(() => {
    query.value = value.trim().toLowerCase()
  }, 120)
})

watch(() => explorer.searchFocusToken, async (token) => {
  if (token === 0) {
    return
  }
  await nextTick()
  inputRef.value?.focus()
  explorer.setActiveTab('search')
}, { immediate: true })

onBeforeUnmount(() => {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
  }
})

const results = computed<SearchResult[]>(() => {
  const keyword = query.value
  if (!keyword) {
    return []
  }
  const items: SearchResult[] = []
  project.diagrams.forEach((diagram) => {
    if (diagram.name.toLowerCase().includes(keyword)) {
      items.push({ id: `diagram-${diagram.id}`, kind: 'diagram', title: diagram.name, subtitle: 'ER 图', snippet: `匹配：${diagram.name}`, diagramId: diagram.id })
    }
  })
  project.model?.tables.forEach((table) => {
    const schema = project.model?.schemas.find((item) => item.id === table.schemaId)
    const tableNameMatched = table.name.toLowerCase().includes(keyword)
    const tableCommentMatched = table.comment.toLowerCase().includes(keyword)
    if (tableNameMatched || tableCommentMatched) {
      items.push({
        id: `table-${table.id}`,
        kind: 'table',
        title: table.name,
        subtitle: `表 · ${schema?.name ?? '默认分组'}`,
        snippet: `匹配：${tableNameMatched ? table.name : table.comment}`,
        tableId: table.id
      })
    }
    project.model?.columns.filter((column) => column.tableId === table.id).forEach((column) => {
      const nameMatched = column.name.toLowerCase().includes(keyword)
      const commentMatched = column.comment.toLowerCase().includes(keyword)
      if (nameMatched || commentMatched) {
        items.push({
          id: `column-${column.id}`,
          kind: 'column',
          title: column.name,
          subtitle: `字段 · ${table.name}`,
          snippet: `匹配：${nameMatched ? column.name : column.comment}`,
          tableId: table.id,
          columnId: column.id
        })
      }
    })
  })
  return items
})

const groupedResults = computed(() => {
  const labels = { diagram: 'ER 图', table: '表', column: '字段' }
  return (['diagram', 'table', 'column'] as const)
    .map((kind) => ({ kind, title: labels[kind], items: results.value.filter((item) => item.kind === kind) }))
    .filter((group) => group.items.length > 0)
})

function applySelection(result: SearchResult): void {
  if (result.kind === 'column' && result.tableId && result.columnId) {
    selection.selectColumn(result.tableId, result.columnId)
  } else if (result.tableId) {
    selection.selectTable(result.tableId)
  }
  diagramStore.setInspectorTab('properties')
  layout.setRightVisible(true)
}

function addToCurrentDiagram(result: SearchResult): void {
  if (!result.tableId) {
    return
  }
  const added = tableOperations.addExistingTable(result.tableId)
  if (added.success) {
    applySelection(result)
  }
}

async function activate(result: SearchResult): Promise<void> {
  if (result.kind === 'diagram' && result.diagramId) {
    diagramStore.openDiagram(result.diagramId)
    return
  }
  if (!result.tableId) {
    return
  }
  const locateResult = result.kind === 'column' && result.columnId
    ? locator.locateColumn(diagramStore.activeDiagramId, result.tableId, result.columnId)
    : locator.locateTable(diagramStore.activeDiagramId, result.tableId)
  if (locateResult.kind === 'located') {
    applySelection(result)
    return
  }
  if (locateResult.kind === 'switch-required' && locateResult.candidateDiagramIds.length > 0) {
    try {
      await ElMessageBox.confirm(`${locateResult.message}\n候选 ER 图：${locateResult.candidateDiagramIds.length} 张。`, '定位对象', {
        confirmButtonText: '切换到图',
        cancelButtonText: '添加到当前图',
        distinguishCancelAndClose: true,
        type: 'warning'
      })
      diagramStore.openDiagram(locateResult.candidateDiagramIds[0])
      applySelection(result)
    } catch (action) {
      if (action === 'cancel') {
        addToCurrentDiagram(result)
      }
    }
    return
  }
  try {
    await ElMessageBox.confirm(`${locateResult.message} 是否将其加入当前 ER 图？`, '定位对象', {
      confirmButtonText: '添加到当前图',
      cancelButtonText: '取消',
      type: 'warning'
    })
    addToCurrentDiagram(result)
  } catch {
    return
  }
}
</script>

<style scoped>
.global-search { display: flex; flex-direction: column; gap: var(--space-2); }
.search-hint { color: var(--text-secondary); font-size: 12px; line-height: 1.6; padding: var(--space-2); }
.result-groups { display: flex; flex-direction: column; gap: var(--space-2); }
.group-title { color: var(--text-secondary); font-size: 11px; padding: 0 var(--space-1); }
.result-item { display: flex; flex-direction: column; gap: 2px; width: 100%; text-align: left; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--text-primary); padding: var(--space-1) var(--space-2); cursor: pointer; }
.result-item:hover { background: var(--app-bg); }
.result-title { font-weight: 600; }
.result-subtitle, .result-snippet { color: var(--text-secondary); font-size: 11px; }
</style>
