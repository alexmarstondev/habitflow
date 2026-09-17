import { useSyncExternalStore } from 'react'

export type FocusPhase = 'idle' | 'running' | 'paused'

export type FocusTimerState = {
  status: FocusPhase
  preset: number
  label: string
  activeMinutes: number
  deadlineMs: number | null
  remainingSec: number
}

export const FOCUS_STORAGE_KEY = 'zentra-focus-shared-v1'
export const FOCUS_EVENT = 'zentra-focus-change'
type Listener = (state: FocusTimerState) => void

let state: FocusTimerState = { status: 'idle', preset: 25, label: '', activeMinutes: 25, deadlineMs: null, remainingSec: 0 }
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
    }
  } catch { return null }
}

function playFocusAlarm(): void {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    const ctx = new Ctor()
    void ctx.resume()
    const now = ctx.currentTime + 0.03
    const pairs: Array<[number, number]> = [[880, 1320], [880, 1320], [990, 1480]]
    pairs.forEach(([low, high], index) => {
      const start = now + index * 0.42
      ;[low, high].forEach((freq, i) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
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
    window.setTimeout(() => void ctx.close(), 2200)
  } catch { /* audio unavailable */ }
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
  const mins = Math.min(480, Math.max(1, Math.round(minutes)))
  state = { status: 'running', preset: mins, label, activeMinutes: mins, deadlineMs: Date.now() + mins * 60_000, remainingSec: mins * 60 }
  publish()
  updateTitle()
}

export function pauseFocusTimer(): void {
  if (state.status !== 'running') return
  state = {
    ...state,
    status: 'paused',
    remainingSec: Math.max(0, Math.round(((state.deadlineMs ?? Date.now()) - Date.now()) / 1000)),
    deadlineMs: null,
  }
  publish()
  updateTitle()
}

export function resumeFocusTimer(): void {
  if (state.status !== 'paused') return
  const remaining = Math.max(1, state.remainingSec)
  state = { ...state, status: 'running', deadlineMs: Date.now() + remaining * 1000 }
  publish()
  updateTitle()
}

export function cancelFocusTimer(): void {
  state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0 }
  publish()
  updateTitle()
}

export type FinishedFocusSession = {
  minutes: number
  label: string
}

export function stopFocusTimer(): FinishedFocusSession | null {
  if (state.status === 'idle') return null
  const wasRunning = state.status === 'running'
  const remaining = wasRunning
    ? Math.max(0, Math.round(((state.deadlineMs ?? Date.now()) - Date.now()) / 1000))
    : state.remainingSec
  const elapsedSec = Math.max(60, (state.activeMinutes || state.preset) * 60 - remaining)
  const minutes = Math.max(1, Math.round(elapsedSec / 60))
  state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0 }
  publish()
  updateTitle()
  return { minutes, label: stateLabel() }
}

function stateLabel(): string {
  return state.label
}

function handleExpiry(): void {
  playFocusAlarm()
  state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0 }
  publish()
  updateTitle()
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
      state = { status: 'idle', preset: state.preset, label: '', activeMinutes: state.preset, deadlineMs: null, remainingSec: 0 }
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
