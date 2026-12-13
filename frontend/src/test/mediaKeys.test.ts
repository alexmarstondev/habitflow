/**
 * Hardware media keys (desktop shell → lib/mediaKeys.ts): one policy —
 * `next` always drives the radio; `play-pause` takes whatever is running:
 * the radio while it plays, otherwise the focus session, otherwise the radio
 * (starts the last station).
 *
 * The focus half has two paths: FocusPage (when mounted) marks the event
 * handled and owns the real pause/resume; without it, the shell-side handler
 * mirrors FocusPage's rule — server first, store only if the call succeeded.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FOCUS_TOGGLE_EVENT, initMediaKeys, type MediaKey } from '../lib/mediaKeys'
import {
  emitRadioState, RADIO_COMMAND_EVENT, type RadioCommand, type RadioStateEventDetail,
} from '../lib/radio'
import { cancelFocusTimer, getFocusTimerState, startFocusTimer } from '../lib/focusTimer'
import { getActiveFocusSession, pauseFocusSession, resumeFocusSession, type FocusSession } from '../api'
import type { ZentraDesktop } from '../lib/desktop'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  getActiveFocusSession: vi.fn(),
  pauseFocusSession: vi.fn(),
  resumeFocusSession: vi.fn(),
}))

const IDLE_RADIO: RadioStateEventDetail = { stationId: 's', playing: false, track: null, loading: false }

let fire: ((key: MediaKey) => void) | undefined
let stop: (() => void) | undefined
let commands: RadioCommand[]
let onCommand: (event: Event) => void

function session(id: string) {
  return { id } as unknown as FocusSession
}

describe('media keys', () => {
  beforeEach(() => {
    commands = []
    onCommand = (event) => commands.push((event as CustomEvent<RadioCommand>).detail)
    window.addEventListener(RADIO_COMMAND_EVENT, onCommand)
    vi.mocked(getActiveFocusSession).mockResolvedValue({ session: null })
    vi.mocked(pauseFocusSession).mockReset()
    vi.mocked(resumeFocusSession).mockReset()
    window.zentraDesktop = {
      platform: 'win32',
      onMediaKey: (handler: (key: MediaKey) => void) => { fire = handler; return () => { fire = undefined } },
    } as unknown as ZentraDesktop
    stop = initMediaKeys()
    // The bridge's radio-playing flag is module state — reset it per test.
    emitRadioState(IDLE_RADIO)
  })

  afterEach(() => {
    stop?.()
    window.removeEventListener(RADIO_COMMAND_EVENT, onCommand)
    cancelFocusTimer()
    delete window.zentraDesktop
    fire = undefined
  })

  it('next always cycles the radio station, whatever else is running', () => {
    startFocusTimer(25)
    fire!('next')
    expect(commands).toEqual([{ type: 'next' }])
  })

  it('play-pause is the radio play button when nothing else runs', () => {
    fire!('play-pause')
    expect(commands).toEqual([{ type: 'toggle' }])
  })

  it('the playing radio wins over a running focus session', () => {
    emitRadioState({ ...IDLE_RADIO, playing: true })
    startFocusTimer(25)
    fire!('play-pause')
    expect(commands).toEqual([{ type: 'toggle' }])
    expect(getFocusTimerState().status).toBe('running') // focus untouched
  })

  it('without FocusPage mounted, pauses the server session and the store', async () => {
    startFocusTimer(25)
    vi.mocked(getActiveFocusSession).mockResolvedValue({ session: session('s1') })
    fire!('play-pause')
    await vi.waitFor(() => expect(getFocusTimerState().status).toBe('paused'))
    expect(pauseFocusSession).toHaveBeenCalledWith('s1')
  })

  it('leaves everything alone when the server says no — the server is the source of truth', async () => {
    startFocusTimer(25)
    vi.mocked(getActiveFocusSession).mockRejectedValue(new Error('offline'))
    fire!('play-pause')
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(getFocusTimerState().status).toBe('running')
    expect(pauseFocusSession).not.toHaveBeenCalled()
  })

  it('defers to FocusPage when it marks the event handled', () => {
    startFocusTimer(25)
    vi.mocked(getActiveFocusSession).mockResolvedValue({ session: session('s1') })
    let handled = 0
    const owner = (event: Event) => { event.preventDefault(); handled += 1 }
    window.addEventListener(FOCUS_TOGGLE_EVENT, owner)
    fire!('play-pause')
    window.removeEventListener(FOCUS_TOGGLE_EVENT, owner)
    expect(handled).toBe(1)
    expect(pauseFocusSession).not.toHaveBeenCalled()
    expect(getFocusTimerState().status).toBe('running')
  })
})
