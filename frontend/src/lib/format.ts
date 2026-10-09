/**
 * Shared display formatters (Phase 34).
 *
 * Every screen formatted numbers and percentages on its own, which is how the
 * app ended up with six different habit-completion formulas (only one of which
 * clamped) and mixed Latin/Persian digits between pages. These helpers are the
 * single place that decides those rules.
 */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const EN = 'en-US'
// Persian calendar and month names, Latin digits. The app borrows Persian
// *words* and the Persian calendar, never Persian numerals.
const FA_LATN = 'fa-IR-u-nu-latn'

/** Persian calendar and month names with Latin digits — use for every `Intl` call. */
export const PERSIAN_LATN = FA_LATN

/**
 * Persian/Arabic-Indic digits (and `٫`) back to ASCII.
 *
 * Parsing stays deliberately tolerant: users can still type Persian numerals,
 * and older stored strings may contain them.
 */
export function parseDigits(value: string): string {
  return String(value)
    .replace(/[۰-۹]/g, (digit) => String(FA_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/٫/g, '.')
}

/**
 * Normalises a value for display in Latin digits.
 *
 * Numbers are English across the whole app. The old Persian-Indic rendering was
 * not just inconsistent — mixing a Latin `0` with a Persian `۰` put the two in
 * different bidi runs, so symbols like `٪` and `/` flipped sides mid-number and
 * read as `٪۰`. Latin digits keep every figure a single left-to-right run.
 */
export function toDigits(value: string | number): string {
  return parseDigits(String(value))
}

/** @deprecated Use {@link toDigits}. Alias kept so existing call sites work. */
export const toFaDigits = toDigits

/** @deprecated Use {@link parseDigits}. */
export const parseFaDigits = parseDigits

/** Thousands-separated number in Latin digits. */
export function formatNumber(value: number, locale = EN): string {
  if (!Number.isFinite(value)) return '—'
  return value.toLocaleString(locale)
}

/** Metric readout rounded to one decimal: 4.57 -> 4.6, 4 -> 4 */
export function toDecimal(value: number, digits = 1): string {
  return toDigits(Number(value.toFixed(digits)))
}

/** @deprecated Use {@link toDecimal}. */
export const toFaDecimal = toDecimal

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

/**
 * Percent, e.g. `42%`.
 *
 * The ASCII sign goes with the ASCII digits on purpose: `٪` is a neutral
 * character, so next to a Latin number it lands on the wrong side of the
 * figure in RTL text and reads as `%42`.
 */
export function formatPercent(value: number): string {
  return `${toDigits(clampPercent(value))}%`
}

/** Compact metric for large counts: 1200 -> 1.2K */
export function formatCompact(value: number, locale = EN): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) < 1000) return value.toLocaleString(locale)
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

/** Minutes -> `1:05:30` / `5:30`. */
export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00'
  const s = Math.floor(totalSeconds % 60)
  const m = Math.floor((totalSeconds / 60) % 60)
  const h = Math.floor(totalSeconds / 3600)
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/** Parse a `YYYY-MM-DD` day key at local noon — immune to timezone day-shifts. */
export function parseDay(day: string): Date {
  return new Date(`${day}T12:00:00`)
}

/** Persian short date with Latin digits (`15 مهر`) for a `YYYY-MM-DD` key. */
export function shortDate(value: string): string {
  return new Intl.DateTimeFormat(FA_LATN, { month: 'short', day: 'numeric' }).format(new Date(`${value}T00:00:00`))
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
