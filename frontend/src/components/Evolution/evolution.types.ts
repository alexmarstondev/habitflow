/**
 * Shape of the Home evolution scene's data.
 *
 * Everything here is derived from real API state (see `evolution.progress.ts`)
 * — no estimates, no fabricated percentages. `intensity` is a 0..1 visual
 * signal for the scene (how alive a zone looks); it is never rendered as a
 * number anywhere in the UI.
 */

export type ZoneId = 'head' | 'chest' | 'arms' | 'legs' | 'whole'

export type ZoneStateName = 'dormant' | 'active' | 'bright'

export type ZoneHabit = {
  id: string
  name: string
  completed: boolean
  streak: number
  /** Resolved category value ('custom' for custom/never-categorised habits). */
  categoryKey: string
}

export type ZoneView = {
  id: ZoneId
  /** Short Persian marker label — the category the region evolves. */
  label: string
  habits: ZoneHabit[]
  done: number
  total: number
  state: ZoneStateName
  /** Visual intensity only. Never displayed. */
  intensity: number
}

export type EvolutionStage = {
  index: 0 | 1 | 2 | 3 | 4
  key: string
  /** Persian stage name (بذر … درخت) — never an English rank title. */
  label: string
  /** The real server level this stage band was derived from. */
  level: number
}

export type EvolutionState = {
  stage: EvolutionStage
  streak: number
  best: number
  /** Always five zones, in `ZONE_ORDER`. */
  zones: ZoneView[]
  /** Habits whose category maps to no body zone (custom / never categorised). */
  unmapped: number
}

/** A habit just completed inside this zone (`at` = Date.now()). */
export type ScenePulse = { zone: ZoneId; at: number } | null
