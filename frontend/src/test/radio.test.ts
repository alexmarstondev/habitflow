import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  RADIO_CATEGORIES,
  RADIO_DEFAULT_STATION,
  RADIO_STATIONS,
  RADIO_STORAGE_DEFAULTS,
  RADIO_STORAGE_KEY,
  categoryTitle,
  describeTrack,
  loadRadioPrefs,
  saveRadioPrefs,
  stationById,
  stationsInCategory,
  trackAt,
} from '../lib/radio'
import { StationArt } from '../components/radio/StationArt'

/**
 * The bundled files, listed by Vite (not node:fs — the app tsconfig is
 * browser-typed on purpose). Root-absolute, same pattern the other suites use.
 */
const ON_DISK = Object.keys(import.meta.glob('/public/audio/music/*.mp3')).map(
  (key) => key.split('/').pop() ?? key,
)

describe('radio station registry', () => {
  it('has unique ASCII ids', () => {
    const ids = RADIO_STATIONS.map((station) => station.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+$/)
  })

  it('navigates six named categories, each with at least two stations', () => {
    expect(RADIO_CATEGORIES).toHaveLength(6)
    const ids = RADIO_CATEGORIES.map((category) => category.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const category of RADIO_CATEGORIES) {
      expect(category.title.trim().length).toBeGreaterThan(1)
      expect(categoryTitle(category.id)).toBe(category.title)
      const members = stationsInCategory(category.id)
      expect(members.length).toBeGreaterThanOrEqual(2)
      for (const station of members) expect(station.category).toBe(category.id)
    }
    // Every station sits in one of the categories (nothing unreachable).
    expect(RADIO_CATEGORIES.flatMap((category) => stationsInCategory(category.id))).toHaveLength(
      RADIO_STATIONS.length,
    )
  })

  it('gives every station its own artwork scene that actually exists', () => {
    const arts = RADIO_STATIONS.map((station) => station.art)
    expect(new Set(arts).size).toBe(arts.length)
    for (const art of arts) {
      expect(art).toMatch(/^[a-z0-9-]+$/)
      // StationArt falls back to lofi-study for unknown keys, so a real scene
      // is the one that paints the requested id's own class.
      const html = renderToStaticMarkup(createElement(StationArt, { id: art }))
      expect(html).toContain(`sa-${art}`)
    }
  })

  it('builds each station as a real playlist and never reuses a track file', () => {
    const files = RADIO_STATIONS.flatMap((station) => station.tracks.map((track) => track.src))
    for (const station of RADIO_STATIONS) expect(station.tracks.length).toBeGreaterThanOrEqual(3)
    expect(new Set(files).size).toBe(files.length)
  })

  it('plays only bundled files — no remote hosts anywhere', () => {
    for (const station of RADIO_STATIONS) {
      expect(station.tracks.length).toBeGreaterThan(0)
      for (const track of station.tracks) {
        expect(track.src).toMatch(/^\/audio\/music\/[a-z0-9-]+\.mp3$/)
        expect(track.src).not.toMatch(/^https?:/)
      }
    }
  })

  it('every referenced file exists in public/audio/music, and the folder holds no orphans', () => {
    const referenced = RADIO_STATIONS.flatMap((station) =>
      station.tracks.map((track) => track.src.split('/').pop()),
    )
    expect(referenced.length).toBeGreaterThan(0)
    expect([...ON_DISK].sort()).toEqual([...referenced].sort())
  })

  it('carries complete Persian-facing copy, typographic art and a real credit', () => {
    for (const station of RADIO_STATIONS) {
      expect(station.title.trim().length).toBeGreaterThan(1)
      expect(station.genre.trim().length).toBeGreaterThan(0)
      expect(station.description.trim().length).toBeGreaterThan(5)
      expect(station.mark.length).toBeGreaterThan(0)
      // Station chrome uses typographic marks, never pictographic emoji
      // (the UI-invariant rule reserves emoji for content, not chrome).
      expect(station.mark).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u)
      for (const track of station.tracks) expect(track.artist).toBe('Kevin MacLeod')
    }
  })

  it('default station exists and falls back without throwing', () => {
    expect(stationById(RADIO_DEFAULT_STATION).id).toBe(RADIO_DEFAULT_STATION)
    expect(stationById('does-not-exist').id).toBe(RADIO_DEFAULT_STATION)
  })
})

describe('playlist position', () => {
  const station = RADIO_STATIONS[0]

  it('wraps past the end and before the start', () => {
    const last = station.tracks.length - 1
    expect(trackAt(station, last + 1)).toEqual(station.tracks[0])
    expect(trackAt(station, -1)).toEqual(station.tracks[last])
    expect(trackAt(station, 999)).toEqual(station.tracks[999 % station.tracks.length])
  })

  it('returns null only for an empty playlist', () => {
    expect(trackAt({ ...station, tracks: [] }, 0)).toBeNull()
  })
})

describe('radio preferences', () => {
  const memoryStorage = () => {
    const map = new Map<string, string>()
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, value) },
      map,
    }
  }

  it('returns defaults when nothing is stored', () => {
    const storage = memoryStorage()
    expect(loadRadioPrefs(storage)).toEqual(RADIO_STORAGE_DEFAULTS)
  })

  it('round-trips saved preferences', () => {
    const storage = memoryStorage()
    saveRadioPrefs({ stationId: 'lofinight', volume: 0.25, muted: true, hidden: true }, storage)
    expect(loadRadioPrefs(storage)).toEqual({ stationId: 'lofinight', volume: 0.25, muted: true, hidden: true })
    expect(storage.map.has(RADIO_STORAGE_KEY)).toBe(true)
  })

  it('survives corrupt, out-of-range and unknown values', () => {
    const corrupt = { getItem: () => '{not json' }
    expect(loadRadioPrefs(corrupt)).toEqual(RADIO_STORAGE_DEFAULTS)

    const bogus = {
      getItem: () => JSON.stringify({ stationId: 'nope', volume: 42, muted: 'yes', hidden: 'yes' }),
    }
    // Out-of-range volume clamps into 0..1; unknown station/muted/hidden fall back.
    expect(loadRadioPrefs(bogus)).toEqual({ ...RADIO_STORAGE_DEFAULTS, volume: 1 })

    const clamped = { getItem: () => JSON.stringify({ stationId: 'lofinight', volume: -3 }) }
    expect(loadRadioPrefs(clamped).volume).toBe(0)
    expect(loadRadioPrefs(clamped).stationId).toBe('lofinight')
  })
})

describe('track lines', () => {
  it('formats artist — title for display', () => {
    expect(describeTrack({ title: 'Airport Lounge', artist: 'Kevin MacLeod' })).toBe('Kevin MacLeod — Airport Lounge')
    expect(describeTrack({ title: 'Untitled', artist: '' })).toBe('Untitled')
    expect(describeTrack(undefined)).toBeNull()
    expect(describeTrack({ title: '   ', artist: 'X' })).toBeNull()
  })
})
