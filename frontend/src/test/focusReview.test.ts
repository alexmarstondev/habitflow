import { describe, expect, it } from 'vitest'
import {
  clampCounts,
  focusTiming,
  MAX_TESTS_PER_PART,
  normalizeQuality,
  QUALITY_MAX,
  QUALITY_MIN,
  qualityLabel,
  testCountsError,
  testCountsMessage,
  testReview,
  timingSentence,
} from '../lib/focusReview'

/**
 * The Focus review must compute exactly what the server computes. If the two
 * disagree, the page shows a summary the backend then rejects.
 */

const fa = (value: number) => String(value).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])

describe('test review — the brief\'s acceptance case', () => {
  it('5 total, 3 correct, 1 wrong, 1 unanswered', () => {
    const review = testReview({ total: 5, correct: 3, wrong: 1 })

    expect(review.total).toBe(5)
    expect(review.attempted).toBe(4)
    expect(review.attempted).toBe(review.correct + review.wrong)
    expect(review.unanswered).toBe(1)
    expect(review.unanswered).toBe(review.total - review.attempted)
    expect(review.accuracy).toBe(75)
  })

  it('holds the invariants for every plausible combination', () => {
    const cases = [
      { total: 20, correct: 12, wrong: 5 },
      { total: 7, correct: 0, wrong: 0 },
      { total: 3, correct: 1, wrong: 2 },
      { total: 100, correct: 33, wrong: 33 },
      { total: 1, correct: 1, wrong: 0 },
    ]
    for (const counts of cases) {
      const review = testReview(counts)
      expect(review.attempted).toBe(counts.correct + counts.wrong)
      expect(review.unanswered).toBe(counts.total - (counts.correct + counts.wrong))
      expect(review.unanswered).toBeGreaterThanOrEqual(0)
      expect(Number.isFinite(review.accuracy)).toBe(true)
    }
  })
})

describe('test review — no NaN, ever', () => {
  it('reports zero accuracy when nothing was attempted', () => {
    const review = testReview({ total: 10, correct: 0, wrong: 0 })

    expect(review.attempted).toBe(0)
    expect(review.unanswered).toBe(10)
    expect(review.accuracy).toBe(0)
    expect(Number.isNaN(review.accuracy)).toBe(false)
    expect(String(review.accuracy)).not.toContain('NaN')
  })

  it('reports a full score rather than dividing by zero when all were right', () => {
    expect(testReview({ total: 4, correct: 4, wrong: 0 }).accuracy).toBe(100)
  })
})

describe('test review — impossible states are refused, not stored', () => {
  it('rejects more correct than total', () => {
    expect(testCountsError({ total: 5, correct: 5, wrong: 1 })).toBe('over-total')
  })

  it('rejects correct + wrong above total', () => {
    expect(testCountsError({ total: 10, correct: 8, wrong: 4 })).toBe('over-total')
  })

  it('rejects negative counts', () => {
    expect(testCountsError({ total: 10, correct: -1, wrong: 0 })).toBe('negative')
    expect(testCountsError({ total: 10, correct: 0, wrong: -2 })).toBe('negative')
    expect(testCountsError({ total: -5, correct: 0, wrong: 0 })).toBe('negative')
  })

  it('rejects a total above the ceiling', () => {
    expect(testCountsError({ total: MAX_TESTS_PER_PART + 1, correct: 1, wrong: 1 })).toBe('too-large')
  })

  it('accepts an exact-fit review', () => {
    expect(testCountsError({ total: 5, correct: 3, wrong: 2 })).toBeNull()
  })

  it('gives a message the user can act on', () => {
    expect(testCountsMessage({ total: 5, correct: 5, wrong: 1 })).toContain('از تعداد کل بیشتر')
    expect(testCountsMessage({ total: 10, correct: -1, wrong: 0 })).toContain('منفی')
    expect(testCountsMessage({ total: 5, correct: 3, wrong: 1 })).toBe('')
  })
})

describe('clampCounts — an impossible state cannot be typed', () => {
  it('raises correct without pushing the attempt count past the total', () => {
    const next = clampCounts({ total: 5, correct: 5, wrong: 2 }, { total: 5, correct: 3, wrong: 2 })

    expect(next.correct + next.wrong).toBeLessThanOrEqual(next.total)
  })

  it('lowers the total and pulls the others down with it', () => {
    const next = clampCounts({ total: 2, correct: 3, wrong: 1 }, { total: 5, correct: 3, wrong: 1 })

    expect(next.correct + next.wrong).toBeLessThanOrEqual(next.total)
  })

  it('never produces a negative count', () => {
    const next = clampCounts({ total: 0, correct: -4, wrong: -1 })
    expect(next.total).toBeGreaterThanOrEqual(0)
    expect(next.correct).toBeGreaterThanOrEqual(0)
    expect(next.wrong).toBeGreaterThanOrEqual(0)
  })

  it('caps the total at the ceiling', () => {
    expect(clampCounts({ total: 99999, correct: 0, wrong: 0 }).total).toBe(MAX_TESTS_PER_PART)
  })
})

describe('quality — one to five, never a free number', () => {
  it('clamps into range', () => {
    expect(normalizeQuality(0)).toBe(QUALITY_MIN)
    expect(normalizeQuality(3)).toBe(3)
    expect(normalizeQuality(99)).toBe(QUALITY_MAX)
  })

  it('leaves an unset rating unset rather than defaulting to a number', () => {
    expect(normalizeQuality('')).toBeNull()
    expect(normalizeQuality(null)).toBeNull()
    expect(normalizeQuality(undefined)).toBeNull()
  })

  it('names every level, so nothing reads as a bare digit', () => {
    for (let level = QUALITY_MIN; level <= QUALITY_MAX; level += 1) {
      expect(qualityLabel(level)).not.toBe('')
      expect(qualityLabel(level)).not.toBe(String(level))
    }
  })

  it('says nothing meaningful when there is no rating', () => {
    expect(qualityLabel(null)).not.toBe('')
    expect(qualityLabel(undefined)).not.toBe('')
  })
})

describe('planned and actual stay two numbers', () => {
  it('90 planned and 15 actual is not a finished 90', () => {
    const timing = focusTiming(90, 15)

    expect(timing.planned).toBe(90)
    expect(timing.actual).toBe(15)
    expect(timing.delta).toBe(-75)
    expect(timing.under).toBe(true)
    expect(timing.over).toBe(false)
  })

  it('describes overrunning the plan', () => {
    const timing = focusTiming(25, 40)
    expect(timing.over).toBe(true)
    expect(timing.delta).toBe(15)
  })

  it('describes hitting the plan exactly', () => {
    const timing = focusTiming(15, 15)
    expect(timing.delta).toBe(0)
    expect(timing.over).toBe(false)
    expect(timing.under).toBe(false)
  })

  it('says nothing when either number is unknown', () => {
    expect(timingSentence(0, 15, fa)).toBe('')
    expect(timingSentence(90, 0, fa)).toBe('')
  })

  it('names the shortfall instead of showing a bare 0', () => {
    expect(timingSentence(90, 15, fa)).toContain('کمتر از برنامه')
    expect(timingSentence(25, 40, fa)).toContain('بیشتر از برنامه')
    expect(timingSentence(15, 15, fa)).toContain('طبق برنامه')
  })
})