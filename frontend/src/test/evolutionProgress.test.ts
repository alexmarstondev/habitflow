import { beforeEach, describe, expect, it } from 'vitest'
import {
  CATEGORY_ZONE,
  HABIT_CATEGORIES_KEY,
  ZONE_LABELS,
  ZONE_ORDER,
  buildEvolutionState,
  categoryLabel,
  readHabitCategories,
  stageFromLevel,
} from '../components/Evolution/evolution.progress'
import type { Habit } from '../api'

/**
 * The scene's mapping layer is the one place where real progress becomes an
 * evolving world, so its rules are pinned here rather than left to the canvas:
 *
 *  - the stage is a name for the server's level — never a computed percent;
 *  - a zone's count is the day's real completions over the day's real habits;
 *  - an uncategorised habit is kept (whole body + «سایر»), never guessed into
 *    a body region;
 *  - a corrupt category store degrades instead of throwing.
 *
 * The second half keeps the 3D engine where it belongs: lazily imported from
 * Home, only reachable inside `components/Evolution/`, and never pointed at an
 * external URL.
 */

function habit(id: string, name: string, completed = false, streak = 0): Habit {
  return { id, name, completed, streak: { current: streak, best: streak } }
}

describe('stageFromLevel — the server’s curve, given a Persian name', () => {
  it('maps the documented bands', () => {
    expect(stageFromLevel(1)).toMatchObject({ index: 0, key: 'seed', label: 'بذر', level: 1 })
    expect(stageFromLevel(2)).toMatchObject({ index: 0, key: 'seed' })
    expect(stageFromLevel(3)).toMatchObject({ index: 1, key: 'sprout', label: 'جوانه' })
    expect(stageFromLevel(4)).toMatchObject({ index: 1, key: 'sprout' })
    expect(stageFromLevel(5)).toMatchObject({ index: 2, key: 'grow', label: 'رشد' })
    expect(stageFromLevel(7)).toMatchObject({ index: 2, key: 'grow' })
    expect(stageFromLevel(8)).toMatchObject({ index: 3, key: 'bloom', label: 'شکوفه' })
    expect(stageFromLevel(11)).toMatchObject({ index: 3, key: 'bloom' })
    expect(stageFromLevel(12)).toMatchObject({ index: 4, key: 'tree', label: 'درخت' })
    expect(stageFromLevel(99)).toMatchObject({ index: 4, key: 'tree', level: 99 })
  })

  it('never invents a level the server did not send', () => {
    // Missing / broken level data falls back to the first band — a stage name,
    // not a percentage and not a crash.
    for (const bad of [undefined, Number.NaN, 0, -4, Number.POSITIVE_INFINITY]) {
      const stage = stageFromLevel(bad)
      expect(stage.index).toBeGreaterThanOrEqual(0)
      expect(stage.index).toBeLessThanOrEqual(4)
      expect(Number.isFinite(stage.level)).toBe(true)
      expect(stage.label.length).toBeGreaterThan(0)
    }
  })
})

describe('readHabitCategories — the wizard’s browser store', () => {
  beforeEach(() => window.localStorage.clear())

  it('reads the documented key and normalises free-text custom values', () => {
    window.localStorage.setItem(
      HABIT_CATEGORIES_KEY,
      JSON.stringify({ h1: 'learning', h2: 'custom:دویدن صبحگاهی', h3: '' }),
    )
    expect(readHabitCategories()).toEqual({ h1: 'learning', h2: 'custom' })
  })

  it('returns an empty map for a missing store', () => {
    expect(readHabitCategories()).toEqual({})
  })

  it('degrades to an empty map instead of throwing on corrupt data', () => {
    const hostile = { getItem: () => '{not json' }
    expect(readHabitCategories(hostile)).toEqual({})
    const array = { getItem: () => '["learning"]' }
    expect(readHabitCategories(array)).toEqual({})
    const scalar = { getItem: () => '"learning"' }
    expect(readHabitCategories(scalar)).toEqual({})
    const junk = { getItem: () => JSON.stringify({ h1: 7, h2: null, h3: 'health' }) }
    expect(readHabitCategories(junk)).toEqual({ h3: 'health' })
  })
})

describe('buildEvolutionState — real progress, honestly binned', () => {
  const categories = { h1: 'learning', h2: 'fitness', h3: 'health' }

  it('routes each category to its body region and counts only real completions', () => {
    const state = buildEvolutionState({
      habits: [habit('h1', 'مطالعه', true), habit('h2', 'دویدن'), habit('h3', 'آب')],
      level: 6,
      streak: { current: 3, best: 12 },
      categories,
    })

    expect(state.stage).toMatchObject({ index: 2, key: 'grow', label: 'رشد', level: 6 })
    expect(state.streak).toBe(3)
    expect(state.best).toBe(12)

    const byId = Object.fromEntries(state.zones.map((zone) => [zone.id, zone]))
    expect(CATEGORY_ZONE.learning).toBe('head')
    expect(CATEGORY_ZONE.fitness).toBe('legs')
    expect(CATEGORY_ZONE.health).toBe('chest')

    expect(byId.head).toMatchObject({ done: 1, total: 1, state: 'bright' })
    expect(byId.legs).toMatchObject({ done: 0, total: 1, state: 'active' })
    expect(byId.chest).toMatchObject({ done: 0, total: 1, state: 'active' })
    expect(byId.arms).toMatchObject({ done: 0, total: 0, state: 'dormant' })
    // Whole-body consistency is fed by every habit, mapped or not.
    expect(byId.whole).toMatchObject({ done: 1, total: 3, state: 'active' })
    expect(state.unmapped).toBe(0)
    // Counts, never percentages — the panel prints «۱ از ۳», not «33٪».
    for (const zone of state.zones) {
      expect(zone.done).toBeLessThanOrEqual(zone.total)
      expect(Number.isInteger(zone.done)).toBe(true)
    }
  })

  it('keeps an uncategorised habit: whole body + «سایر», never a guessed region', () => {
    const state = buildEvolutionState({
      habits: [habit('h9', 'عادت سفارشی'), habit('h1', 'مطالعه')],
      level: 1,
      streak: { current: 0, best: 4 },
      categories: { h1: 'learning' },
    })

    const byId = Object.fromEntries(state.zones.map((zone) => [zone.id, zone]))
    expect(state.unmapped).toBe(1)
    // It exists exactly once per zone it belongs to: whole (and nowhere else).
    expect(byId.whole.habits.map((row) => row.id)).toEqual(['h9', 'h1'])
    expect(byId.head.habits.map((row) => row.id)).toEqual(['h1'])
    expect(categoryLabel('custom')).toBe('سایر')
    expect(categoryLabel('learning')).not.toBe('سایر')
  })

  it('marks every zone dormant when the day has no habits at all', () => {
    const state = buildEvolutionState({
      habits: [],
      level: undefined,
      streak: { current: 0, best: 0 },
      categories: {},
    })
    expect(state.zones).toHaveLength(ZONE_ORDER.length)
    for (const zone of state.zones) {
      expect(zone.state).toBe('dormant')
      expect(zone.done).toBe(0)
      expect(zone.total).toBe(0)
    }
    expect(state.stage.index).toBe(0)
    expect(state.unmapped).toBe(0)
  })

  it('exposes every zone with its Persian label, in body order', () => {
    const state = buildEvolutionState({
      habits: [], level: 5, streak: { current: 7, best: 7 }, categories: {},
    })
    expect(state.zones.map((zone) => zone.id)).toEqual(ZONE_ORDER)
    expect(state.zones.map((zone) => zone.label)).toEqual(ZONE_ORDER.map((id) => ZONE_LABELS[id]))
  })

  it('never emits a NaN intensity from a broken streak', () => {
    const state = buildEvolutionState({
      habits: [habit('h1', 'مطالعه', true)],
      level: 5,
      streak: { current: Number.NaN, best: Number.NaN },
      categories: { h1: 'learning' },
    })
    for (const zone of state.zones) {
      expect(Number.isFinite(zone.intensity)).toBe(true)
      expect(zone.intensity).toBeGreaterThanOrEqual(0)
      expect(zone.intensity).toBeLessThanOrEqual(1)
    }
  })
})

/* -------------------------------------------------------------------------- */
/* Source guards: where the 3D engine is allowed to live.                     */
/* -------------------------------------------------------------------------- */

const RAW = import.meta.glob('/src/**/*.{ts,tsx,css}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const SOURCE = Object.entries(RAW)
  .map(([file, text]) => [file.replace(/^\/src\//, ''), text] as const)
  .filter(([file]) => /\.(ts|tsx|css)$/.test(file) && !/\.test\./.test(file))

function filesMatching(pattern: RegExp): string[] {
  return SOURCE.filter(([, text]) => pattern.test(text)).map(([file]) => file)
}

describe('3D engine isolation — Home stays light until it is Home', () => {
  it('is imported only by the Evolution module', () => {
    const importers = filesMatching(/\bfrom ['"](?:three|@react-three\/(?:fiber|drei))['"]/)
    expect(importers).not.toEqual([])
    for (const file of importers) {
      expect(file.startsWith('components/Evolution/'), `${file} must not pull three.js`).toBe(true)
    }
  })

  it('is not part of the first paint: Dashboard lazy-loads the stage', () => {
    const dashboard = RAW['/src/views/Dashboard.tsx'] ?? ''
    expect(dashboard).toContain('lazy(')
    expect(dashboard).toMatch(/lazy\(\(\) => import\('\.\.\/components\/Evolution\/EvolutionStage'\)\)/)
    // The stage entry itself must stay free of a static three.js import so the
    // probe/fallback path never pays for the engine.
    const entry = RAW['/src/components/Evolution/EvolutionStage.tsx'] ?? ''
    expect(entry).not.toMatch(/\bfrom ['"](?:three|@react-three\/(?:fiber|drei))['"]/)
  })

  it('keeps a marker press under the pointer (the global button:active transform must not win)', () => {
    // `design-system.css` sets `button:active { transform: translateY(1px) }`
    // (0,1,1), which outranks the marker's own centering (0,1,0): without the
    // restatement the pill teleports on press and the click misses it — the
    // overlay catches the event instead and the region never opens.
    const css = RAW['/src/components/Evolution/Evolution.css'] ?? ''
    expect(css).toMatch(/\.evolution-marker:active\s*\{[^}]*translate\(-50%,\s*-50%\)/)
  })

  it('never reaches out to the network for a model, texture or font', () => {
    const offenders = filesMatching(/https?:\/\/(?!localhost|127\.0\.0\.1)[^\s'"`)]+\.(?:glb|gltf|hdr|png|jpe?g|webp|avif|woff2?)/i)
    expect(offenders, 'models/textures/fonts must be local, hashed assets').toEqual([])
    // No CDN script tags either.
    expect(filesMatching(/<(?:script|img)[^>]+src=["']https?:\/\//i)).toEqual([])
  })
})
