import type { ReactNode } from 'react'

/**
 * A dash in a bold metric slot is indistinguishable from a failed render — the
 * user cannot tell "no data yet" from "this is broken". So absence gets a name.
 */
export const NO_DATA = 'بدون داده'

export function isEmptyStat(value: ReactNode): boolean {
  if (value == null || value === false || value === '') return true
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '—' || text === '–' || text === '-'
}