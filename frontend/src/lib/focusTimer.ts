import { useSyncExternalStore } from 'react'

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

const FOCUS_ALARM_KEY = 'zentra-focus-alarm-v1'
let alarmContext: AudioContext | null = null
let alarmInterval: number | null = null

export function getFocusAlarm(): FocusAlarmKey {
  try {
    const value = localStorage.getItem(FOCUS_ALARM_KEY)
    return value === 'bell' || value === 'digital' || value === 'soft' ? value : 'chime'
  } catch { return 'chime' }
}

export function setFocusAlarm(alarm: FocusAlarmKey): void {
  try { localStorage.setItem(FOCUS_ALARM_KEY, alarm) } catch { /* storage unavailable */ }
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
      gain.gain.exponentialRampToValueAtTime(0.22, start + i * 0.12 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.12 + 0.4)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start + i * 0.12)
      osc.stop(start + i * 0.12 + 0.42)
    })
  })
}

export function previewFocusAlarm(alarm: FocusAlarmKey): void {
  stopFocusAlarm()
  const ctx = alarmContextOrNull()
  if (!ctx) return
  playAlarmBurst(alarm, ctx)
  window.setTimeout(() => {
    if (alarmInterval === null && alarmContext === ctx) {
      void ctx.close()
      alarmContext = null
    }
  }, 2200)
}

export function acknowledgeFocusAlarm(): void {
  stopFocusAlarm()
}

function startFocusAlarm(alarm: FocusAlarmKey = getFocusAlarm()): void {
  stopFocusAlarm()
  const ctx = alarmContextOrNull()
  if (!ctx) return
  playAlarmBurst(alarm, ctx)
  alarmInterval = window.setInterval(() => {
    if (alarmContext) playAlarmBurst(alarm, alarmContext)
  }, 2400)
}

function stopFocusAlarm(): void {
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
  const wasRunning = state.status === 'running'
  const remaining = wasRunning
    ? Math.max(0, Math.round(((state.deadlineMs ?? Date.now()) - Date.now()) / 1000))
    : state.remainingSec
  const targetMinutes = state.activeMinutes || state.preset
  const elapsedSeconds = state.startedAtMs ? Math.round((Date.now() - state.startedAtMs) / 1000) : targetMinutes * 60 - remaining
  const actualSeconds = Math.max(1, elapsedSeconds)
  const focusSeconds = state.startedAtMs ? Math.max(1, elapsedSeconds - state.pausedSeconds) : actualSeconds
  const minutes = Math.max(1, Math.ceil(focusSeconds / 60))
  const label = state.label
  const session = { minutes, label, targetMinutes, actualSeconds, focusSeconds, pausedSeconds: state.pausedSeconds, startedAt: state.startedAtMs ? new Date(state.startedAtMs).toISOString() : null, endedAt: new Date().toISOString() }
  state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0, startedAtMs: null, pausedSeconds: 0, focusSeconds: 0, finished: null }
  publish()
  updateTitle()
  return session
}

function handleExpiry(): void {
  startFocusAlarm()
  const targetMinutes = Math.max(1, state.activeMinutes || state.preset)
  const pausedSeconds = state.startedAtMs ? Math.max(0, Math.round((Date.now() - state.startedAtMs) / 1000) - targetMinutes * 60) : state.pausedSeconds
  const session = { minutes: targetMinutes, label: state.label, targetMinutes, actualSeconds: targetMinutes * 60 + pausedSeconds, focusSeconds: targetMinutes * 60, pausedSeconds, startedAt: state.startedAtMs ? new Date(state.startedAtMs).toISOString() : null, endedAt: new Date().toISOString() }
  try { localStorage.setItem('zentra-focus-completed-v1', JSON.stringify(session)) } catch { /* storage unavailable */ }
  state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0, startedAtMs: null, pausedSeconds: 0, focusSeconds: 0, finished: session }
  publish()
  updateTitle()
  completionListeners.forEach((listener) => listener(session))
  state = { ...state, finished: null }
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
      state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0, startedAtMs: null, pausedSeconds: 0, focusSeconds: 0, finished: null }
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
