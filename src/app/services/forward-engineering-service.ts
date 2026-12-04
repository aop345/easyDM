import { createDdlGenerationIssueReport, generateDDL } from '../../model/ddl'
import type { DdlGenerationOptions, DdlGenerationResult } from '../../model/ddl'
import { validateModel } from '../../model/validation'
import type { Model, ValidationIssue } from '../../model/types'
import type { useOperationLogStore } from '../stores/operationLog'

export interface ForwardEngineeringResult {
  success: boolean
  result?: DdlGenerationResult
  issues: ValidationIssue[]
  message?: string
}

/**
 * 只读 PDM，仅产出 SQL 与警告，不执行语句。
 */
export function generateForwardEngineering(
  model: Model,
  options: DdlGenerationOptions,
  operationLog: ReturnType<typeof useOperationLogStore>
): ForwardEngineeringResult {
  const report = validateModel(model)
  const { blocking } = createDdlGenerationIssueReport(report.issues)
  if (blocking.length > 0) {
    const message = `模型存在 ${blocking.length} 个阻断性错误，已阻止生成 SQL。请先处理校验问题。`
    operationLog.appendMessage('engineering', 'forwardEngineering', '正向工程 SQL 生成', message, false)
    return { success: false, issues: report.issues, message }
  }
  try {
    const result = generateDDL(model, options)
    operationLog.appendMessage('engineering', 'forwardEngineering', '正向工程 SQL 生成', `已为 ${result.dialectId} 生成 ${result.orderedTableIds.length} 张表的 DDL；仅预览与导出，未执行 SQL。`)
    return { success: true, result, issues: report.issues }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'DDL 生成失败，请检查模型配置。'
    operationLog.appendMessage('engineering', 'forwardEngineering', '正向工程 SQL 生成', `生成失败：${message}`, false)
    return { success: false, issues: report.issues, message }
  }
}
