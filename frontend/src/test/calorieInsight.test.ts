import { describe, expect, it } from 'vitest'
import { macroInsight } from '../lib/macroInsight'
import type { NutritionDay } from '../api'

/**
 * The Calories page showed a calorie ring, three macro bars and a per-meal
 * breakdown — all correct, none of which could answer "was today actually
 * balanced?". These guards pin the arithmetic and, more importantly, the cases
 * where it must stay silent rather than describe a day it cannot measure.
 */

function day(over: Partial<NutritionDay['totals']> = {}, targets?: Partial<NutritionDay['targets']>): NutritionDay {
  const t = { calories: 2000, protein: 120, carbs: 220, fat: 70, ...targets }
  return {
    date: '2026-10-01',
    targets: t,
    totals: { calories: 0, protein: 0, carbs: 0, fat: 0, ...over },
    remaining: { calories: 0, protein: 0, carbs: 0, fat: 0 },
    meals: {} as NutritionDay['meals'],
    favorites: [],
    recent: [],
    water_ml: 0,
  }
}

describe('macroInsight', () => {
  it('stays silent with no day, an empty day, or no macro targets', () => {
    expect(macroInsight(null)).toBe('')
    expect(macroInsight(undefined)).toBe('')
    expect(macroInsight(day())).toBe('')
    // Food logged, but the user has never set macro targets: there is nothing
    // to be balanced against, so nothing may be claimed.
    const untargeted = day({ calories: 1800, protein: 90 }, { protein: 0, carbs: 0, fat: 0 })
    expect(macroInsight(untargeted)).toBe('')
  })

  it('calls an exactly-on-target day balanced', () => {
    expect(macroInsight(day({ calories: 2000, protein: 120, carbs: 220, fat: 70 })))
      .toBe('تعادل ریزمغذیه‌های امروز نزدیک به هدف است.')
  })

  it('ignores deviations too small to be real', () => {
    // Within a couple of points of target energy either way.
    const near = day({ calories: 2000, protein: 124, carbs: 216, fat: 69 })
    expect(macroInsight(near)).toBe('تعادل ریزمغذیه‌های امروز نزدیک به هدف است.')
  })

  it('names the macro furthest from its share of target energy', () => {
    const fatty = day({ calories: 2000, protein: 30, carbs: 60, fat: 170 })
    const text = macroInsight(fatty)
    expect(text).toContain('چربی')
    expect(text).toContain('بیشتر از سهمش در هدف')
  })

  it('reports a shortfall as a shortfall, never as excess', () => {
    const lean = day({ calories: 2000, protein: 25, carbs: 250, fat: 66 })
    const text = macroInsight(lean)
    expect(text).toContain('پروتئین')
    expect(text).toContain('کمتر از سهمش در هدف')
    expect(text).not.toContain('بیشتر از سهمش')
  })

  it('weighs macros by energy, so equal grams are not equal deviations', () => {
    // Same 30 g over target on carbs and on fat. If grams were compared
    // directly the two would tie; by energy (4 vs 9 kcal/g) fat is the
    // real deviation, so that is what must be named.
    const tie = macroInsight(day({ calories: 2380, protein: 120, carbs: 250, fat: 100 }))
    expect(tie).toContain('چربی')
    expect(tie).not.toContain('کربوهیدرات')
  })

  it('names carbs when carbs are genuinely the outlier', () => {
    const carbHeavy = macroInsight(day({ calories: 2310, protein: 120, carbs: 300, fat: 70 }))
    expect(carbHeavy).toContain('کربوهیدرات')
  })
})