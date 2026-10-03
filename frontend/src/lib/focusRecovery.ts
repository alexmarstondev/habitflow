import { completeActiveFocusSession, completeFocus } from '../api'
import { COMPLETED_SESSION_KEY, type FinishedFocusSession } from './focusTimer'

export const PENDING_FOCUS_REPORT_KEY = 'zentra-focus-pending-report-v1'
export const PENDING_FOCUS_SAVE_KEY = 'zentra-focus-pending-save-v1'

export type PendingFocusSave = FinishedFocusSession & {
  sessionId: string
  serverSessionId?: string | null
  sessionLabel: string
}

/**
 * The completed-session draft carries no id, so a retry must not mint a fresh
 * one: the backend dedupes on session id, and a new id per attempt would create
 * a duplicate row every time a draft was replayed.
 */
export function stableSessionId(session: FinishedFocusSession): string {
  const basis = `${session.startedAt ?? ''}|${session.endedAt}|${session.targetMinutes}|${session.pausedSeconds}`
  let hash = 2166136261
  for (let i = 0; i < basis.length; i += 1) hash = Math.imul(hash ^ basis.charCodeAt(i), 16777619)
  return `web-${(hash >>> 0).toString(36)}`
}

/** True while a completion still owes the server a session. */
export function hasUnsavedFocusDraft(): boolean {
  try {
    return Boolean(
      window.localStorage.getItem(COMPLETED_SESSION_KEY)
      || window.localStorage.getItem(PENDING_FOCUS_SAVE_KEY)
      || window.localStorage.getItem(PENDING_FOCUS_REPORT_KEY),
    )
  } catch { return false }
}

function normalise(parsed: Record<string, unknown>): PendingFocusSave | null {
  const session = parsed as Partial<FinishedFocusSession> & { sessionId?: unknown; serverSessionId?: unknown; sessionLabel?: unknown }
  if (typeof session.endedAt !== 'string' || typeof session.targetMinutes !== 'number') return null
  const base: FinishedFocusSession = {
    minutes: Number(session.minutes) || 1,
    label: typeof session.label === 'string' ? session.label : '',
    targetMinutes: session.targetMinutes,
    actualSeconds: Number(session.actualSeconds) || 1,
    focusSeconds: Number(session.focusSeconds) || 1,
    pausedSeconds: Number(session.pausedSeconds) || 0,
    startedAt: typeof session.startedAt === 'string' ? session.startedAt : null,
    endedAt: session.endedAt,
  }
  return {
    ...base,
    sessionId: typeof session.sessionId === 'string' && session.sessionId ? session.sessionId : stableSessionId(base),
    serverSessionId: typeof session.serverSessionId === 'string' ? session.serverSessionId : null,
    sessionLabel: typeof session.sessionLabel === 'string' ? session.sessionLabel : base.label,
  }
}

let inFlight = false

/**
 * Flush a completion the server never acknowledged.
 *
 * The draft is written before the request goes out and cleared only on a
 * confirmed response, so a crash, a closed tab or a dead network leaves it
 * behind. FocusPage picks one up on mount, but a user who never returns to
 * /focus would strand it for good - hence the app shell calls this too.
 *
 * A pending *report* is skipped: a study session is waiting on the user to type
 * test counts, and completing it without them would discard the results.
 */
export async function retryPendingFocusSaves(): Promise<void> {
  if (inFlight) return
  try {
    if (window.localStorage.getItem(PENDING_FOCUS_REPORT_KEY)) return
    const pendingSave = window.localStorage.getItem(PENDING_FOCUS_SAVE_KEY)
    const completed = window.localStorage.getItem(COMPLETED_SESSION_KEY)
    // A bare expiry draft has no mode on it, so consult the flag the session
    // start wrote - a study session still owes the user its test counts and
    // must not be completed as an ordinary one from out under them.
    const fromExpiry = !pendingSave && Boolean(completed)
    if (fromExpiry && window.localStorage.getItem('zentra-focus-mode-v1') === 'study') return

    const raw = pendingSave ?? completed
    if (!raw) return

    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return
    const input = normalise(parsed)
    if (!input) return

    inFlight = true
    if (input.serverSessionId) {
      await completeActiveFocusSession(input.serverSessionId)
    } else {
      await completeFocus({
        minutes: input.minutes, session_id: input.sessionId,
        label: input.sessionLabel || 'Focus session', category: 'focus', mode: 'simple',
        session_name: input.sessionLabel,
        target_minutes: input.targetMinutes, actual_seconds: input.actualSeconds,
        focus_seconds: input.focusSeconds, paused_seconds: input.pausedSeconds,
        started_at: input.startedAt, ended_at: input.endedAt,
      })
    }
    // Durable now - and only now - so every draft is safe to drop.
    window.localStorage.removeItem(PENDING_FOCUS_SAVE_KEY)
    window.localStorage.removeItem(COMPLETED_SESSION_KEY)
  } catch {
    // Keep the drafts: the next boot/online/focus event tries again.
  } finally {
    inFlight = false
  }
}
