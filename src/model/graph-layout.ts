import dagre from '@dagrejs/dagre'
import type { ForeignKey, Oid, Point } from './types'

export interface NodeSize {
  width: number
  height: number
}

export interface GraphLayoutInput {
  tableIds: Oid[]
  foreignKeys: ForeignKey[]
  sizes: Map<Oid, NodeSize>
  spacing: { x: number; y: number }
  anchors?: Map<Oid, Point>
  fallbackCenter?: Point
}

interface Relation {
  from: Oid
  to: Oid
  weight: number
}

interface Obstacle {
  id: Oid
  position: Point
  size: NodeSize
}

const LAYOUT_ORIGIN = 80
const COLLISION_PADDING = 8
const MAX_COLLISION_ITERATIONS = 20

/**
 * 计算节点位置（左上角坐标）；anchors 中的节点只作为固定参照，不会被移动。
 */
export function computeGraphLayout(input: GraphLayoutInput): Map<Oid, Point> {
  const { tableIds, foreignKeys, sizes, spacing, anchors } = input
  const selected = new Set(tableIds)
  const anchorPositions = new Map(anchors ?? [])
  anchorPositions.forEach((_, id) => {
    if (selected.has(id)) {
      anchorPositions.delete(id)
    }
  })

  const connectedAnchors = anchorPositions.size > 0
    ? [...anchorPositions.keys()].filter((id) => foreignKeys.some((key) => connects(key, id, selected)))
    : []
  const graphIds = [...new Set([...tableIds, ...connectedAnchors])].sort()
  const relations = collectRelations(foreignKeys, graphIds, selected.size < graphIds.length ? selected : undefined)
  const components = collectComponents(graphIds, relations)
  const blocks = components.map((component) => {
    if (component.length === 1) {
      return new Map<Oid, Point>([[component[0], { x: 0, y: 0 }]])
    }
    const members = new Set(component)
    return layoutGraph(component, relations.filter((relation) => members.has(relation.from) && members.has(relation.to)), sizes, spacing)
  })
  const positions = packBlocks(blocks, components, sizes, spacing)

  if (positions.size === 0) {
    return positions
  }

  if (connectedAnchors.length > 0) {
    const delta = anchorDelta(positions, connectedAnchors, anchorPositions, relations, selected)
    translate(positions, tableIds, delta)
    connectedAnchors.forEach((id) => {
      const position = anchorPositions.get(id)
      if (position) {
        positions.set(id, { ...position })
      }
    })
  } else if (input.fallbackCenter) {
    const center = boundsCenter(positions, tableIds, sizes)
    translate(positions, tableIds, { x: input.fallbackCenter.x - center.x, y: input.fallbackCenter.y - center.y })
  } else {
    const origin = boundsOrigin(positions, tableIds)
    translate(positions, tableIds, { x: LAYOUT_ORIGIN - origin.x, y: LAYOUT_ORIGIN - origin.y })
  }

  const obstacles = [...anchorPositions.entries()]
    .filter(([id]) => sizes.has(id))
    .map(([id, position]) => ({ id, position, size: sizes.get(id)! }))
  avoidCollisions(positions, tableIds, sizes, obstacles)
  return positions
}

function connects(key: ForeignKey, anchorId: Oid, selected: Set<Oid>): boolean {
  if (key.sourceTableId === key.targetTableId) {
    return false
  }
  return (selected.has(key.sourceTableId) && key.targetTableId === anchorId)
    || (selected.has(key.targetTableId) && key.sourceTableId === anchorId)
}

function collectRelations(foreignKeys: ForeignKey[], included: Oid[], selected?: Set<Oid>): Relation[] {
  const visible = new Set(included)
  const byPair = new Map<string, Relation>()
  foreignKeys.forEach((key) => {
    if (key.sourceTableId === key.targetTableId || !visible.has(key.sourceTableId) || !visible.has(key.targetTableId)) {
      return
    }
    if (selected && !selected.has(key.sourceTableId) && !selected.has(key.targetTableId)) {
      return
    }
    const from = key.targetTableId
    const to = key.sourceTableId
    const id = `${from}\u0000${to}`
    const existing = byPair.get(id)
    if (existing) {
      existing.weight += 1
    } else {
      byPair.set(id, { from, to, weight: 1 })
    }
  })
  return [...byPair.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, relation]) => relation)
}

function layoutGraph(ids: Oid[], relations: Relation[], sizes: Map<Oid, NodeSize>, spacing: { x: number; y: number }): Map<Oid, Point> {
  if (ids.length === 0) {
    return new Map()
  }
  const graph = new dagre.graphlib.Graph()
  graph.setGraph({
    rankdir: 'LR',
    ranker: 'network-simplex',
    acyclicer: 'greedy',
    ranksep: spacing.x,
    nodesep: spacing.y,
    edgesep: spacing.x / 2,
    marginx: 0,
    marginy: 0
  })
  graph.setDefaultEdgeLabel(() => ({}))
  ids.forEach((id) => {
    const size = sizes.get(id)
    if (size) {
      graph.setNode(id, size)
    }
  })
  relations.forEach((relation) => {
    graph.setEdge(relation.from, relation.to, { weight: relation.weight })
  })
  dagre.layout(graph)

  const positions = new Map<Oid, Point>()
  ids.forEach((id) => {
    if (!graph.hasNode(id)) {
      return
    }
    const node = graph.node(id) as unknown as { x: number; y: number }
    const size = sizes.get(id)!
    positions.set(id, {
      x: Math.round(node.x - size.width / 2),
      y: Math.round(node.y - size.height / 2)
    })
  })
  return positions
}

function collectComponents(ids: Oid[], relations: Relation[]): Oid[][] {
  const neighbors = new Map<Oid, Set<Oid>>()
  ids.forEach((id) => neighbors.set(id, new Set()))
  relations.forEach((relation) => {
    neighbors.get(relation.from)?.add(relation.to)
    neighbors.get(relation.to)?.add(relation.from)
  })
  const visited = new Set<Oid>()
  const components: Oid[][] = []
  ids.forEach((start) => {
    if (visited.has(start)) {
      return
    }
    const stack = [start]
    visited.add(start)
    const component: Oid[] = []
    while (stack.length > 0) {
      const current = stack.pop()!
      component.push(current)
      neighbors.get(current)?.forEach((next) => {
        if (!visited.has(next)) {
          visited.add(next)
          stack.push(next)
        }
      })
    }
    components.push(component.sort())
  })
  return components
}

/**
 * 无关联的连通分量按近方阵排布，避免被 dagre 压成一长列。
 */
function packBlocks(
  blocks: Map<Oid, Point>[],
  components: Oid[][],
  sizes: Map<Oid, NodeSize>,
  spacing: { x: number; y: number }
): Map<Oid, Point> {
  const positions = new Map<Oid, Point>()
  if (components.length === 0) {
    return positions
  }
  const columns = Math.ceil(Math.sqrt(components.length))
  const rows = Math.ceil(components.length / columns)
  const bounds = blocks.map((block, index) => boundsOf(block, components[index], sizes))
  const columnWidths = Array.from({ length: columns }, (_, column) => Math.max(
    ...bounds.filter((_, index) => index % columns === column).map((item) => item.maxX - item.minX)
  ))
  const rowHeights = Array.from({ length: rows }, (_, row) => Math.max(
    ...bounds.slice(row * columns, (row + 1) * columns).map((item) => item.maxY - item.minY)
  ))
  const columnX: number[] = []
  let x = 0
  columnWidths.forEach((width, column) => {
    columnX[column] = x
    x += width + spacing.x
  })
  const rowY: number[] = []
  let y = 0
  rowHeights.forEach((height, row) => {
    rowY[row] = y
    y += height + spacing.y
  })
  components.forEach((component, index) => {
    const offsetX = columnX[index % columns] - bounds[index].minX
    const offsetY = rowY[Math.floor(index / columns)] - bounds[index].minY
    blocks[index].forEach((position, id) => positions.set(id, { x: position.x + offsetX, y: position.y + offsetY }))
  })
  return positions
}

interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

function boundsOf(positions: Map<Oid, Point>, ids: Oid[], sizes: Map<Oid, NodeSize>): Bounds {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  ids.forEach((id) => {
    const position = positions.get(id)
    const size = sizes.get(id)
    if (!position || !size) {
      return
    }
    minX = Math.min(minX, position.x)
    minY = Math.min(minY, position.y)
    maxX = Math.max(maxX, position.x + size.width)
    maxY = Math.max(maxY, position.y + size.height)
  })
  return {
    minX: Number.isFinite(minX) ? minX : 0,
    minY: Number.isFinite(minY) ? minY : 0,
    maxX: Number.isFinite(maxX) ? maxX : 0,
    maxY: Number.isFinite(maxY) ? maxY : 0
  }
}

function anchorDelta(
  positions: Map<Oid, Point>,
  anchors: Oid[],
  anchorPositions: Map<Oid, Point>,
  relations: Relation[],
  selected: Set<Oid>
): Point {
  let totalWeight = 0
  let x = 0
  let y = 0
  relations.forEach((relation) => {
    const anchorId = selected.has(relation.from) ? relation.to : selected.has(relation.to) ? relation.from : undefined
    if (!anchorId || !anchors.includes(anchorId)) {
      return
    }
    const current = anchorPositions.get(anchorId)!
    const placed = positions.get(anchorId)
    if (!placed) {
      return
    }
    totalWeight += relation.weight
    x += (current.x - placed.x) * relation.weight
    y += (current.y - placed.y) * relation.weight
  })
  if (totalWeight === 0) {
    return { x: 0, y: 0 }
  }
  return { x: x / totalWeight, y: y / totalWeight }
}

function translate(positions: Map<Oid, Point>, ids: Oid[], delta: Point): void {
  ids.forEach((id) => {
    const position = positions.get(id)
    if (position) {
      position.x = Math.round(position.x + delta.x)
      position.y = Math.round(position.y + delta.y)
    }
  })
}

function boundsOrigin(positions: Map<Oid, Point>, ids: Oid[]): Point {
  let x = Infinity
  let y = Infinity
  ids.forEach((id) => {
    const position = positions.get(id)
    if (!position) {
      return
    }
    x = Math.min(x, position.x)
    y = Math.min(y, position.y)
  })
  return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 }
}

function boundsCenter(positions: Map<Oid, Point>, ids: Oid[], sizes: Map<Oid, NodeSize>): Point {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  ids.forEach((id) => {
    const position = positions.get(id)
    const size = sizes.get(id)
    if (!position || !size) {
      return
    }
    minX = Math.min(minX, position.x)
    minY = Math.min(minY, position.y)
    maxX = Math.max(maxX, position.x + size.width)
    maxY = Math.max(maxY, position.y + size.height)
  })
  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0 }
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
}

function avoidCollisions(positions: Map<Oid, Point>, ids: Oid[], sizes: Map<Oid, NodeSize>, obstacles: Obstacle[]): void {
  if (obstacles.length === 0) {
    return
  }
  ids.slice().sort().forEach((id) => {
    const position = positions.get(id)
    const size = sizes.get(id)
    if (!position || !size) {
      return
    }
    for (let iteration = 0; iteration < MAX_COLLISION_ITERATIONS; iteration += 1) {
      const hit = obstacles.find((obstacle) => overlaps(position, size, obstacle.position, obstacle.size))
      if (!hit) {
        return
      }
      const overlapX = Math.min(position.x + size.width + COLLISION_PADDING, hit.position.x + hit.size.width + COLLISION_PADDING)
        - Math.max(position.x - COLLISION_PADDING, hit.position.x - COLLISION_PADDING)
      const overlapY = Math.min(position.y + size.height + COLLISION_PADDING, hit.position.y + hit.size.height + COLLISION_PADDING)
        - Math.max(position.y - COLLISION_PADDING, hit.position.y - COLLISION_PADDING)
      if (overlapX <= overlapY) {
        position.x += position.x < hit.position.x ? -overlapX : overlapX
      } else {
        position.y += position.y < hit.position.y ? -overlapY : overlapY
      }
    }
  })
}

function overlaps(position: Point, size: NodeSize, other: Point, otherSize: NodeSize): boolean {
  return position.x - COLLISION_PADDING < other.x + otherSize.width + COLLISION_PADDING
    && position.x + size.width + COLLISION_PADDING > other.x - COLLISION_PADDING
    && position.y - COLLISION_PADDING < other.y + otherSize.height + COLLISION_PADDING
    && position.y + size.height + COLLISION_PADDING > other.y - COLLISION_PADDING
}
