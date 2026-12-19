import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ReminderBanner } from '../components/ReminderBanner'
import {
  SNOOZE_MINUTES,
  clearSnooze,
  dateKeyOf,
  firedKey,
  getSnoozeUntil,
  hasFired,
  markFired,
  pruneFired,
  snoozeKey,
  snoozeReminder,
  type FiredStore,
} from '../lib/reminders'
import { useReminders } from '../lib/useReminders'
import { getHabits } from '../api'
import en from '../i18n/en'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getHabits: vi.fn(),
  }
})

function memStore(): FiredStore & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    get length() { return data.size },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => (data.has(key) ? data.get(key)! : null),
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
  }
}

const nowAt = (hours: number, minutes: number) => new Date(2026, 11, 19, hours, minutes, 0)
const hhmm = (date: Date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

describe('reminder snooze state', () => {
  it('stores a ten-minute snooze per habit and day, and clears it', () => {
    const store = memStore()
    const now = nowAt(7, 5)
    const until = snoozeReminder(store, '2026-12-19', 'h1', now)
    expect(SNOOZE_MINUTES).toBe(10)
    expect(until).toBe(now.getTime() + 10 * 60_000)
    expect(getSnoozeUntil(store, '2026-12-19', 'h1')).toBe(until)
    expect(store.data.has(snoozeKey('2026-12-19', 'h1'))).toBe(true)
    expect(getSnoozeUntil(store, '2026-12-19', 'h2')).toBeNull()

    clearSnooze(store, '2026-12-19', 'h1')
    expect(getSnoozeUntil(store, '2026-12-19', 'h1')).toBeNull()
  })

  it('prunes yesterday’s snoozes along with yesterday’s fired keys, and reports refused storage', () => {
    const store = memStore()
    markFired(store, '2026-12-18', 'old')
    snoozeReminder(store, '2026-12-18', 'old', nowAt(7, 5))
    markFired(store, '2026-12-19', 'today')
    snoozeReminder(store, '2026-12-19', 'today', nowAt(7, 5))
    pruneFired(store, '2026-12-19')
    expect(hasFired(store, firedKey('2026-12-18', 'old'))).toBe(false)
    expect(getSnoozeUntil(store, '2026-12-18', 'old')).toBeNull()
    expect(store.data.size).toBe(2)

    const blocked: FiredStore = {
      length: 0,
      key: () => null,
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') },
    }
    expect(snoozeReminder(blocked, '2026-12-19', 'h1', nowAt(7, 5))).toBeNull()
    expect(getSnoozeUntil(blocked, '2026-12-19', 'h1')).toBeNull()
  })
})

describe('reminder banner actions', () => {
  afterEach(() => cleanup())

  it('offers snooze and dismiss without making the copy itself a dismiss button', () => {
    const onSnooze = vi.fn()
    const onDismiss = vi.fn()
    render(
      <ReminderBanner
        notice={{ id: 'h1', name: 'آب خوردن', reminder: '07:30', day: '2026-12-19' }}
        onSnooze={onSnooze}
        onDismiss={onDismiss}
      />,
    )

    expect(screen.getByRole('status').textContent).toContain('آب خوردن')
    expect(screen.getByRole('status').textContent).toContain('07:30')
    const snooze = screen.getByRole('button', { name: '۱۰ دقیقه دیگر' })
    expect(snooze.closest('.reminder-banner')).toBeTruthy()
    fireEvent.click(snooze)
    expect(onSnooze).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'بستن یادآوری' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)

    // The two new actions and their feedback are translated for English mode.
    expect(en['۱۰ دقیقه دیگر']).toBe('Snooze 10 min')
    expect(en['بستن یادآوری']).toBe('Dismiss reminder')
    expect(en['یادآوری ۱۰ دقیقه دیگر دوباره می‌آید.']).toBe('The reminder will come back in 10 minutes.')
    expect(en['ذخیرهٔ یادآوری ممکن نشد؛ حافظهٔ مرورگر در دسترس نیست.']).toContain('browser storage')
  })
})

describe('snooze in the polling hook', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(getHabits).mockReset()
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('stays quiet while a snooze is pending, then re-delivers once after it expires', async () => {
    const now = new Date()
    const today = dateKeyOf(now)
    const time = hhmm(now)
    vi.mocked(getHabits).mockResolvedValue({
      habits: [{
        id: 'snooze-h1',
        name: 'مدیتیشن',
        schedule: { type: 'daily' },
        reminder: time,
        period: { done_today: false, due_today: true },
      }],
    } as unknown as Awaited<ReturnType<typeof getHabits>>)

    const events: { id: string; name: string; reminder?: string | null; day: string }[] = []
    const onReminder = (event: Event) => {
      events.push((event as CustomEvent<{ id: string; name: string; reminder?: string | null; day: string }>).detail)
    }
    window.addEventListener('zentra:reminder', onReminder)

    // Pending snooze: the minute tick sees the habit due, but must not ping.
    localStorage.setItem(snoozeKey(today, 'snooze-h1'), String(now.getTime() + 10 * 60_000))
    const pending = render(<ReminderProbe />)
    await waitFor(() => expect(getHabits).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(events).toHaveLength(0)
    pending.unmount()

    // Expired snooze: deliver even though the day's fired key is already set.
    markFired(localStorage, today, 'snooze-h1')
    localStorage.setItem(snoozeKey(today, 'snooze-h1'), String(now.getTime() - 60_000))
    render(<ReminderProbe />)
    await waitFor(() => expect(events).toHaveLength(1))
    expect(events[0]).toEqual({ id: 'snooze-h1', name: 'مدیتیشن', reminder: time, day: today })
    expect(getSnoozeUntil(localStorage, today, 'snooze-h1')).toBeNull()
    window.removeEventListener('zentra:reminder', onReminder)
  })

  it('drops an expired snooze for a habit that is already done without pinging', async () => {
    const now = new Date()
    const today = dateKeyOf(now)
    vi.mocked(getHabits).mockResolvedValue({
      habits: [{
        id: 'snooze-done',
        name: 'مطالعه',
        schedule: { type: 'daily' },
        reminder: hhmm(now),
        period: { done_today: true, due_today: true },
      }],
    } as unknown as Awaited<ReturnType<typeof getHabits>>)
    localStorage.setItem(snoozeKey(today, 'snooze-done'), String(now.getTime() - 60_000))

    const received: string[] = []
    const onReminder = (event: Event) => {
      received.push((event as CustomEvent<{ id: string }>).detail.id)
    }
    window.addEventListener('zentra:reminder', onReminder)
    render(<ReminderProbe />)
    await waitFor(() => expect(getHabits).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(received).toHaveLength(0)
    window.removeEventListener('zentra:reminder', onReminder)
  })
})

function ReminderProbe() {
  useReminders(true)
  return null
}
