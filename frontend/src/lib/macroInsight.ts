import type { NutritionDay } from '../api'
import { PERSIAN_LATN } from './format'

/** Macro split expressed as a share of the day's energy, using the real 4/4/9. */
const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const

const MACRO_LABEL = { protein: 'پروتئین', carbs: 'کربوهیدرات', fat: 'چربی' } as const

type MacroKey = keyof typeof KCAL_PER_G

function faNumber(value: number): string {
  return value.toLocaleString(PERSIAN_LATN, { maximumFractionDigits: 1 })
}

/**
 * The day read as one sentence about its macro balance.
 *
 * A calorie total cannot tell you whether a 2000 kcal day was protein or
 * pastry, and three bare gram figures make the user do that arithmetic
 * themselves. This compares each macro's share of the energy eaten against its
 * share of the energy targeted, and names whichever is furthest off.
 *
 * Returns '' when there is nothing real to say: no day, an empty day, or no
 * macro targets to compare against. An unmeasured day is never described.
 */
export function macroInsight(day: NutritionDay | null | undefined): string {
  if (!day) return ''
  const { totals, targets } = day
  if (totals.calories <= 0) return ''

  const targetEnergy = targets.protein * KCAL_PER_G.protein
    + targets.carbs * KCAL_PER_G.carbs
    + targets.fat * KCAL_PER_G.fat
  if (targetEnergy <= 0) return ''

  const ranked = (Object.keys(KCAL_PER_G) as MacroKey[])
    .map((key) => {
      const eatenEnergy = totals[key] * KCAL_PER_G[key]
      const wantEnergy = targets[key] * KCAL_PER_G[key]
      // Share of energy eaten minus share of energy wanted, in points.
      const gap = (eatenEnergy / totals.calories) * 100 - (wantEnergy / targetEnergy) * 100
      return { key, gap }
    })
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))

  const worst = ranked[0]
  // Under 5 points either way is a rounding difference, not a real deviation.
  if (Math.abs(worst.gap) < 5) return 'تعادل ریزمغذیه‌های امروز نزدیک به هدف است.'

  const over = worst.gap > 0
  const points = faNumber(Math.round(Math.abs(worst.gap)))
  return over
    ? `بیشترین انحراف به ${MACRO_LABEL[worst.key]} برمی‌گردد: حدود ${points} واحد درصد انرژی بیشتر از سهمش در هدف.`
    : `بیشترین کمبود به ${MACRO_LABEL[worst.key]} برمی‌گردد: حدود ${points} واحد درصد انرژی کمتر از سهمش در هدف.`
}