import { useSyncExternalStore } from 'react'
import { DEFAULT_ALARM_SETTINGS, type AlarmSettings } from './soundscape'

export type FocusPhase = 'idle' | 'running' | 'paused'

export type FocusTimerState = {
  status: FocusPhase
  preset: number
  label: string
  activeMinutes: number
  deadlineMs: number | null
  remainingSec: number
  startedAtMs: number | null
  pausedSeconds: number
  focusSeconds: number
  finished: FinishedFocusSession | null
}

export const FOCUS_STORAGE_KEY = 'zentra-focus-shared-v1'
export const FOCUS_EVENT = 'zentra-focus-change'
type Listener = (state: FocusTimerState) => void

let state: FocusTimerState = { status: 'idle', preset: 25, label: '', activeMinutes: 25, deadlineMs: null, remainingSec: 0, startedAtMs: null, pausedSeconds: 0, focusSeconds: 0, finished: null }
let initialized = false
const listeners = new Set<Listener>()
let titleInterval: number | null = null

function notify(): void {
  const snapshot = { ...state }
  listeners.forEach((listener) => listener(snapshot))
}

function publish(): void {
  try { localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(state)) } catch { /* storage unavailable */ }
  notify()
}

function readPersisted(): FocusTimerState | null {
  try {
    const raw = localStorage.getItem(FOCUS_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<FocusTimerState>
    if (!parsed || typeof parsed !== 'object') return null
    return {
      status: parsed.status === 'running' || parsed.status === 'paused' ? parsed.status : 'idle',
      preset: Number(parsed.preset) || 25,
      label: typeof parsed.label === 'string' ? parsed.label : '',
      activeMinutes: Number(parsed.activeMinutes) || 25,
      deadlineMs: typeof parsed.deadlineMs === 'number' ? parsed.deadlineMs : null,
      remainingSec: Number(parsed.remainingSec) || 0,
      startedAtMs: typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : null,
      pausedSeconds: Number(parsed.pausedSeconds) || 0,
      focusSeconds: Number(parsed.focusSeconds) || 0,
      finished: null,
    }
  } catch { return null }
}

export type FocusAlarmKey = 'chime' | 'bell' | 'digital' | 'soft'
export type AlarmPlayback = 'idle' | 'ringing' | 'paused'

const FOCUS_ALARM_KEY = 'zentra-focus-alarm-v1' // legacy: soundId only
const FOCUS_ALARM_SETTINGS_KEY = 'zentra-alarm-settings-v1'
let alarmContext: AudioContext | null = null
let alarmInterval: number | null = null
let alarmPlayback: AlarmPlayback = 'idle'
let ringingAlarm: FocusAlarmKey = 'chime'

function sanitizeAlarmId(value: unknown): FocusAlarmKey {
  return value === 'bell' || value === 'digital' || value === 'soft' ? value : 'chime'
}

/** Spec 9.6 AlarmSettings: sound choice, volume, repeat count, mute — all persisted. */
export function getFocusAlarmSettings(): AlarmSettings {
  try {
    const raw = localStorage.getItem(FOCUS_ALARM_SETTINGS_KEY)
    const legacy = localStorage.getItem(FOCUS_ALARM_KEY)
    const parsed = raw ? (JSON.parse(raw) as Partial<AlarmSettings>) : null
    const repeat = Number(parsed?.repeatCount)
    const volume = Number(parsed?.volume)
    return {
      soundId: sanitizeAlarmId(parsed?.soundId ?? legacy),
      volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULT_ALARM_SETTINGS.volume,
      repeatCount: Number.isFinite(repeat) ? Math.min(10, Math.max(1, Math.round(repeat))) : DEFAULT_ALARM_SETTINGS.repeatCount,
      muted: parsed?.muted === true,
    }
  } catch { return { ...DEFAULT_ALARM_SETTINGS } }
}

export function setFocusAlarmSettings(settings: AlarmSettings): void {
  try { localStorage.setItem(FOCUS_ALARM_SETTINGS_KEY, JSON.stringify(settings)) } catch { /* storage unavailable */ }
}

export function getFocusAlarm(): FocusAlarmKey {
  return getFocusAlarmSettings().soundId as FocusAlarmKey
}

export function setFocusAlarm(alarm: FocusAlarmKey): void {
  setFocusAlarmSettings({ ...getFocusAlarmSettings(), soundId: alarm })
}

function alarmContextOrNull(): AudioContext | null {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    if (!alarmContext) alarmContext = new Ctor()
    void alarmContext.resume()
    return alarmContext
  } catch { return null }
}

function playAlarmBurst(alarm: FocusAlarmKey, ctx: AudioContext): void {
  const now = ctx.currentTime + 0.03
  const peak = Math.max(0.0001, 0.22 * getFocusAlarmSettings().volume)
  const pairs: Array<[number, number]> =
    alarm === 'bell' ? [[523, 784], [659, 988], [784, 1175]]
      : alarm === 'digital' ? [[1046, 1046], [1318, 1318], [1568, 1568]]
        : alarm === 'soft' ? [[440, 660], [523, 784]]
          : [[880, 1320], [880, 1320], [990, 1480]]
  pairs.forEach(([low, high], index) => {
    const start = now + index * 0.42
    ;[low, high].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = alarm === 'digital' ? 'square' : alarm === 'bell' ? 'triangle' : 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, start + i * 0.12)
      gain.gain.exponentialRampToValueAtTime(peak, start + i * 0.12 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.12 + 0.4)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start + i * 0.12)
      osc.stop(start + i * 0.12 + 0.42)
    })
  })
}

export function previewFocusAlarm(alarm: FocusAlarmKey): void {
  silenceAlarm()
  ringingAlarm = alarm
  alarmPlayback = 'idle'
  const ctx = alarmContextOrNull()
  if (!ctx) return
  alarmPlayback = 'ringing'
  playAlarmBurst(alarm, ctx)
  window.setTimeout(() => {
    if (alarmInterval === null && alarmContext === ctx) {
      void ctx.close()
      alarmContext = null
      if (alarmPlayback === 'ringing') alarmPlayback = 'idle'
    }
  }, 2200)
}

export function acknowledgeFocusAlarm(): void {
  stopFocusAlarm()
}

/** Playback state for the report/alarm controls: idle, ringing or paused. */
export function getAlarmPlayback(): AlarmPlayback {
  return alarmPlayback
}

/**
 * Ring the selected alarm until acknowledged. Exported for the Focus page's
 * own expiry tick: the engine starts the alarm from its expiry handler, but
 * the page's local interval can win the race to notice zero — without this,
 * that path transitioned to Review silently with no alarm at all.
 */
export function startFocusAlarm(alarm: FocusAlarmKey = getFocusAlarm()): void {
  silenceAlarm()
  ringingAlarm = alarm
  alarmPlayback = 'idle'
  const settings = getFocusAlarmSettings()
  if (settings.muted) return
  const ctx = alarmContextOrNull()
  if (!ctx) return
  const limit = Math.max(1, Math.min(10, Math.round(settings.repeatCount)))
  let played = 0
  const ring = () => {
    if (alarmContext !== ctx) return
    playAlarmBurst(alarm, ctx)
    played += 1
    if (played >= limit) stopFocusAlarm()
  }
  alarmPlayback = 'ringing'
  ring()
  if (played < limit) alarmInterval = window.setInterval(ring, 2400)
}

/** Immediate stop — dismiss and save both land here, so the ringing never outlives the report. */
export function stopFocusAlarm(): void {
  silenceAlarm()
  alarmPlayback = 'idle'
}

/** Halt the ringing but remember it was playing, so Resume can pick it back up. */
export function pauseFocusAlarm(): void {
  if (alarmPlayback !== 'ringing') return
  silenceAlarm()
  alarmPlayback = 'paused'
}

export function resumeFocusAlarm(): void {
  if (alarmPlayback !== 'paused') return
  const key = ringingAlarm
  alarmPlayback = 'idle'
  startFocusAlarm(key)
}

/** Cut every scheduled oscillator and the repeat interval. Playback state untouched. */
function silenceAlarm(): void {
  if (alarmInterval !== null) {
    window.clearInterval(alarmInterval)
    alarmInterval = null
  }
  if (alarmContext) {
    const ctx = alarmContext
    alarmContext = null
    void ctx.close()
  }
}

function updateTitle(): void {
  if (state.status === 'running' && state.deadlineMs) {
    const remaining = Math.max(0, Math.round((state.deadlineMs - Date.now()) / 1000))
    const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
    const ss = String(remaining % 60).padStart(2, '0')
    document.title = `${mm}:${ss} · Focus`
    if (titleInterval === null) titleInterval = window.setInterval(updateTitle, 1000)
  } else {
    document.title = 'Zentra'
    if (titleInterval !== null) {
      window.clearInterval(titleInterval)
      titleInterval = null
    }
  }
}

export function startFocusTimer(minutes: number, label = ''): void {
  stopFocusAlarm()
  const mins = Math.min(480, Math.max(1, Math.round(minutes)))
  state = { status: 'running', preset: mins, label, activeMinutes: mins, deadlineMs: Date.now() + mins * 60_000, remainingSec: mins * 60, startedAtMs: Date.now(), pausedSeconds: 0, focusSeconds: 0, finished: null }
  publish()
  updateTitle()
}

export function pauseFocusTimer(): void {
  if (state.status !== 'running') return
  const now = Date.now()
  const focusSeconds = state.startedAtMs ? Math.max(0, Math.round((now - state.startedAtMs) / 1000) - state.pausedSeconds) : state.focusSeconds
  state = {
    ...state,
    status: 'paused',
    remainingSec: Math.max(0, Math.round(((state.deadlineMs ?? Date.now()) - Date.now()) / 1000)),
    deadlineMs: null,
    focusSeconds,
  }
  publish()
  updateTitle()
}

export function resumeFocusTimer(): void {
  if (state.status !== 'paused') return
  const remaining = Math.max(1, state.remainingSec)
  state = { ...state, status: 'running', deadlineMs: Date.now() + remaining * 1000, pausedSeconds: state.startedAtMs ? Math.max(0, Math.round((Date.now() - state.startedAtMs) / 1000) - state.focusSeconds) : state.pausedSeconds }
  publish()
  updateTitle()
}

export function cancelFocusTimer(): void {
  stopFocusAlarm()
  state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0, startedAtMs: null, pausedSeconds: 0, focusSeconds: 0, finished: null }
  publish()
  updateTitle()
}

export type FinishedFocusSession = {
  minutes: number
  label: string
  targetMinutes: number
  actualSeconds: number
  focusSeconds: number
  pausedSeconds: number
  startedAt: string | null
  endedAt: string
}

const completionListeners = new Set<(session: FinishedFocusSession) => void>()

export function subscribeFocusCompletion(listener: (session: FinishedFocusSession) => void): () => void {
  completionListeners.add(listener)
  return () => completionListeners.delete(listener)
}

export function stopFocusTimer(): FinishedFocusSession | null {
  if (state.status === 'idle') return null
  const remaining = state.status === 'running'
    ? Math.max(0, Math.round(((state.deadlineMs ?? Date.now()) - Date.now()) / 1000))
    : state.remainingSec
  const targetMinutes = state.activeMinutes || state.preset
  const pausedSeconds = Math.min(MAX_WALL_SECONDS, Math.max(0, state.pausedSeconds))
  const elapsedSeconds = state.startedAtMs ? Math.round((Date.now() - state.startedAtMs) / 1000) : targetMinutes * 60 - remaining
  const focusSeconds = Math.max(1, Math.min(MAX_FOCUS_SECONDS, elapsedSeconds - pausedSeconds))
  const minutes = Math.max(1, Math.ceil(focusSeconds / 60))
  const label = state.label
  const session = { minutes, label, targetMinutes, actualSeconds: Math.min(MAX_WALL_SECONDS, focusSeconds + pausedSeconds), focusSeconds, pausedSeconds, startedAt: state.startedAtMs ? new Date(state.startedAtMs).toISOString() : null, endedAt: new Date().toISOString() }
  state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0, startedAtMs: null, pausedSeconds: 0, focusSeconds: 0, finished: null }
  publish()
  updateTitle()
  return session
}

/** The only durable copy of a session that finished while nobody was listening. */
export const COMPLETED_SESSION_KEY = 'zentra-focus-completed-v1'

/** Hard ceilings mirroring FocusCompletePayload on the server. */
const MAX_FOCUS_SECONDS = 480 * 60
const MAX_WALL_SECONDS = 57600

function buildFinishedSession(): FinishedFocusSession {
  const targetMinutes = Math.max(1, state.activeMinutes || state.preset)
  const planned = targetMinutes * 60
  // Real accumulated pauses only. Deriving this from "seconds past the deadline"
  // reported a sleeping tab as hours of pause, which pushed actual_seconds over
  // the server cap and made the completion call 422.
  const pausedSeconds = Math.min(MAX_WALL_SECONDS, Math.max(0, state.pausedSeconds))
  const elapsed = state.startedAtMs ? Math.max(0, Math.round((Date.now() - state.startedAtMs) / 1000)) : planned
  const focusSeconds = Math.max(1, Math.min(planned, elapsed - pausedSeconds))
  return {
    minutes: Math.max(1, Math.ceil(focusSeconds / 60)),
    label: state.label,
    targetMinutes,
    actualSeconds: Math.min(MAX_WALL_SECONDS, focusSeconds + pausedSeconds),
    focusSeconds,
    pausedSeconds,
    startedAt: state.startedAtMs ? new Date(state.startedAtMs).toISOString() : null,
    endedAt: new Date().toISOString(),
  }
}

/**
 * Record a finished session durably, then hand it to whoever is listening.
 * The draft is written before anything else because it is the only copy that
 * survives a reload; the consumer clears it once the server has confirmed.
 */
function commitFinishedSession(session: FinishedFocusSession): void {
  try { localStorage.setItem(COMPLETED_SESSION_KEY, JSON.stringify(session)) } catch { /* storage unavailable */ }
  state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0, startedAtMs: null, pausedSeconds: 0, focusSeconds: 0, finished: session }
  publish()
  updateTitle()
  completionListeners.forEach((listener) => listener(session))
  state = { ...state, finished: null }
}

function handleExpiry(): void {
  startFocusAlarm()
  commitFinishedSession(buildFinishedSession())
}

function engineTick(): void {
  if (state.status !== 'running' || !state.deadlineMs) return
  const remaining = Math.round((state.deadlineMs - Date.now()) / 1000)
  if (remaining <= 0) {
    handleExpiry()
    return
  }
  if (remaining !== state.remainingSec) {
    state = { ...state, remainingSec: remaining }
    notify()
  }
}

let engineTimer: number | null = null

/** Install the 1s engine that ticks the shared timer + tab title. */
export function initFocusTimerEngine(): void {
  if (initialized) return
  initialized = true
  const persisted = readPersisted()
  if (persisted) {
    state = persisted
    if (state.status === 'running' && state.deadlineMs && state.deadlineMs <= Date.now()) {
      // The tab slept past the deadline while we were away. Resetting to idle
      // here threw the session away with no completion event and no draft, so a
      // reload was unconditional data loss. Commit it instead.
      commitFinishedSession(buildFinishedSession())
    }
  }
  engineTimer = window.setInterval(engineTick, 1000)
  window.addEventListener('focus', () => {
    if (state.status === 'running') engineTick()
  })
}

/** Subscribe to shared focus timer state (React 18/19 external store). */
export function useFocusTimer(): FocusTimerState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function getSnapshot(): FocusTimerState {
  return state
}

export const focusTimerEngineActive = () => engineTimer !== null
