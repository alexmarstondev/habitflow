/**
 * Spec 9.6 — focus sound library and end-of-timer alarm settings.
 *
 * Pure data contract + persistence. The ambience audio pipeline lives in
 * FocusPage; the alarm playback engine lives in lib/focusTimer.
 */

export type SoundCategory =
  | 'rain'
  | 'forest'
  | 'library'
  | 'cafe'
  | 'fireplace'
  | 'brown_noise'
  | 'white_noise'
  | 'deep_ambient'
  | 'study_room'

export type SoundTrack = {
  id: string
  name: string
  category: SoundCategory
  url: string
  isFavorite: boolean
}

export type AlarmSettings = {
  soundId: string
  /** 0-1, applied to every alarm burst. */
  volume: number
  /** How many times the alarm rings before it stops on its own. */
  repeatCount: number
  muted: boolean
}

export const DEFAULT_TRACK_VOLUME = 0.5
export const DEFAULT_ALARM_SETTINGS: AlarmSettings = {
  soundId: 'chime',
  volume: 1,
  repeatCount: 3,
  muted: false,
}

const FAVORITES_KEY = 'zentra-sound-favorites-v1'
const LOOPS_KEY = 'zentra-sound-loops-v1'
const VOLUMES_KEY = 'zentra-sound-volumes-v1'

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as unknown
  } catch { return null }
}

function writeJson(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage unavailable */ }
}

export function loadFavorites(): string[] {
  const parsed = readJson(FAVORITES_KEY)
  if (!Array.isArray(parsed)) return []
  return parsed.filter((id): id is string => typeof id === 'string')
}

export function saveFavorites(ids: string[]): void {
  writeJson(FAVORITES_KEY, ids)
}

/** Loop is ON for ambience by default (spec 9.6); only an explicit `false` disables it. */
export function loadLoops(): Record<string, boolean> {
  const parsed = readJson(LOOPS_KEY)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const result: Record<string, boolean> = {}
  for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value === 'boolean') result[id] = value
  }
  return result
}

export function saveLoops(loops: Record<string, boolean>): void {
  writeJson(LOOPS_KEY, loops)
}

export function loadTrackVolumes(): Record<string, number> {
  const parsed = readJson(VOLUMES_KEY)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const result: Record<string, number> = {}
  for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1) result[id] = value
  }
  return result
}

export function saveTrackVolumes(volumes: Record<string, number>): void {
  writeJson(VOLUMES_KEY, volumes)
}
