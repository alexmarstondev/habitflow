import { Apple, Focus, ListChecks, Target, Trophy, Users, type LucideIcon } from 'lucide-react'
import type { ActivityEvent } from '../api'
import { PERSIAN_LATN, toFaDigits } from './format'

/** Shared event vocabulary — Activity (Section 9.2) and Calendar detail (Section 9.13). */
export const EVENT_ICONS: Record<ActivityEvent['type'], LucideIcon> = {
  focus: Focus, habit: Target, checklist: ListChecks, calorie: Apple,
  achievement: Trophy, challenge: Target, group: Users,
}
export const EVENT_TONES: Record<string, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'> = {
  completed: 'success', done: 'success', active: 'accent', running: 'accent',
  abandoned: 'warning', failed: 'danger', cancelled: 'danger', pending: 'warning',
}
export const EVENT_STATUS_FA: Record<string, string> = {
  completed: 'تکمیل‌شده', done: 'انجام شد', active: 'فعال', running: 'در جریان',
  abandoned: 'رها شد', failed: 'ناموفق', cancelled: 'لغو شد', pending: 'در انتظار',
}
export const EVENT_LABELS: Record<ActivityEvent['type'], string> = {
  focus: 'فوکوس', habit: 'عادت', checklist: 'چک‌لیست',
  calorie: 'کالری', achievement: 'دستاورد', challenge: 'چالش', group: 'گروه',
}

export function eventTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(PERSIAN_LATN, { dateStyle: 'medium', timeStyle: 'short' })
}

/** Relative timestamp with an absolute one available for screen readers. */
export function relativeTime(value: string, nowMs: number = Date.now()): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const diffMin = Math.round((nowMs - date.getTime()) / 60000)
  if (diffMin < 1) return 'همین حالا'
  if (diffMin < 60) return `${toFaDigits(diffMin)} دقیقه پیش`
  if (diffMin < 60 * 24) return `${toFaDigits(Math.round(diffMin / 60))} ساعت پیش`
  if (diffMin < 60 * 24 * 2) return 'دیروز'
  if (diffMin < 60 * 24 * 30) return `${toFaDigits(Math.round(diffMin / (60 * 24)))} روز پیش`
  return eventTime(value)
}
