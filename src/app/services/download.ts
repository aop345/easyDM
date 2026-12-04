export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

export function fileTimestamp(): string {
  const now = new Date()
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

export function projectBaseName(currentPath: string | null, fallback: string): string {
  if (!currentPath) {
    return fallback
  }
  const name = currentPath.replace(/\\/g, '/').split('/').pop() ?? fallback
  return name.replace(/\.[^.]+$/, '')
}
