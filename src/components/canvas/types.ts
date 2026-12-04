import type { DiagramDisplaySettings, Oid } from '../../model/types'

export interface TableFieldView {
  id: Oid
  name: string
  typeText: string
  primary: boolean
  foreign: boolean
  unique: boolean
  nullable: boolean
  comment: string
}

export interface TableNodeData {
  tableId: Oid
  tableName: string
  tableDisplayName?: string
  tableComment: string
  color: string
  fields: TableFieldView[]
  expanded: boolean
  visibleFieldLimit: number
  displaySettings: DiagramDisplaySettings
}

export interface RelationshipEdgeData {
  foreignKeyId: Oid
  name: string
  cardinality: string
  sourceTableName: string
  targetTableName: string
  edgeOffset: number
}
