import type { Oid, ReferentialAction, SortDirection } from '../../model/types'
import type { NodeAlignment, NodeDistributeAxis } from '../../model/diagram'

export type AiOperationKind =
  | 'addTable'
  | 'addExistingTable'
  | 'updateTable'
  | 'deleteTable'
  | 'addColumn'
  | 'updateColumn'
  | 'deleteColumn'
  | 'addForeignKey'
  | 'deleteForeignKey'
  | 'addIndex'
  | 'setPrimaryKey'
  | 'deletePrimaryKey'
  | 'addUniqueConstraint'
  | 'updateUniqueConstraint'
  | 'deleteUniqueConstraint'
  | 'updateIndex'
  | 'deleteIndex'
  | 'updateForeignKey'
  | 'autoLayout'
  | 'alignNodes'
  | 'distributeNodes'

export interface AiTypeInput {
  logicalType: string
  length?: number
  precision?: number
  scale?: number
  unsigned?: boolean
}

export interface AiAddTableOperation {
  kind: 'addTable'
  tableId: Oid
  name: string
  schemaId: Oid
  comment?: string
  tableType?: string
  columns?: Array<{ columnId: Oid; name: string; type: AiTypeInput; nullable?: boolean; comment?: string }>
}

export interface AiAddExistingTableOperation {
  kind: 'addExistingTable'
  tableId: Oid
}

export interface AiUpdateTableOperation {
  kind: 'updateTable'
  tableId: Oid
  name?: string
  comment?: string
  schemaId?: Oid
  tableType?: string
}

export interface AiDeleteTableOperation {
  kind: 'deleteTable'
  tableId: Oid
}

export interface AiAddColumnOperation {
  kind: 'addColumn'
  tableId: Oid
  columnId: Oid
  name: string
  type: AiTypeInput
  nullable?: boolean
  autoIncrement?: boolean
  defaultValue?: string | null
  comment?: string
}

export interface AiUpdateColumnOperation {
  kind: 'updateColumn'
  tableId: Oid
  columnId: Oid
  name?: string
  type?: AiTypeInput
  nullable?: boolean
  autoIncrement?: boolean
  defaultValue?: string | null
  comment?: string
}

export interface AiDeleteColumnOperation {
  kind: 'deleteColumn'
  tableId: Oid
  columnId: Oid
}

export interface AiAddForeignKeyOperation {
  kind: 'addForeignKey'
  foreignKeyId: Oid
  name: string
  sourceTableId: Oid
  targetTableId: Oid
  mappings: Array<{ sourceColumnId: Oid; targetColumnId: Oid }>
  onDelete?: ReferentialAction
  onUpdate?: ReferentialAction
}

export interface AiDeleteForeignKeyOperation {
  kind: 'deleteForeignKey'
  foreignKeyId: Oid
}

export interface AiAddIndexOperation {
  kind: 'addIndex'
  indexId: Oid
  tableId: Oid
  name: string
  unique?: boolean
  columns: Array<{ columnId: Oid; direction?: SortDirection }>
}

export interface AiSetPrimaryKeyOperation {
  kind: 'setPrimaryKey'
  primaryKeyId: Oid
  tableId: Oid
  columnIds: Oid[]
  name?: string
}

export interface AiDeletePrimaryKeyOperation {
  kind: 'deletePrimaryKey'
  primaryKeyId: Oid
}

export interface AiAddUniqueConstraintOperation {
  kind: 'addUniqueConstraint'
  constraintId: Oid
  tableId: Oid
  name: string
  columnIds: Oid[]
}

export interface AiUpdateUniqueConstraintOperation {
  kind: 'updateUniqueConstraint'
  constraintId: Oid
  name?: string
  columnIds?: Oid[]
}

export interface AiDeleteUniqueConstraintOperation {
  kind: 'deleteUniqueConstraint'
  constraintId: Oid
}

export interface AiUpdateIndexOperation {
  kind: 'updateIndex'
  indexId: Oid
  name?: string
  unique?: boolean
  columns?: Array<{ columnId: Oid; direction?: SortDirection }>
}

export interface AiDeleteIndexOperation {
  kind: 'deleteIndex'
  indexId: Oid
}

export interface AiUpdateForeignKeyOperation {
  kind: 'updateForeignKey'
  foreignKeyId: Oid
  name?: string
  onDelete?: ReferentialAction
  onUpdate?: ReferentialAction
  mappings?: Array<{ sourceColumnId: Oid; targetColumnId: Oid }>
}

export interface AiAutoLayoutOperation {
  kind: 'autoLayout'
  diagramId: Oid
}

export interface AiAlignNodesOperation {
  kind: 'alignNodes'
  diagramId: Oid
  tableIds: Oid[]
  alignment: NodeAlignment
}

export interface AiDistributeNodesOperation {
  kind: 'distributeNodes'
  diagramId: Oid
  tableIds: Oid[]
  axis: NodeDistributeAxis
}

export type AiOperation =
  | AiAddTableOperation
  | AiAddExistingTableOperation
  | AiUpdateTableOperation
  | AiDeleteTableOperation
  | AiAddColumnOperation
  | AiUpdateColumnOperation
  | AiDeleteColumnOperation
  | AiAddForeignKeyOperation
  | AiDeleteForeignKeyOperation
  | AiAddIndexOperation
  | AiSetPrimaryKeyOperation
  | AiDeletePrimaryKeyOperation
  | AiAddUniqueConstraintOperation
  | AiUpdateUniqueConstraintOperation
  | AiDeleteUniqueConstraintOperation
  | AiUpdateIndexOperation
  | AiDeleteIndexOperation
  | AiUpdateForeignKeyOperation
  | AiAutoLayoutOperation
  | AiAlignNodesOperation
  | AiDistributeNodesOperation

/**
 * 响应模式：写模式产出 operations 走 Diff；读模式只产出 answer 文本。
 */
export type AiResponseMode = 'propose' | 'answer' | 'review' | 'explain'

export interface AiProposal {
  mode: AiResponseMode
  summary: string
  operations: AiOperation[]
  answer?: string
}

export interface AiIssue {
  level: 'error' | 'warning'
  code: string
  message: string
  objectId?: Oid
}

export type AiContextScope = 'currentTable' | 'currentDiagram' | 'project'

export interface AiChatMessage {
  role: 'user' | 'assistant'
  content: string
}
