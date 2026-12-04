import type { Oid, ValidationObjectType } from '../../model/types'

export interface AppError {
  reason: string
  location: string
  suggestion: string
  code?: string
  objectId?: Oid
  objectType?: ValidationObjectType
  path?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function normalizeError(error: unknown, fallbackLocation = '应用'): AppError {
  if (isRecord(error) && typeof error.reason === 'string') {
    return {
      reason: error.reason,
      location: typeof error.location === 'string' ? error.location : fallbackLocation,
      suggestion: typeof error.suggestion === 'string' ? error.suggestion : '请检查输入后重试。',
      code: typeof error.code === 'string' ? error.code : undefined,
      objectId: typeof error.objectId === 'string' ? error.objectId : undefined,
      objectType: typeof error.objectType === 'string' ? error.objectType as ValidationObjectType : undefined,
      path: typeof error.path === 'string' ? error.path : undefined
    }
  }
  if (isRecord(error) && typeof error.level === 'string' && typeof error.message === 'string') {
    return {
      reason: error.message,
      location: typeof error.path === 'string' ? error.path : fallbackLocation,
      suggestion: '请定位到对应对象并检查字段映射、类型或引用完整性。',
      code: typeof error.code === 'string' ? error.code : undefined,
      objectId: typeof error.objectId === 'string' ? error.objectId : undefined,
      objectType: typeof error.objectType === 'string' ? error.objectType as ValidationObjectType : undefined,
      path: typeof error.path === 'string' ? error.path : undefined
    }
  }
  const reason = error instanceof Error ? error.message : String(error)
  return {
    reason,
    location: fallbackLocation,
    suggestion: '请检查当前操作上下文；如问题持续，请查看操作日志。',
    code: 'UNKNOWN_ERROR'
  }
}

export class ErrorService {
  normalize(error: unknown, fallbackLocation?: string): AppError {
    return normalizeError(error, fallbackLocation)
  }
}
