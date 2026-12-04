import type { AiOperationKind } from '../types'

/**
 * 操作属性类型，用于同时驱动提示词、工具定义与校验契约。
 */
export type AiFieldType = 'string' | 'number' | 'boolean' | 'enum' | 'id' | 'idArray' | 'object' | 'objectArray'

export interface AiFieldSchema {
  type: AiFieldType
  required?: boolean
  enumValues?: readonly string[]
  itemFields?: Record<string, AiFieldSchema>
  description: string
}

export interface AiOperationDefinition {
  kind: AiOperationKind
  group: 'model' | 'layout'
  risk: 'low' | 'high'
  description: string
  fields: Record<string, AiFieldSchema>
}

const typeInput: AiFieldSchema = {
  type: 'object',
  required: false,
  description: 'Column type; logicalType is required. Optional length/precision/scale/unsigned.',
  itemFields: {
    logicalType: { type: 'enum', required: true, enumValues: ['tinyint', 'smallint', 'int', 'bigint', 'decimal', 'float', 'double', 'boolean', 'char', 'varchar', 'text', 'date', 'time', 'datetime', 'timestamp', 'json', 'blob', 'uuid', 'enum'], description: 'Cross-dialect logical type.' },
    length: { type: 'number', description: 'Length for varchar/char.' },
    precision: { type: 'number', description: 'Precision for decimal.' },
    scale: { type: 'number', description: 'Scale for decimal.' },
    unsigned: { type: 'boolean', description: 'Whether the integer is unsigned.' }
  }
}

const indexColumn: AiFieldSchema = {
  type: 'object',
  required: true,
  description: 'Index column; order is significant.',
  itemFields: {
    columnId: { type: 'id', required: true, description: 'Column ID within the table.' },
    direction: { type: 'enum', enumValues: ['ASC', 'DESC'], description: 'Sort direction, defaults to ASC.' }
  }
}

/**
 * 操作定义单一来源：提示词、function calling 工具与白名单均由此派生。
 */
export const AI_OPERATION_DEFINITIONS: Record<AiOperationKind, AiOperationDefinition> = {
  addTable: {
    kind: 'addTable', group: 'model', risk: 'low',
    description: 'Create a table, optionally with initial columns.',
    fields: {
      name: { type: 'string', required: true, description: 'Table name.' },
      schemaId: { type: 'id', required: true, description: 'Schema ID from the context schemas.' },
      comment: { type: 'string', description: 'Table comment.' },
      columns: { type: 'objectArray', description: 'Initial columns.', itemFields: {
        name: { type: 'string', required: true, description: 'Column name.' },
        type: { ...typeInput, required: true },
        nullable: { type: 'boolean', description: 'Whether null is allowed.' },
        comment: { type: 'string', description: 'Column comment.' }
      } }
    }
  },
  updateTable: {
    kind: 'updateTable', group: 'model', risk: 'low',
    description: 'Change a table name, comment, or owning schema.',
    fields: {
      tableId: { type: 'id', required: true, description: 'Target table ID.' },
      name: { type: 'string', description: 'New table name.' },
      comment: { type: 'string', description: 'New table comment.' },
      schemaId: { type: 'id', description: 'New schema ID.' }
    }
  },
  deleteTable: {
    kind: 'deleteTable', group: 'model', risk: 'high',
    description: 'Delete a table with its columns and constraints.',
    fields: { tableId: { type: 'id', required: true, description: 'Target table ID.' } }
  },
  addColumn: {
    kind: 'addColumn', group: 'model', risk: 'low',
    description: 'Add a column to a table.',
    fields: {
      tableId: { type: 'id', required: true, description: 'Target table ID.' },
      name: { type: 'string', required: true, description: 'Column name.' },
      type: { ...typeInput, required: true },
      nullable: { type: 'boolean', description: 'Whether null is allowed.' },
      autoIncrement: { type: 'boolean', description: 'Whether the column auto-increments.' },
      defaultValue: { type: 'string', description: 'Default value.' },
      comment: { type: 'string', description: 'Column comment.' }
    }
  },
  updateColumn: {
    kind: 'updateColumn', group: 'model', risk: 'low',
    description: 'Change an existing column name, type, or attributes.',
    fields: {
      tableId: { type: 'id', required: true, description: 'Owning table ID.' },
      columnId: { type: 'id', required: true, description: 'Column ID.' },
      name: { type: 'string', description: 'New column name.' },
      type: typeInput,
      nullable: { type: 'boolean', description: 'Whether null is allowed.' },
      autoIncrement: { type: 'boolean', description: 'Whether the column auto-increments.' },
      defaultValue: { type: 'string', description: 'Default value.' },
      comment: { type: 'string', description: 'Column comment.' }
    }
  },
  deleteColumn: {
    kind: 'deleteColumn', group: 'model', risk: 'high',
    description: 'Delete a column and clean up its primary key, index, and foreign key references.',
    fields: {
      tableId: { type: 'id', required: true, description: 'Owning table ID.' },
      columnId: { type: 'id', required: true, description: 'Column ID.' }
    }
  },
  addForeignKey: {
    kind: 'addForeignKey', group: 'model', risk: 'low',
    description: 'Add a foreign key; column mappings must correspond one-to-one in order.',
    fields: {
      name: { type: 'string', required: true, description: 'Foreign key name.' },
      sourceTableId: { type: 'id', required: true, description: 'Source table ID.' },
      targetTableId: { type: 'id', required: true, description: 'Target table ID.' },
      mappings: { type: 'objectArray', required: true, description: 'Column mappings.', itemFields: {
        sourceColumnId: { type: 'id', required: true, description: 'Source column ID.' },
        targetColumnId: { type: 'id', required: true, description: 'Target column ID.' }
      } },
      onDelete: { type: 'enum', enumValues: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION', 'SET DEFAULT'], description: 'Delete action, defaults to RESTRICT.' },
      onUpdate: { type: 'enum', enumValues: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION', 'SET DEFAULT'], description: 'Update action, defaults to RESTRICT.' }
    }
  },
  deleteForeignKey: {
    kind: 'deleteForeignKey', group: 'model', risk: 'high',
    description: 'Delete a foreign key.',
    fields: { foreignKeyId: { type: 'id', required: true, description: 'Foreign key ID.' } }
  },
  addIndex: {
    kind: 'addIndex', group: 'model', risk: 'low',
    description: 'Add an index; column order is significant.',
    fields: {
      tableId: { type: 'id', required: true, description: 'Target table ID.' },
      name: { type: 'string', required: true, description: 'Index name.' },
      unique: { type: 'boolean', description: 'Whether the index is unique.' },
      columns: { type: 'objectArray', required: true, description: 'Ordered index columns.', itemFields: indexColumn.itemFields! }
    }
  },
  setPrimaryKey: {
    kind: 'setPrimaryKey', group: 'model', risk: 'low',
    description: 'Set or replace a table primary key, including composite keys.',
    fields: {
      tableId: { type: 'id', required: true, description: 'Target table ID.' },
      columnIds: { type: 'idArray', required: true, description: 'Ordered primary key column IDs, all belonging to the table.' },
      name: { type: 'string', description: 'Primary key constraint name.' }
    }
  },
  deletePrimaryKey: {
    kind: 'deletePrimaryKey', group: 'model', risk: 'high',
    description: 'Delete a table primary key.',
    fields: { primaryKeyId: { type: 'id', required: true, description: 'Primary key ID.' } }
  },
  addUniqueConstraint: {
    kind: 'addUniqueConstraint', group: 'model', risk: 'low',
    description: 'Add a unique constraint, possibly composite.',
    fields: {
      tableId: { type: 'id', required: true, description: 'Target table ID.' },
      name: { type: 'string', required: true, description: 'Constraint name.' },
      columnIds: { type: 'idArray', required: true, description: 'Column IDs, all belonging to the table.' }
    }
  },
  updateUniqueConstraint: {
    kind: 'updateUniqueConstraint', group: 'model', risk: 'low',
    description: 'Change a unique constraint name or columns.',
    fields: {
      constraintId: { type: 'id', required: true, description: 'Constraint ID.' },
      name: { type: 'string', description: 'New name.' },
      columnIds: { type: 'idArray', description: 'New column IDs, all belonging to the table.' }
    }
  },
  deleteUniqueConstraint: {
    kind: 'deleteUniqueConstraint', group: 'model', risk: 'high',
    description: 'Delete a unique constraint.',
    fields: { constraintId: { type: 'id', required: true, description: 'Constraint ID.' } }
  },
  updateIndex: {
    kind: 'updateIndex', group: 'model', risk: 'low',
    description: 'Change an index name, uniqueness, or columns.',
    fields: {
      indexId: { type: 'id', required: true, description: 'Index ID.' },
      name: { type: 'string', description: 'New name.' },
      unique: { type: 'boolean', description: 'Whether the index is unique.' },
      columns: { type: 'objectArray', description: 'New ordered index columns.', itemFields: indexColumn.itemFields! }
    }
  },
  deleteIndex: {
    kind: 'deleteIndex', group: 'model', risk: 'high',
    description: 'Delete an index.',
    fields: { indexId: { type: 'id', required: true, description: 'Index ID.' } }
  },
  updateForeignKey: {
    kind: 'updateForeignKey', group: 'model', risk: 'low',
    description: 'Change a foreign key name, referential actions, or column mappings.',
    fields: {
      foreignKeyId: { type: 'id', required: true, description: 'Foreign key ID.' },
      name: { type: 'string', description: 'New name.' },
      onDelete: { type: 'enum', enumValues: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION', 'SET DEFAULT'], description: 'Delete action.' },
      onUpdate: { type: 'enum', enumValues: ['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION', 'SET DEFAULT'], description: 'Update action.' },
      mappings: { type: 'objectArray', description: 'New column mappings.', itemFields: {
        sourceColumnId: { type: 'id', required: true, description: 'Source column ID.' },
        targetColumnId: { type: 'id', required: true, description: 'Target column ID.' }
      } }
    }
  },
  addExistingTable: {
    kind: 'addExistingTable', group: 'layout', risk: 'low',
    description: 'Add an existing PDM table to the current ER diagram; never creates a duplicate table.',
    fields: {
      tableId: { type: 'id', required: true, description: 'Existing table ID from the context, including tables outside the current scope.' }
    }
  },
  autoLayout: {
    kind: 'autoLayout', group: 'layout', risk: 'low',
    description: 'Auto-arrange all table nodes in an ER diagram; only canvas positions change.',
    fields: { diagramId: { type: 'id', required: true, description: 'ER diagram ID.' } }
  },
  alignNodes: {
    kind: 'alignNodes', group: 'layout', risk: 'low',
    description: 'Align selected table nodes; only canvas positions change.',
    fields: {
      diagramId: { type: 'id', required: true, description: 'ER diagram ID.' },
      tableIds: { type: 'idArray', required: true, description: 'Table IDs.' },
      alignment: { type: 'enum', required: true, enumValues: ['left', 'center', 'right', 'top', 'middle', 'bottom'], description: 'Alignment mode.' }
    }
  },
  distributeNodes: {
    kind: 'distributeNodes', group: 'layout', risk: 'low',
    description: 'Evenly distribute selected table nodes; only canvas positions change.',
    fields: {
      diagramId: { type: 'id', required: true, description: 'ER diagram ID.' },
      tableIds: { type: 'idArray', required: true, description: 'Table IDs (at least three).' },
      axis: { type: 'enum', required: true, enumValues: ['x', 'y'], description: 'Distribution axis.' }
    }
  }
}

/**
 * 操作白名单由定义派生，新增操作只需维护上方定义与校验/应用两侧。
 */
export const AI_OPERATION_KINDS = Object.keys(AI_OPERATION_DEFINITIONS) as AiOperationKind[]

export function getOperationDefinition(kind: AiOperationKind): AiOperationDefinition {
  return AI_OPERATION_DEFINITIONS[kind]
}
