export interface LoadingController {
  start(key: string): void
  stop(key: string): void
  isLoading(key: string): boolean
}

export function createLoadingController(onChange: (key: string, loading: boolean) => void): LoadingController {
  const states = new Map<string, boolean>()
  return {
    start(key): void {
      states.set(key, true)
      onChange(key, true)
    },
    stop(key): void {
      states.set(key, false)
      onChange(key, false)
    },
    isLoading(key): boolean {
      return states.get(key) === true
    }
  }
}

export async function withLoading<T>(
  controller: LoadingController,
  key: string,
  task: () => Promise<T> | T
): Promise<T> {
  controller.start(key)
  try {
    return await task()
  } finally {
    controller.stop(key)
  }
}
