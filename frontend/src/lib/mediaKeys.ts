/**
 * Hardware media keys, forwarded here by the desktop shell over IPC.
 *
 * One policy for both targets, kept in the app instead of the shell:
 *   next       → the radio's next station, always.
 *   play-pause → whatever is running: the radio while it plays, otherwise the
 *                focus session (pause/resume), otherwise the radio again
 *                (starts the last station).
 *
 * FocusPage owns the real pause/resume (server session + the page's interval
 * refs) and marks the event handled; when it is not mounted, the shared store
 * and the server session are updated here under the same rule FocusPage uses
 * — the server is the source of truth, so a failed call changes nothing.
 */
import { getActiveFocusSession, pauseFocusSession, resumeFocusSession } from '../api'
import { getFocusTimerState, pauseFocusTimer, resumeFocusTimer } from './focusTimer'
import { emitRadioCommand, RADIO_STATE_EVENT, type RadioStateEventDetail } from './radio'

/** Cancelable: FocusPage prevents it to take over the pause/resume itself. */
export const FOCUS_TOGGLE_EVENT = 'zentra:focus-toggle'

export type MediaKey = 'play-pause' | 'next'

let radioPlaying = false

async function handleMediaKey(key: MediaKey): Promise<void> {
  if (key === 'next') {
    emitRadioCommand({ type: 'next' })
    return
  }
  if (radioPlaying) {
    emitRadioCommand({ type: 'toggle' })
    return
  }
  const status = getFocusTimerState().status
  if (status === 'idle') {
    emitRadioCommand({ type: 'toggle' })
    return
  }
  // A focus session is active: FocusPage handles it when it is on screen.
  const handled = !window.dispatchEvent(new Event(FOCUS_TOGGLE_EVENT, { cancelable: true }))
  if (handled) return
  // Otherwise mirror its server + store update here.
  try {
    const { session } = await getActiveFocusSession()
    if (session) {
      if (status === 'running') await pauseFocusSession(session.id)
      else await resumeFocusSession(session.id)
    }
  } catch {
    return
  }
  if (status === 'running') pauseFocusTimer()
  else resumeFocusTimer()
}

/**
 * Subscribe to the shell's media-key channel. Returns the unsubscribe, and
 * is a no-op on the web, where the bridge does not exist.
 */
export function initMediaKeys(): () => void {
  const onState = (event: Event) => {
    radioPlaying = Boolean((event as CustomEvent<RadioStateEventDetail>).detail.playing)
  }
  window.addEventListener(RADIO_STATE_EVENT, onState)
  const off = window.zentraDesktop?.onMediaKey?.(handleMediaKey)
  return () => {
    window.removeEventListener(RADIO_STATE_EVENT, onState)
    off?.()
  }
}
