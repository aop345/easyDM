import type { Diagram, Oid, ValidationIssue } from '../../model/types'
import type { SelectionState } from '../types'

export type LocateResultKind = 'located' | 'switch-required' | 'not-found'

export interface LocateResult {
  kind: LocateResultKind
  message: string
  candidateDiagramIds: Oid[]
  selection?: SelectionState
  issue?: ValidationIssue
}

function buildResult(
  kind: LocateResultKind,
  message: string,
  candidateDiagramIds: Oid[] = [],
  selection?: SelectionState,
  issue?: ValidationIssue
): LocateResult {
  return { kind, message, candidateDiagramIds, selection, issue }
}

export class LocatorService {
  private getDiagrams: () => Diagram[]

  constructor(getDiagrams: () => Diagram[]) {
    this.getDiagrams = getDiagrams
  }

  locateTable(activeDiagramId: Oid | null, tableId: Oid, issue?: ValidationIssue): LocateResult {
    const diagrams = this.getDiagrams()
    const tableExists = diagrams.some((diagram) => diagram.tableIds.includes(tableId))
    if (!tableExists) {
      return buildResult('not-found', `表 ${tableId} 不在任何 ER 图中，请先将表加入当前图。`, [], undefined, issue)
    }
    if (activeDiagramId && diagrams.some((diagram) => diagram.id === activeDiagramId && diagram.tableIds.includes(tableId))) {
      return buildResult('located', '表已定位到当前 ER 图。', [activeDiagramId], { kind: 'table', tableId }, issue)
    }
    const candidates = diagrams.filter((diagram) => diagram.tableIds.includes(tableId)).map((diagram) => diagram.id)
    return buildResult('switch-required', '该表不在当前 ER 图中，请切换到包含它的图，或将其加入当前图。', candidates, undefined, issue)
  }

  locateColumn(activeDiagramId: Oid | null, tableId: Oid, columnId: Oid, issue?: ValidationIssue): LocateResult {
    const tableResult = this.locateTable(activeDiagramId, tableId, issue)
    if (tableResult.kind !== 'located') {
      return tableResult
    }
    return buildResult('located', '字段已定位到当前 ER 图。', [activeDiagramId as Oid], { kind: 'column', tableId, columnId }, issue)
  }

  locateRelationship(activeDiagramId: Oid | null, foreignKeyId: Oid, sourceTableId: Oid, issue?: ValidationIssue): LocateResult {
    const tableResult = this.locateTable(activeDiagramId, sourceTableId, issue)
    if (tableResult.kind !== 'located') {
      return tableResult
    }
    return buildResult('located', '关系已定位到当前 ER 图。', [activeDiagramId as Oid], { kind: 'relationship', foreignKeyId }, issue)
  }

  locateIssue(activeDiagramId: Oid | null, issue: ValidationIssue, tableId: Oid, columnId?: Oid): LocateResult {
    if (columnId) {
      return this.locateColumn(activeDiagramId, tableId, columnId, issue)
    }
    return this.locateTable(activeDiagramId, tableId, issue)
  }
}
