export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') {
    return false
  }
  const platform = `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`
  return /mac|iphone|ipad|ipod/i.test(platform)
}

export function modifierLabel(): string {
  return isMacPlatform() ? '⌘' : 'Ctrl'
}

export function formatShortcut(key: string, shift = false, withModifier = true): string {
  if (key === 'Delete') {
    return 'Delete'
  }
  const shiftPart = shift ? (isMacPlatform() ? '⇧' : 'Shift+') : ''
  if (!withModifier) {
    return `${shiftPart}${key}`
  }
  const modifier = modifierLabel()
  const separator = isMacPlatform() ? '' : '+'
  return `${modifier}${separator}${shiftPart}${key}`
}

export function matchesShortcut(event: KeyboardEvent, key: string, shift = false, withModifier = true): boolean {
  if (isEditableTarget(event.target)) {
    return false
  }
  const modifier = isMacPlatform() ? event.metaKey : event.ctrlKey
  if (key === 'Delete') {
    return event.key === 'Delete' && !modifier && !event.shiftKey
  }
  const expectedKey = event.key.length === 1 ? event.key.toUpperCase() : event.key
  const targetKey = key.length === 1 ? key.toUpperCase() : key
  const symbolicKey = key === '+' || key === '-'
  const shiftMatches = symbolicKey || event.shiftKey === shift
  const modifierMatches = withModifier ? modifier : !modifier && !(isMacPlatform() ? event.ctrlKey : event.metaKey)
  return modifierMatches && !event.altKey && shiftMatches && expectedKey === targetKey
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false
  }
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || target.isContentEditable
}
