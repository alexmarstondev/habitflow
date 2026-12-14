import { describe, expect, it } from 'vitest'
import {
  RADIO_DEFAULT_STATION,
  RADIO_STATIONS,
  RADIO_STORAGE_DEFAULTS,
  RADIO_STORAGE_KEY,
  describeTrack,
  fetchNowPlaying,
  loadRadioPrefs,
  saveRadioPrefs,
  songsUrl,
  stationById,
  streamUrl,
} from '../lib/radio'

describe('radio station registry', () => {
  it('has unique ASCII ids', () => {
    const ids = RADIO_STATIONS.map((station) => station.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+$/)
  })

  it('every stream targets our own proxy, never SomaFM directly', () => {
    for (const station of RADIO_STATIONS) {
      expect(station.stream).toBe(streamUrl(station.id))
      expect(station.stream).toMatch(/\/api\/radio\/stream\/[a-z0-9]+$/)
      expect(station.stream).not.toContain('somafm.com')
    }
  })

  it('carries complete Persian-facing copy and typographic art', () => {
    for (const station of RADIO_STATIONS) {
      expect(station.title.trim().length).toBeGreaterThan(1)
      expect(station.genre.trim().length).toBeGreaterThan(0)
      expect(station.description.trim().length).toBeGreaterThan(5)
      expect(station.mark.length).toBeGreaterThan(0)
      // Station chrome uses typographic marks, never pictographic emoji
      // (the UI-invariant rule reserves emoji for content, not chrome).
      expect(station.mark).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u)
    }
  })

  it('default station exists and falls back without throwing', () => {
    expect(stationById(RADIO_DEFAULT_STATION).id).toBe(RADIO_DEFAULT_STATION)
    expect(stationById('does-not-exist').id).toBe(RADIO_DEFAULT_STATION)
  })

  it('builds the now-playing endpoint from the station id', () => {
    expect(songsUrl('fluid')).toMatch(/\/api\/radio\/nowplaying\/fluid$/)
    expect(songsUrl('fluid')).not.toContain('somafm.com')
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
    saveRadioPrefs({ stationId: 'fluid', volume: 0.25, muted: true, hidden: true }, storage)
    expect(loadRadioPrefs(storage)).toEqual({ stationId: 'fluid', volume: 0.25, muted: true, hidden: true })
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

    const clamped = { getItem: () => JSON.stringify({ stationId: 'fluid', volume: -3 }) }
    expect(loadRadioPrefs(clamped).volume).toBe(0)
    expect(loadRadioPrefs(clamped).stationId).toBe('fluid')
  })
})

describe('now playing', () => {
  const jsonResponse = (payload: unknown, ok = true) =>
    ({ ok, json: async () => payload }) as Response

  it('parses the station songs payload (most recent first)', async () => {
    const fetcher = async () =>
      jsonResponse({
        songs: [
          { title: 'Jelly Dub', artist: 'Coppe' },
          { title: 'Revolution', artist: 'Chris Coco' },
        ],
      })
    const now = await fetchNowPlaying('groovesalad', fetcher)
    expect(now?.stationId).toBe('groovesalad')
    expect(now?.tracks[0]).toEqual({ title: 'Jelly Dub', artist: 'Coppe' })
    expect(now?.tracks).toHaveLength(2)
  })

  it('returns null instead of throwing on HTTP and network failures', async () => {
    expect(await fetchNowPlaying('fluid', async () => jsonResponse({}, false))).toBeNull()
    expect(
      await fetchNowPlaying('fluid', async () => {
        throw new Error('offline')
      }),
    ).toBeNull()
  })

  it('returns null when the payload has no usable tracks', async () => {
    expect(await fetchNowPlaying('fluid', async () => jsonResponse({ songs: [] }))).toBeNull()
    expect(await fetchNowPlaying('fluid', async () => jsonResponse({}))).toBeNull()
  })

  it('formats a track line for display', () => {
    expect(describeTrack({ title: 'Jelly Dub', artist: 'Coppe' })).toBe('Coppe — Jelly Dub')
    expect(describeTrack({ title: 'Untitled', artist: '' })).toBe('Untitled')
    expect(describeTrack(undefined)).toBeNull()
    expect(describeTrack({ title: '   ', artist: 'X' })).toBeNull()
  })
})
