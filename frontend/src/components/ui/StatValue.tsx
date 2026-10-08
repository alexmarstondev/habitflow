import type { ReactNode } from 'react'
import { isEmptyStat, NO_DATA } from './statValue.helpers'

/** Renders a stat value, or an honest muted empty state when there is none. */
export function StatValue({ value, empty = NO_DATA }: { value: ReactNode; empty?: ReactNode }) {
  return isEmptyStat(value) ? <span className="stat-empty">{empty}</span> : <>{value}</>
}