import { DEFAULT_NODE_SPACING_X, DEFAULT_NODE_SPACING_Y, MAX_NODE_WIDTH, MIN_NODE_WIDTH, NODE_DISPLAY_DENSITIES } from './constants'
import { createId, createNodeLayout, nowIso } from './factory'
import { computeGraphLayout } from './graph-layout'
import { isColumnSetUnique } from './queries'
import type { NodeSize } from './graph-layout'
import type { CreateNodeLayoutOptions } from './factory'
import type {
  Column,
  Diagram,
  DiagramDisplaySettings,
  DiagramEdge,
  DiagramViewport,
  Model,
  NodeLayout,
  Oid,
  Point,
  Table,
  ValidationIssue,
  ValidationReport
} from './types'
import { createValidationReport } from './validation'

function updateDiagram(diagram: Diagram, patch: Partial<Diagram>): Diagram {
  return { ...diagram, ...patch, updatedAt: nowIso() }
}

function requireNodeLayout(diagram: Diagram, tableId: Oid): NodeLayout {
  const layout = diagram.nodeLayouts[tableId]
  if (!layout) {
    throw new Error(`节点布局不存在：Diagram=${diagram.id}, Table=${tableId}。`)
  }
  return layout
}

function cloneNodeLayout(layout: NodeLayout): NodeLayout {
  return {
    ...layout,
    position: { ...layout.position },
    size: { ...layout.size },
    displayOverrides: layout.displayOverrides ? { ...layout.displayOverrides } : undefined
  }
}

export function addExistingTableToDiagram(
  diagram: Diagram,
  tableId: Oid,
  options: CreateNodeLayoutOptions = {}
): Diagram {
  if (diagram.tableIds.includes(tableId)) {
    return diagram
  }
  return updateDiagram(diagram, {
    tableIds: [...diagram.tableIds, tableId],
    nodeLayouts: { ...diagram.nodeLayouts, [tableId]: createNodeLayout(tableId, options) }
  })
}

export function removeTableFromDiagram(diagram: Diagram, tableId: Oid): Diagram {
  if (!diagram.tableIds.includes(tableId)) {
    return diagram
  }
  const nodeLayouts = { ...diagram.nodeLayouts }
  delete nodeLayouts[tableId]
  return updateDiagram(diagram, {
    tableIds: diagram.tableIds.filter((id) => id !== tableId),
    nodeLayouts
  })
}

/**
 * 只更新 Diagram 布局，不修改 PDM 结构。
 */
export function moveNode(diagram: Diagram, tableId: Oid, x: number, y: number): Diagram {
  const layout = requireNodeLayout(diagram, tableId)
  return updateDiagram(diagram, {
    nodeLayouts: {
      ...diagram.nodeLayouts,
      [tableId]: { ...layout, position: { x, y } }
    }
  })
}

export function resizeNode(diagram: Diagram, tableId: Oid, width: number, height: number): Diagram {
  const layout = requireNodeLayout(diagram, tableId)
  return updateDiagram(diagram, {
    nodeLayouts: {
      ...diagram.nodeLayouts,
      [tableId]: { ...layout, size: { width, height } }
    }
  })
}

export function setNodeExpanded(diagram: Diagram, tableId: Oid, expanded: boolean): Diagram {
  const layout = requireNodeLayout(diagram, tableId)
  return updateDiagram(diagram, {
    nodeLayouts: {
      ...diagram.nodeLayouts,
      [tableId]: { ...layout, expanded }
    }
  })
}

export function setNodeDisplayOverrides(diagram: Diagram, tableId: Oid, overrides: Partial<DiagramDisplaySettings> | undefined): Diagram {
  const layout = requireNodeLayout(diagram, tableId)
  return updateDiagram(diagram, {
    nodeLayouts: {
      ...diagram.nodeLayouts,
      [tableId]: { ...layout, displayOverrides: overrides }
    }
  })
}

export function setDiagramViewport(diagram: Diagram, viewport: DiagramViewport): Diagram {
  return updateDiagram(diagram, { viewport: { ...viewport } })
}

export function setDiagramDisplaySettings(diagram: Diagram, settings: DiagramDisplaySettings): Diagram {
  return updateDiagram(diagram, { displaySettings: { ...settings } })
}

export function renameDiagram(diagram: Diagram, name: string): Diagram {
  return updateDiagram(diagram, { name })
}

export function setDiagramDescription(diagram: Diagram, description: string): Diagram {
  return updateDiagram(diagram, { description })
}

export function setDiagramOrder(diagram: Diagram, order: number): Diagram {
  return updateDiagram(diagram, { order })
}

export interface CopyDiagramOptions {
  id?: Oid
  name?: string
  order?: number
}

/**
 * 深拷贝布局数据，避免多张图共享可变对象。
 */
export function copyDiagram(diagram: Diagram, options: CopyDiagramOptions = {}): Diagram {
  const nodeLayouts: Record<Oid, NodeLayout> = {}
  Object.entries(diagram.nodeLayouts).forEach(([tableId, layout]) => {
    nodeLayouts[tableId] = cloneNodeLayout(layout)
  })
  return updateDiagram(diagram, {
    id: options.id ?? createId(),
    name: options.name ?? `${diagram.name} 副本`,
    tableIds: [...diagram.tableIds],
    nodeLayouts,
    viewport: { ...diagram.viewport },
    displaySettings: { ...diagram.displaySettings },
    order: options.order ?? diagram.order,
    createdAt: nowIso()
  })
}

/**
 * 连线由 PDM 外键派生，仅保留两端都在当前图中的外键。
 */
export function deriveDiagramEdges(model: Model, diagram: Diagram): DiagramEdge[] {
  const visibleTableIds = new Set(diagram.tableIds)
  return model.foreignKeys
    .filter((foreignKey) => (
      visibleTableIds.has(foreignKey.sourceTableId) && visibleTableIds.has(foreignKey.targetTableId)
    ))
    .map((foreignKey) => {
      const sourceColumnIds = foreignKey.columnMappings.map((mapping) => mapping.sourceColumnId)
      const cardinality = isColumnSetUnique(model, foreignKey.sourceTableId, sourceColumnIds) ? '1:1' : '1:N'
      return {
        id: foreignKey.id,
        foreignKeyId: foreignKey.id,
        name: foreignKey.name,
        sourceTableId: foreignKey.sourceTableId,
        targetTableId: foreignKey.targetTableId,
        columnMappings: foreignKey.columnMappings.map((mapping) => ({ ...mapping })),
        cardinality
      }
    })
}

export interface AddNewTableToDiagramResult {
  model: Model
  diagram: Diagram
}

export function addNewTableToDiagram(
  model: Model,
  diagram: Diagram,
  table: Table,
  columns: Column[] = [],
  options: CreateNodeLayoutOptions = {}
): AddNewTableToDiagramResult {
  if (model.tables.some((item) => item.id === table.id)) {
    throw new Error(`新建表失败：表 ID 已存在 ${table.id}。`)
  }
  const nextModel: Model = {
    ...model,
    tables: [...model.tables, table],
    columns: [...model.columns, ...columns],
    updatedAt: nowIso()
  }
  const nextDiagram = addExistingTableToDiagram(diagram, table.id, options)
  return { model: nextModel, diagram: nextDiagram }
}

export type NodeAlignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

export function alignNodes(diagram: Diagram, tableIds: Oid[], alignment: NodeAlignment): Diagram {
  const layouts = tableIds.map((tableId) => requireNodeLayout(diagram, tableId))
  if (layouts.length < 2) {
    return diagram
  }
  const minX = Math.min(...layouts.map((layout) => layout.position.x))
  const maxX = Math.max(...layouts.map((layout) => layout.position.x + layout.size.width))
  const minY = Math.min(...layouts.map((layout) => layout.position.y))
  const maxY = Math.max(...layouts.map((layout) => layout.position.y + layout.size.height))
  const centerX = layouts.reduce((sum, layout) => sum + layout.position.x + layout.size.width / 2, 0) / layouts.length
  const centerY = layouts.reduce((sum, layout) => sum + layout.position.y + layout.size.height / 2, 0) / layouts.length
  const nodeLayouts = { ...diagram.nodeLayouts }
  layouts.forEach((layout) => {
    const next = cloneNodeLayout(layout)
    if (alignment === 'left') {
      next.position.x = minX
    } else if (alignment === 'center') {
      next.position.x = centerX - next.size.width / 2
    } else if (alignment === 'right') {
      next.position.x = maxX - next.size.width
    } else if (alignment === 'top') {
      next.position.y = minY
    } else if (alignment === 'middle') {
      next.position.y = centerY - next.size.height / 2
    } else {
      next.position.y = maxY - next.size.height
    }
    nodeLayouts[layout.tableId] = next
  })
  return updateDiagram(diagram, { nodeLayouts })
}

export type NodeDistributeAxis = 'x' | 'y'

export function distributeNodes(diagram: Diagram, tableIds: Oid[], axis: NodeDistributeAxis): Diagram {
  const layouts = tableIds.map((tableId) => requireNodeLayout(diagram, tableId))
  if (layouts.length < 3) {
    return diagram
  }
  const positionKey = axis === 'x' ? 'x' : 'y'
  const sizeKey = axis === 'x' ? 'width' : 'height'
  const sorted = [...layouts].sort((left, right) => left.position[positionKey] - right.position[positionKey])
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  const totalSize = sorted.reduce((sum, layout) => sum + layout.size[sizeKey], 0)
  const span = last.position[positionKey] + last.size[sizeKey] - first.position[positionKey] - totalSize
  const gap = span / (sorted.length - 1)
  let cursor = first.position[positionKey]
  const nodeLayouts = { ...diagram.nodeLayouts }
  sorted.forEach((layout) => {
    const next = cloneNodeLayout(layout)
    next.position[positionKey] = cursor
    cursor += next.size[sizeKey] + gap
    nodeLayouts[layout.tableId] = next
  })
  return updateDiagram(diagram, { nodeLayouts })
}

/**
 * 按外键方向（被引用表 → 引用表）重排节点；局部布局只移动指定表。
 */
export function autoLayoutDiagram(diagram: Diagram, tableIds: Oid[] = diagram.tableIds, model?: Model): Diagram {
  const layoutIds = [...new Set(tableIds)].filter((id) => diagram.tableIds.includes(id))
  if (layoutIds.length === 0) {
    return updateDiagram(diagram, { nodeLayouts: { ...diagram.nodeLayouts } })
  }

  const sizes = new Map<Oid, NodeSize>()
  diagram.tableIds.forEach((id) => {
    sizes.set(id, requireNodeLayout(diagram, id).size)
  })

  const partial = layoutIds.length < diagram.tableIds.length
  const anchors = new Map<Oid, Point>()
  if (partial) {
    diagram.tableIds.forEach((id) => {
      if (!layoutIds.includes(id)) {
        anchors.set(id, requireNodeLayout(diagram, id).position)
      }
    })
  }
  const selectedLayouts = layoutIds.map((id) => requireNodeLayout(diagram, id))
  const fallbackCenter = partial ? {
    x: (Math.min(...selectedLayouts.map((layout) => layout.position.x))
      + Math.max(...selectedLayouts.map((layout) => layout.position.x + layout.size.width))) / 2,
    y: (Math.min(...selectedLayouts.map((layout) => layout.position.y))
      + Math.max(...selectedLayouts.map((layout) => layout.position.y + layout.size.height))) / 2
  } : undefined

  const positions = computeGraphLayout({
    tableIds: layoutIds,
    foreignKeys: model?.foreignKeys ?? [],
    sizes,
    spacing: { x: DEFAULT_NODE_SPACING_X * 0.7, y: DEFAULT_NODE_SPACING_Y * 0.55 },
    anchors,
    fallbackCenter
  })

  const nodeLayouts = { ...diagram.nodeLayouts }
  layoutIds.forEach((id) => {
    const position = positions.get(id)
    if (!position) {
      return
    }
    const next = cloneNodeLayout(requireNodeLayout(diagram, id))
    next.position = position
    nodeLayouts[id] = next
  })
  return updateDiagram(diagram, { nodeLayouts })
}

export function applyNodeLayouts(diagram: Diagram, layouts: Record<Oid, NodeLayout>): Diagram {
  const nodeLayouts = { ...diagram.nodeLayouts }
  Object.entries(layouts).forEach(([tableId, layout]) => {
    if (diagram.tableIds.includes(tableId)) {
      nodeLayouts[tableId] = cloneNodeLayout(layout)
    }
  })
  return updateDiagram(diagram, { nodeLayouts })
}

export function validateDiagram(model: Model, diagram: Diagram): ValidationReport {
  const issues: ValidationIssue[] = []
  if (!diagram.name.trim()) {
    issues.push({ level: 'error', code: 'DIAGRAM_NAME_EMPTY', message: 'ER 图名称不能为空。', objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'name' })
  }
  if (diagram.viewport.zoom <= 0) {
    issues.push({ level: 'error', code: 'DIAGRAM_ZOOM_INVALID', message: '画布缩放比例必须大于 0。', objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'viewport.zoom' })
  }
  const seenTableIds = new Set<Oid>()
  diagram.tableIds.forEach((tableId) => {
    if (seenTableIds.has(tableId)) {
      issues.push({ level: 'error', code: 'DIAGRAM_TABLE_REF_DUPLICATE', message: `当前图重复引用表 ID：${tableId}。`, objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'tableIds' })
    }
    seenTableIds.add(tableId)
    if (!model.tables.some((table) => table.id === tableId)) {
      issues.push({ level: 'error', code: 'DIAGRAM_TABLE_REF_MISSING', message: `当前图引用了不存在的表 ID：${tableId}。`, objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'tableIds' })
    }
    if (!diagram.nodeLayouts[tableId]) {
      issues.push({ level: 'error', code: 'DIAGRAM_NODE_LAYOUT_MISSING', message: `表 ${tableId} 缺少当前图的节点布局。`, objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'nodeLayouts' })
    }
  })
  Object.entries(diagram.nodeLayouts).forEach(([tableId, layout]) => {
    if (layout.tableId !== tableId) {
      issues.push({ level: 'error', code: 'DIAGRAM_NODE_KEY_MISMATCH', message: `节点布局键 ${tableId} 与内部 Table ID ${layout.tableId} 不一致。`, objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'nodeLayouts.tableId' })
    }
    if (layout.size.width < MIN_NODE_WIDTH || layout.size.width > MAX_NODE_WIDTH) {
      issues.push({ level: 'warning', code: 'DIAGRAM_NODE_WIDTH_OUT_OF_RANGE', message: `节点宽度 ${layout.size.width} 超出推荐范围 ${MIN_NODE_WIDTH}~${MAX_NODE_WIDTH}。`, objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'nodeLayouts.size.width' })
    }
    if (layout.size.height <= 0) {
      issues.push({ level: 'error', code: 'DIAGRAM_NODE_HEIGHT_INVALID', message: '节点高度必须大于 0。', objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'nodeLayouts.size.height' })
    }
  })
  Object.keys(diagram.nodeLayouts).forEach((tableId) => {
    if (!diagram.tableIds.includes(tableId)) {
      issues.push({ level: 'warning', code: 'DIAGRAM_ORPHAN_NODE_LAYOUT', message: `节点布局 ${tableId} 没有对应的表引用。`, objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'nodeLayouts' })
    }
  })
  if (!NODE_DISPLAY_DENSITIES.includes(diagram.displaySettings.density)) {
    issues.push({ level: 'error', code: 'DIAGRAM_DENSITY_INVALID', message: `不支持的显示密度：${diagram.displaySettings.density}。`, objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'displaySettings.density' })
  }
  return createValidationReport(issues)
}

export function validateDiagrams(model: Model, diagrams: Diagram[]): ValidationReport {
  const issues = diagrams.flatMap((diagram) => validateDiagram(model, diagram).issues)
  const diagramIds = new Set<Oid>()
  diagrams.forEach((diagram) => {
    if (diagramIds.has(diagram.id)) {
      issues.push({ level: 'error', code: 'DIAGRAM_ID_DUPLICATE', message: `Diagram ID 重复：${diagram.id}。`, objectId: diagram.id, objectType: 'diagram', objectName: diagram.name, path: 'id' })
    }
    diagramIds.add(diagram.id)
  })
  return createValidationReport(issues)
}
