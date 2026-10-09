import type { ReactNode } from 'react'

/**
 * The test-review arithmetic, mirroring `backend/domain/focus_tests.py`.
 *
 * Spec (Focus redesign, §3):
 *   attempted = correct + wrong
 *   unanswered = total − attempted
 *   accuracy   = correct / attempted, and 0 when attempted is 0
 *
 * This is deliberately the same rule as the server's, because a UI that
 * disagrees with the server about what is valid shows a summary the backend
 * then rejects.
 */

export type TestCounts = { total: number; correct: number; wrong: number }

/** Why a set of counts cannot describe a real part. */
export type TestCountsError = 'negative' | 'over-total' | 'too-large'

export const MAX_TESTS_PER_PART = 10000

export const NO_QUESTION_REASON = 'بدون سؤال'

/** null when the counts are impossible, otherwise why. */
export function testCountsError(counts: TestCounts): TestCountsError | null {
  const { total, correct, wrong } = counts
  if (total < 0 || correct < 0 || wrong < 0) return 'negative'
  if (total > MAX_TESTS_PER_PART) return 'too-large'
  if (correct + wrong > total) return 'over-total'
  return null
}

export function isValidTestCounts(counts: TestCounts): boolean {
  return testCountsError(counts) === null
}

/**
 * Derived review figures. Attempted and unanswered are always numbers, and the
 * accuracy of an unattempted part is 0 rather than NaN — a blank chart cell or
 * an "NaN٪" in the report is exactly the failure this guards against.
 */
export function testReview(counts: TestCounts) {
  const attempted = Math.max(0, counts.correct + counts.wrong)
  const unanswered = Math.max(0, counts.total - attempted)
  const accuracy = attempted > 0 ? round2((counts.correct / attempted) * 100) : 0
  return { ...counts, attempted, unanswered, accuracy }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** A message the user can act on, or '' when the counts are fine. */
export function testCountsMessage(counts: TestCounts): string {
  switch (testCountsError(counts)) {
    case 'negative':
      return 'تعداد تست نمی‌تواند منفی باشد.'
    case 'too-large':
      return `تعداد کل تست از سقف ${MAX_TESTS_PER_PART} بیشتر است.`
    case 'over-total':
      return 'مجموع درست و غلط نمی‌تواند از تعداد کل بیشتر باشد.'
    default:
      return ''
  }
}

/**
 * What a part's counts may be next.
 *
 * The user should never be able to construct an impossible state in the first
 * place: raising "correct" can never push the attempt count past the total, and
 * lowering the total pulls the other counts down with it.
 */
export function clampCounts(next: TestCounts, previous: TestCounts = next): TestCounts {
  const safe = {
    total: Math.min(MAX_TESTS_PER_PART, Math.max(0, Math.trunc(next.total))),
    correct: Math.max(0, Math.trunc(next.correct)),
    wrong: Math.max(0, Math.trunc(next.wrong)),
  }
  if (safe.correct + safe.wrong > safe.total) {
    // The field the user just touched is their intent and wins. The other
    // yields — and if the winner alone now exceeds the total, it yields too,
    // because no single count may exceed the total on its own.
    const movedTotal = safe.total !== previous.total
    const movedCorrect = safe.correct !== previous.correct
    const wrongIsTheLoser = movedTotal || !movedCorrect

    if (wrongIsTheLoser) {
      safe.wrong = Math.max(0, safe.total - safe.correct)
    } else {
      safe.correct = Math.max(0, safe.total - safe.wrong)
    }
    if (safe.correct > safe.total) safe.correct = safe.total
    if (safe.wrong > safe.total) safe.wrong = safe.total - safe.correct
  }
  return safe
}

/**
 * Quality is a judgement of the part on a 1..5 scale — never a free number.
 * `normalizeQuality` mirrors the server's clamp so both ends agree.
 */
export const QUALITY_MIN = 1
export const QUALITY_MAX = 5

export type QualityLevel = 1 | 2 | 3 | 4 | 5

/** Short, plain-Persian wording. The scale has to read at a glance. */
export const QUALITY_LEVELS: ReadonlyArray<{
  value: QualityLevel
  label: string
  hint: string
}> = [
  { value: 1, label: 'پراکنده', hint: 'تقریباً بدون تمرکز' },
  { value: 2, label: 'ضعیف', hint: 'مدام قطع شد' },
  { value: 3, label: 'معمولی', hint: 'قابل قبول، نه خوب' },
  { value: 4, label: 'خوب', hint: 'تمرکز پایدار' },
  { value: 5, label: 'عالی', hint: 'تمام تمرکز، بدون وقفه' },
]

export function qualityLabel(value: number | null | undefined): string {
  const level = QUALITY_LEVELS.find((item) => item.value === value)
  return level?.label ?? NO_QUESTION_REASON
}

export function normalizeQuality(value: number | '' | null | undefined): QualityLevel | null {
  if (value === '' || value == null) return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return null
  return Math.max(QUALITY_MIN, Math.min(QUALITY_MAX, Math.trunc(parsed))) as QualityLevel
}

/**
 * Planned vs actual, for display. The two must never collapse into one
 * number: a part planned for 90 and finished at 15 is a different story from
 * a part planned for 15 and finished at 15.
 */
export function focusTiming(plannedMinutes: number, actualMinutes: number) {
  const planned = Math.max(0, Math.round(plannedMinutes))
  const actual = Math.max(0, Math.round(actualMinutes))
  const delta = actual - planned
  return {
    planned,
    actual,
    delta,
    over: delta > 0,
    under: delta < 0,
    ratio: planned > 0 ? actual / planned : 0,
  }
}

/** One line about how the part went against its plan. Empty when unknowable. */
export function timingSentence(
  plannedMinutes: number,
  actualMinutes: number,
  toFa: (value: number) => string,
): string {
  const { planned, actual, delta } = focusTiming(plannedMinutes, actualMinutes)
  if (planned <= 0) return ''
  if (actual <= 0) return ''
  if (delta === 0) return `دقیقاً طبق برنامه: ${toFa(planned)} دقیقه.`
  if (delta > 0) return `${toFa(delta)} دقیقه بیشتر از برنامهٔ ${toFa(planned)} دقیقه‌ای.`
  return `${toFa(-delta)} دقیقه کمتر از برنامهٔ ${toFa(planned)} دقیقه‌ای.`
}

/** Quality as a short descriptor for a list row or a summary tile. */
export function qualityHint(value: number | null | undefined): ReactNode {
  const level = QUALITY_LEVELS.find((item) => item.value === value)
  return level?.hint ?? NO_QUESTION_REASON
}