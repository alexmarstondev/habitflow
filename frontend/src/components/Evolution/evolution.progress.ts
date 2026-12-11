import type { Habit } from '../../api'
import { HABIT_CATEGORIES } from '../../lib/habitCategories'
import type { EvolutionStage, EvolutionState, ZoneHabit, ZoneId, ZoneView } from './evolution.types'

/**
 * The safe mapping layer between real progress and the evolving world.
 *
 * Sources, all real:
 *  - body zones        ← `habitflow-habit-categories-v1` (browser store written
 *                        by the habit wizard — no backend change for the scene)
 *  - stage             ← the server's level curve (bands only give it a name)
 *  - consistency       ← the real check-in streak
 *
 * Rules this module exists to keep:
 *  - an uncategorised habit is never dropped and never guessed into a zone: it
 *    counts toward whole-body consistency and is listed under «سایر»;
 *  - nothing here invents a percentage — zones expose counts, the stage exposes
 *    a level;
 *  - a corrupt category store degrades to "everything uncategorised" instead
 *    of throwing.
 */

export const HABIT_CATEGORIES_KEY = 'habitflow-habit-categories-v1'

/** Which body region each habit category evolves. Categories absent here
 *  (custom / never categorised) stay uncategorised — whole zone only. */
export const CATEGORY_ZONE: Record<string, ZoneId> = {
  learning: 'head',
  mindfulness: 'head',
  health: 'chest',
  productivity: 'arms',
  fitness: 'legs',
}

export const ZONE_ORDER: ZoneId[] = ['head', 'chest', 'arms', 'legs', 'whole']

export const ZONE_LABELS: Record<ZoneId, string> = {
  head: 'ذهن',
  chest: 'سلامتی',
  arms: 'بهره‌وری',
  legs: 'تناسب اندام',
  whole: 'استمرار',
}

/** Level bands → evolution stage. The level curve belongs to the server; these
 *  bands only name it. No percentage, no estimate, nothing invented. */
const STAGE_BANDS: { min: number; key: string; label: string }[] = [
  { min: 1, key: 'seed', label: 'بذر' },
  { min: 3, key: 'sprout', label: 'جوانه' },
  { min: 5, key: 'grow', label: 'رشد' },
  { min: 8, key: 'bloom', label: 'شکوفه' },
  { min: 12, key: 'tree', label: 'درخت' },
]

export function stageFromLevel(level: number | undefined): EvolutionStage {
  const value = typeof level === 'number' && Number.isFinite(level) && level >= 1 ? level : 1
  let bandIndex = 0
  for (let index = 0; index < STAGE_BANDS.length; index += 1) {
    if (value >= STAGE_BANDS[index].min) bandIndex = index
  }
  const band = STAGE_BANDS[bandIndex]
  return { index: bandIndex as EvolutionStage['index'], key: band.key, label: band.label, level: value }
}

/** Read the browser-side category map written by the habit wizard. Never
 *  throws: a corrupt or absent store must not take Home down — habits then
 *  count as uncategorised, which the scene shows honestly. */
export function readHabitCategories(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): Record<string, string> {
  try {
    const raw = storage.getItem(HABIT_CATEGORIES_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, string> = {}
    for (const [id, value] of Object.entries(parsed)) {
      // `custom:Name` collapses to the canonical 'custom' bucket; the free-text
      // name stays a wizard concern, not a scene one.
      if (typeof value === 'string' && value) out[id] = value.startsWith('custom:') ? 'custom' : value
    }
    return out
  } catch {
    return {}
  }
}

function pushZone(map: Map<ZoneId, ZoneHabit[]>, zone: ZoneId, row: ZoneHabit): void {
  const list = map.get(zone)
  if (list) list.push(row)
  else map.set(zone, [row])
}

/** Visual intensity in [0, 1] — and never NaN, whatever the server sent.
 *  A poisoned streak must not be able to scale the world to `NaN`. */
function intensityOf(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0
  return Math.min(Math.max(value / max, 0), 1)
}

export function buildEvolutionState(input: {
  habits: Habit[]
  level: number | undefined
  streak: { current: number; best: number }
  categories: Record<string, string>
}): EvolutionState {
  const { habits, streak, categories } = input
  const byZone = new Map<ZoneId, ZoneHabit[]>()
  let unmapped = 0

  for (const habit of habits) {
    const category = categories[habit.id] ?? 'custom'
    const row: ZoneHabit = {
      id: String(habit.id),
      name: habit.name,
      completed: Boolean(habit.completed),
      streak: habit.streak?.current ?? 0,
      categoryKey: category,
    }
    const zone = CATEGORY_ZONE[category]
    if (zone) pushZone(byZone, zone, row)
    else unmapped += 1
    // Whole-body consistency is fed by every habit — mapped or not.
    pushZone(byZone, 'whole', row)
  }

  const zones: ZoneView[] = ZONE_ORDER.map((id) => {
    const zoneHabits = byZone.get(id) ?? []
    const done = zoneHabits.filter((habit) => habit.completed).length
    const total = zoneHabits.length
    const state = total === 0 ? 'dormant' : done === total ? 'bright' : 'active'
    // Visual intensity only: a zone lights with the day's real completions,
    // whole-body consistency grows with the real streak. Never displayed.
    const intensity = id === 'whole'
      ? intensityOf(streak.current, 30)
      : intensityOf(done, total)
    return { id, label: ZONE_LABELS[id], habits: zoneHabits, done, total, state, intensity }
  })

  return { stage: stageFromLevel(input.level), streak: streak.current, best: streak.best, zones, unmapped }
}

/** Persian group heading for a habit's category inside the zone panel. */
export function categoryLabel(key: string): string {
  return HABIT_CATEGORIES.find((category) => category.value === key)?.label ?? 'سایر'
}
