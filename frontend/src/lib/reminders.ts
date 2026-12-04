/**
 * When a habit reminder should fire (pure logic, no browser APIs).
 *
 * The product previously had a `reminder` field end-to-end and delivered nothing
 * from it on the web: Settings said so honestly, but a field nobody honours is
 * a broken promise rather than a feature. This module is the decision layer —
 * "is this habit due right now?" — deliberately separated from the browser
 * permission layer (`notify.ts`) and the polling hook (`useReminders.ts`) so the
 * rules can be tested without faking a clock inside a DOM.
 *
 * Two rules carry the honesty:
 *  - only a real `HH:MM` reminder counts (no defaulting to "now" for junk data);
 *  - one notification per habit per local day, keyed by local calendar date, so
 *    a reopened tab or a backgrounded timer never nags twice.
 */

export type ReminderHabit = {
  id: string
  name: string
  /** `HH:MM`, 24-hour, as stored by the habit editor. */
  reminder?: string | null
  /** `period.done_today` from GET /api/habits — done for today. */
  completed?: boolean
  /** `period.due_today` — false means the schedule does not ask for today. */
  dueToday?: boolean
}

/** Anything shaped like `window.localStorage`; injectable so tests stay pure. */
export type FiredStore = {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const REMINDER_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)$/
const FIRED_PREFIX = 'zentra_reminder_fired_v1'

/**
 * Returns a canonical `HH:MM`, or null when the stored value is not a real
 * time. Never coerces a missing/invalid reminder into a default time: a habit
 * without a reminder must simply never notify.
 */
export function normalizeReminder(value?: string | null): string | null {
  const match = REMINDER_PATTERN.exec((value ?? '').trim())
  if (!match) return null
  return `${match[1].padStart(2, '0')}:${match[2]}`
}

export function minutesSinceMidnight(hhmm: string): number {
  const [hours, minutes] = hhmm.split(':').map(Number)
  return hours * 60 + minutes
}

/** Local calendar day — not UTC: reminders are read off the user's own clock. */
export function dateKeyOf(now: Date): string {
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function firedKey(dateKey: string, habitId: string): string {
  return `${FIRED_PREFIX}:${dateKey}:${habitId}`
}

/**
 * Habits whose reminder time is now within `windowMinutes` and that are still
 * worth nagging about: scheduled today and not yet done.
 *
 * The window absorbs polling jitter (a 60-second interval, a throttled
 * background tab, a page that just regained focus) — without it, a tab that
 * sleeps through the exact minute would either miss the reminder or, if widened
 * carelessly, fire for a time that has long passed.
 */
export function dueReminders(
  habits: ReminderHabit[],
  now: Date,
  windowMinutes = 5,
): ReminderHabit[] {
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  return habits.filter((habit) => {
    const reminder = normalizeReminder(habit.reminder)
    if (!reminder) return false
    if (habit.completed) return false
    if (habit.dueToday === false) return false
    const delta = nowMinutes - minutesSinceMidnight(reminder)
    return delta >= 0 && delta <= windowMinutes
  })
}

export function hasFired(store: FiredStore, key: string): boolean {
  try {
    return store.getItem(key) !== null
  } catch {
    // Storage can be blocked (private mode, policy). Losing dedupe means one
    // repeat notification, not a crash — say so by proceeding.
    return false
  }
}

export function markFired(store: FiredStore, dateKey: string, habitId: string): void {
  try {
    store.setItem(firedKey(dateKey, habitId), String(Date.now()))
    pruneFired(store, dateKey)
  } catch {
    // Same trade-off as hasFired: dedupe is best-effort, never fatal.
  }
}

/**
 * Drop keys from other days. The key itself already contains the date, so this
 * is a bounded sweep rather than a growth leak — a long-lived profile would
 * otherwise accumulate one key per habit per day forever.
 */
export function pruneFired(store: FiredStore, keepDateKey: string): void {
  try {
    const doomed: string[] = []
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index)
      if (key && key.startsWith(`${FIRED_PREFIX}:`) && !key.startsWith(`${FIRED_PREFIX}:${keepDateKey}:`)) {
        doomed.push(key)
      }
    }
    for (const key of doomed) store.removeItem(key)
  } catch {
    // Pruning is hygiene; failing to prune must not stop a notification.
  }
}
