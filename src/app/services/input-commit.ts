export interface DebouncedCommit<T> {
  (value: T): void
  flush(): void
  cancel(): void
}

/**
 * 延迟提交，避免每次按键都写入历史或项目文件。
 */
export function createDebouncedCommit<T>(delayMs: number, commit: (value: T) => void): DebouncedCommit<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: { value: T } | null = null
  const flush = (): void => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (pending) {
      const value = pending.value
      pending = null
      commit(value)
    }
  }
  const debounced = ((value: T): void => {
    pending = { value }
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(flush, delayMs)
  }) as DebouncedCommit<T>
  debounced.flush = flush
  debounced.cancel = (): void => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    pending = null
  }
  return debounced
}
