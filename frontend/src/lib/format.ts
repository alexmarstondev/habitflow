/**
 * Shared display formatters (Phase 34).
 *
 * Every screen formatted numbers and percentages on its own, which is how the
 * app ended up with six different habit-completion formulas (only one of which
 * clamped) and mixed Latin/Persian digits between pages. These helpers are the
 * single place that decides those rules.
 */

const FA = 'fa-IR'
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'

/** Latin digits to Persian digits, for display only. */
export function toFaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)])
}

/** Persian/Arabic-Indic digits (and `٫`) back to ASCII, for parsing typed input. */
export function parseFaDigits(value: string): string {
  return String(value)
    .replace(/[۰-۹]/g, (digit) => String(FA_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/٫/g, '.')
}

/** Thousands-separated number in Persian digits. */
export function formatNumber(value: number, locale = FA): string {
  if (!Number.isFinite(value)) return '—'
  return value.toLocaleString(locale)
}

/** Metric readout rounded to one decimal, in Persian digits: 4.57 -> ۴٫۶, 4 -> ۴. */
export function toFaDecimal(value: number, digits = 1): string {
  return toFaDigits(Number(value.toFixed(digits)))
}

/**
 * Percentage from a ratio, clamped to 0–100.
 * Use this for every "x of y done" figure so no screen can exceed 100%.
 *
 * A zero or non-numeric denominator must never turn recorded work into 0%:
 * if the numerator already shows progress, the denominator is stale or has not
 * loaded yet, and the figure renders as complete rather than empty.
 */
export function percentOf(part: number, total: number): number {
  const value = Number.isFinite(part) && part > 0 ? part : 0
  const limit = Number.isFinite(total) ? total : 0
  if (limit <= 0) return value > 0 ? 100 : 0
  return clampPercent((value / limit) * 100)
}

/** Percentage already expressed 0–100, clamped for rendering. */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

/** Percent sign in Persian style, matching the existing `٪` usage. */
export function formatPercent(value: number): string {
  return `${toFaDigits(clampPercent(value))}٪`
}

/** Compact metric for large counts: 1200 -> ۱٫۲ هزار */
export function formatCompact(value: number, locale = FA): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) < 1000) return value.toLocaleString(locale)
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

/** Minutes -> `۱:۰۵:۳۰` / `۵:۳۰`, with Persian digits. */
export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '۰:۰۰'
  const s = Math.floor(totalSeconds % 60)
  const m = Math.floor((totalSeconds / 60) % 60)
  const h = Math.floor(totalSeconds / 3600)
  const pad = (n: number) => String(n).padStart(2, '0')
  const body = h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
  return body.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])
}

/** Parse a `YYYY-MM-DD` day key at local noon — immune to timezone day-shifts. */
export function parseDay(day: string): Date {
  return new Date(`${day}T12:00:00`)
}

/** Fa-IR short date (`۱۵ مهر`) for a `YYYY-MM-DD` key, for chart axes. */
export function shortDate(value: string): string {
  return new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric' }).format(new Date(`${value}T00:00:00`))
}

/** `YYYY-MM-DD` day key for a date, as stored across the app. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Minutes a focus session ran: measured seconds win over the stored estimate. */
export function focusMinutes(session: {
  actual_seconds?: number | null
  focus_seconds?: number | null
  minutes: number
}): number {
  if (session.actual_seconds != null) return session.actual_seconds / 60
  if (session.focus_seconds != null) return session.focus_seconds / 60
  return session.minutes
}
