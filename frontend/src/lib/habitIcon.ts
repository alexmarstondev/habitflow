import { createElement } from 'react'
import { ICON_MAP } from './habitIcons'

export function renderHabitIcon(name: string | undefined, size = 20, color?: string) {
  const Icon = ICON_MAP[name || ''] ?? ICON_MAP['sun']!
  return createElement(Icon, { size, strokeWidth: 2, ...(color ? { style: { color } } : {}) })
}