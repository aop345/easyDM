import { deriveDiagramEdges } from '../../model/diagram'
import type { Diagram, Model, Oid } from '../../model/types'
import type { RelationshipEdgeData } from './types'

export interface RenderEdge {
  id: Oid
  source: Oid
  target: Oid
  sourceHandle?: Oid
  targetHandle?: Oid
  type: 'relationship'
  data: RelationshipEdgeData
  selected: boolean
}

/**
 * 连线按被引用表到引用表绘制，与 LR 布局方向一致；同一表对的多条线错开显示。
 */
export function buildRenderEdges(model: Model, diagram: Diagram, selectedForeignKeyId?: Oid): RenderEdge[] {
  const derived = deriveDiagramEdges(model, diagram)
  const pairKey = (sourceId: Oid, targetId: Oid) => `${sourceId}->${targetId}`
  const pairCounts = new Map<string, number>()
  derived.forEach((edge) => {
    const key = pairKey(edge.sourceTableId, edge.targetTableId)
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1)
  })
  const pairIndexes = new Map<string, number>()
  return derived.map((edge) => {
    const key = pairKey(edge.sourceTableId, edge.targetTableId)
    const index = pairIndexes.get(key) ?? 0
    pairIndexes.set(key, index + 1)
    const count = pairCounts.get(key) ?? 1
    const parentTable = model.tables.find((table) => table.id === edge.targetTableId)
    const childTable = model.tables.find((table) => table.id === edge.sourceTableId)
    const data: RelationshipEdgeData = {
      foreignKeyId: edge.id,
      name: edge.name,
      cardinality: edge.cardinality,
      sourceTableName: parentTable?.name ?? '',
      targetTableName: childTable?.name ?? '',
      edgeOffset: (index - (count - 1) / 2) * 24
    }
    return {
      id: edge.foreignKeyId,
      source: edge.targetTableId,
      target: edge.sourceTableId,
      sourceHandle: edge.columnMappings[0]?.targetColumnId,
      targetHandle: edge.columnMappings[0]?.sourceColumnId,
      type: 'relationship',
      data,
      selected: selectedForeignKeyId === edge.foreignKeyId
    }
  })
}
