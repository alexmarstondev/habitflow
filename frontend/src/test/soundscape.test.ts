import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_ALARM_SETTINGS, DEFAULT_TRACK_VOLUME,
  loadFavorites, loadLoops, loadTrackVolumes, saveFavorites, saveLoops, saveTrackVolumes,
} from '../lib/soundscape'
import { getFocusAlarm, getFocusAlarmSettings, setFocusAlarm, setFocusAlarmSettings } from '../lib/focusTimer'

describe('soundscape persistence (spec 9.6)', () => {
  beforeEach(() => localStorage.clear())

  it('favorites default to empty and round-trip', () => {
    expect(loadFavorites()).toEqual([])
    saveFavorites(['rain', 'fire'])
    expect(loadFavorites()).toEqual(['rain', 'fire'])
  })

  it('drops malformed favorites instead of crashing', () => {
    localStorage.setItem('zentra-sound-favorites-v1', JSON.stringify(['rain', 42, null]))
    expect(loadFavorites()).toEqual(['rain'])
    localStorage.setItem('zentra-sound-favorites-v1', 'not json')
    expect(loadFavorites()).toEqual([])
  })

  it('loop defaults to on: only an explicit false disables it', () => {
    expect(loadLoops()).toEqual({})
    expect(loadLoops().cafe !== false).toBe(true)
    saveLoops({ rain: false })
    expect(loadLoops()).toEqual({ rain: false })
  })

  it('track volumes keep only finite numbers inside 0-1', () => {
    saveTrackVolumes({ rain: 0.7, cafe: 2, fire: -1, library: Number.NaN })
    expect(loadTrackVolumes()).toEqual({ rain: 0.7 })
    expect(DEFAULT_TRACK_VOLUME).toBe(0.5)
  })

  it('alarm settings default, then clamp out-of-range writes', () => {
    expect(getFocusAlarmSettings()).toEqual(DEFAULT_ALARM_SETTINGS)
    setFocusAlarmSettings({ soundId: 'digital', volume: 5, repeatCount: 99, muted: true })
    const settings = getFocusAlarmSettings()
    expect(settings.soundId).toBe('digital')
    expect(settings.volume).toBe(1)
    expect(settings.repeatCount).toBe(10)
    expect(settings.muted).toBe(true)
    setFocusAlarmSettings({ soundId: 'digital', volume: -3, repeatCount: 0, muted: false })
    expect(getFocusAlarmSettings().volume).toBe(0)
    expect(getFocusAlarmSettings().repeatCount).toBe(1)
  })

  it('migrates the legacy soundId-only storage key', () => {
    localStorage.setItem('zentra-focus-alarm-v1', 'bell')
    expect(getFocusAlarm()).toBe('bell')
    setFocusAlarm('soft')
    expect(getFocusAlarmSettings().soundId).toBe('soft')
    expect(JSON.parse(localStorage.getItem('zentra-alarm-settings-v1') ?? '{}').soundId).toBe('soft')
  })

  it('falls back to defaults on malformed alarm settings', () => {
    localStorage.setItem('zentra-alarm-settings-v1', '{{')
    expect(getFocusAlarmSettings()).toEqual(DEFAULT_ALARM_SETTINGS)
  })
})
