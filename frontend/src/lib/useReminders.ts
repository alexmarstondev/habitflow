import { useEffect } from 'react'
import { getHabits, type HabitWithSchedule } from '../api'
import { browserNotificationPermission, showBrowserNotification } from './notify'
import { dateKeyOf, dueReminders, firedKey, hasFired, markFired, type ReminderHabit } from './reminders'

/**
 * Raises a system notification for each habit whose reminder time arrives while
 * Zentra is open in this tab.
 *
 * Delivery model (what this does NOT do, stated once and enforced here):
 *  - it polls only while permission is granted, so a visitor who never opts in
 *    costs zero requests;
 *  - it wakes on tab-focus and on a minute interval, covering a throttled
 *    background tab without pretending to be a background service;
 *  - it never fires twice for the same habit on the same local day (see
 *    `reminders.ts`), and never for a habit already completed today.
 *
 * `zentra:permission` is dispatched by Settings after a grant, so the user does
 * not have to wait for the next tick to see the feature they just enabled.
 */
const TICK_MS = 60_000

function toReminderHabit(habit: HabitWithSchedule): ReminderHabit {
  return {
    id: habit.id,
    name: habit.name,
    reminder: habit.reminder,
    completed: habit.period?.done_today ?? habit.completed ?? false,
    dueToday: habit.period?.due_today,
  }
}

export function useReminders(active: boolean): void {
  useEffect(() => {
    if (!active) return

    let cancelled = false

    async function tick(): Promise<void> {
      if (cancelled) return
      if (browserNotificationPermission() !== 'granted') return

      let habits: ReminderHabit[]
      try {
        const response = await getHabits()
        habits = response.habits.map(toReminderHabit)
      } catch {
        // Transient transport failure: the next tick retries. A reminder that
        // slips past a failed fetch is not worth surfacing an error toast for —
        // it would fire on the following minute while the window still holds.
        return
      }
      if (cancelled) return

      const now = new Date()
      const today = dateKeyOf(now)
      for (const habit of dueReminders(habits, now)) {
        const key = firedKey(today, habit.id)
        if (hasFired(window.localStorage, key)) continue
        const sent = await showBrowserNotification(
          'یادآوری زنترا',
          `${habit.name} — موعد یادآوری ${habit.reminder} رسید.`,
          `zentra-reminder:${today}:${habit.id}`,
        )
        // Only a delivered notification burns the once-a-day key; a failed
        // delivery stays eligible so the next tick can try again.
        if (sent) markFired(window.localStorage, today, habit.id)
      }
    }

    function onVisible(): void {
      if (document.visibilityState === 'visible') void tick()
    }

    void tick()
    const timer = window.setInterval(() => void tick(), TICK_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('zentra:permission', onVisible)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('zentra:permission', onVisible)
    }
  }, [active])
}
