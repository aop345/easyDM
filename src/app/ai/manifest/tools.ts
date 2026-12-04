import { AI_OPERATION_DEFINITIONS } from './operations'
import type { AiFieldSchema, AiOperationDefinition } from './operations'

/**
 * JSON Schema 由操作定义派生，供 function calling 模型直接使用。
 */
interface JsonSchema {
  type?: string
  description?: string
  enum?: string[]
  items?: JsonSchema
  oneOf?: JsonSchema[]
  properties?: Record<string, JsonSchema>
  required?: string[]
  additionalProperties?: boolean
}

function fieldSchema(field: AiFieldSchema): JsonSchema {
  if (field.type === 'enum') {
    return { type: 'string', enum: [...(field.enumValues ?? [])], description: field.description }
  }
  if (field.type === 'object') {
    const properties = Object.fromEntries(Object.entries(field.itemFields ?? {}).map(([key, value]) => [key, fieldSchema(value)]))
    return { type: 'object', properties, required: requiredOf(field.itemFields ?? {}), additionalProperties: false, description: field.description }
  }
  if (field.type === 'objectArray') {
    const properties = Object.fromEntries(Object.entries(field.itemFields ?? {}).map(([key, value]) => [key, fieldSchema(value)]))
    return { type: 'array', items: { type: 'object', properties, required: requiredOf(field.itemFields ?? {}), additionalProperties: false }, description: field.description }
  }
  if (field.type === 'idArray') {
    return { type: 'array', items: { type: 'string' }, description: field.description }
  }
  return { type: field.type === 'number' ? 'number' : 'string', description: field.description }
}

function requiredOf(fields: Record<string, AiFieldSchema>): string[] {
  return Object.entries(fields).filter(([, field]) => field.required).map(([key]) => key)
}

function operationSchema(definition: AiOperationDefinition): JsonSchema {
  const properties: Record<string, JsonSchema> = {
    kind: { type: 'string', enum: [definition.kind] }
  }
  Object.entries(definition.fields).forEach(([key, field]) => {
    properties[key] = fieldSchema(field)
  })
  return { type: 'object', properties, required: ['kind', ...requiredOf(definition.fields)], additionalProperties: false, description: definition.description }
}

export interface AiToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: JsonSchema
  }
}

/**
 * 单一工具承载全部操作，避免多工具调用的顺序与原子性问题。
 */
export function buildAiTools(): AiToolDefinition[] {
  const operationSchemas = Object.values(AI_OPERATION_DEFINITIONS).map(operationSchema)
  return [{
    type: 'function',
    function: {
      name: 'submit_easydm_proposal',
      description: 'Submit a structured easyDM PDM proposal. Use mode propose for model/layout changes, or answer/review/explain for text replies.',
      parameters: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['propose', 'answer', 'review', 'explain'] },
          summary: { type: 'string' },
          answer: { type: 'string' },
          operations: { type: 'array', items: { oneOf: operationSchemas } }
        },
        required: ['mode', 'summary', 'operations'],
        additionalProperties: false
      }
    }
  }]
}
