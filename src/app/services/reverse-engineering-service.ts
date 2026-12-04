import { DEFAULT_DIALECT_ID } from '../../model/constants'
import { getDatabaseDialect } from '../../model/dialects/registry'
import { serializePdmDocument } from '../../model/project-file'
import { buildImportedProject, getInspector } from '../../model/reverse-engineering'
import type { DatabaseConnectionConfig, DatabaseTestResult, ImportedProjectResult, SchemaInspectionResult, SchemaMetadata } from '../../model/reverse-engineering'
import { validateModel } from '../../model/validation'
import type { DatabaseDialectId, PdmProjectDocument, ValidationIssue } from '../../model/types'
import type { useOperationLogStore } from '../stores/operationLog'

export interface ReverseImportPreview {
  success: boolean
  document?: PdmProjectDocument
  result?: ImportedProjectResult
  issues: ValidationIssue[]
  message?: string
}

function resolveDialectId(config: DatabaseConnectionConfig): DatabaseDialectId {
  return config.dialectId ?? DEFAULT_DIALECT_ID[config.databaseType]
}

export async function testDatabaseConnection(
  config: DatabaseConnectionConfig,
  password: string
): Promise<DatabaseTestResult> {
  return getInspector(resolveDialectId(config)).testConnection(config, password)
}

export async function inspectDatabaseSchema(
  config: DatabaseConnectionConfig,
  password: string
): Promise<SchemaInspectionResult> {
  return getInspector(resolveDialectId(config)).inspectSchema(config, password)
}

/**
 * 仅保留用户选中的表，未选中项不进入导入预览。
 */
export function selectSchemas(inspection: SchemaInspectionResult, selected: Record<string, string[]>): SchemaMetadata[] {
  return inspection.schemas
    .map((schema) => ({
      name: schema.name,
      tables: schema.tables.filter((table) => (selected[schema.name] ?? []).includes(table.name))
    }))
    .filter((schema) => schema.tables.length > 0)
}

export function buildReverseImportPreview(
  inspection: SchemaInspectionResult,
  selected: Record<string, string[]>,
  modelName: string,
  dialectId: DatabaseDialectId,
  operationLog: ReturnType<typeof useOperationLogStore>
): ReverseImportPreview {
  const schemas = selectSchemas(inspection, selected)
  if (schemas.length === 0) {
    const message = '请至少选择一张表后再生成导入预览。'
    operationLog.appendMessage('engineering', 'reverseEngineering', '逆向工程导入预览', message, false)
    return { success: false, issues: [], message }
  }
  const dialect = getDatabaseDialect(dialectId)
  const result = buildImportedProject({
    modelName,
    databaseType: dialect.family,
    dialectId,
    schemas,
    warnings: inspection.warnings,
    unsupportedFeatures: inspection.unsupportedFeatures
  })
  const report = validateModel(result.document.model)
  if (!report.valid) {
    const message = `导入生成的 PDM 存在 ${report.errorCount} 个阻断性错误，已阻止保存。`
    operationLog.appendMessage('engineering', 'reverseEngineering', '逆向工程导入预览', message, false)
    return { success: false, result, issues: report.issues, message }
  }
  operationLog.appendMessage('engineering', 'reverseEngineering', '逆向工程导入预览', `已预览 ${result.stats.tables} 张表、${result.stats.columns} 个字段，校验通过。`)
  return { success: true, document: result.document, result, issues: report.issues }
}

export function saveImportedProject(
  preview: ReverseImportPreview,
  fileName: string,
  operationLog: ReturnType<typeof useOperationLogStore>
): { success: boolean; message: string } {
  if (!preview.success || !preview.document) {
    return { success: false, message: preview.message ?? '导入预览未通过校验，未写入项目文件。' }
  }
  try {
    const text = serializePdmDocument(preview.document)
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName.endsWith('.pdmx') ? fileName : `${fileName}.pdmx`
    anchor.click()
    URL.revokeObjectURL(url)
    const message = `已保存新项目文件 ${anchor.download}，未覆盖当前项目。`
    operationLog.appendMessage('engineering', 'reverseEngineering', '逆向工程保存', message)
    return { success: true, message }
  } catch (error) {
    const message = error instanceof Error ? `保存失败：${error.message}，未产生项目文件。` : '保存失败，未产生项目文件。'
    operationLog.appendMessage('engineering', 'reverseEngineering', '逆向工程保存', message, false)
    return { success: false, message }
  }
}
