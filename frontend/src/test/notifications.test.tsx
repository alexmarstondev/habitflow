import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithQuery as render } from './utils'
import SettingsPage from '../views/SettingsPage'
import {
  dateKeyOf,
  dueReminders,
  firedKey,
  hasFired,
  markFired,
  normalizeReminder,
  pruneFired,
  type FiredStore,
} from '../lib/reminders'
import {
  browserNotificationPermission,
  requestBrowserNotificationPermission,
  showBrowserNotification,
} from '../lib/notify'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getMe: vi.fn().mockResolvedValue({ display_name: '', user_id: '1' }),
    getLinkStatus: vi.fn().mockResolvedValue(null),
  }
})

/**
 * Habit reminders were a field with no delivery on the web: the editor stored
 * `reminder`, the backend scheduler only ever talked to Telegram, and Settings
 * said so. These tests pin the three things that keep the new web delivery
 * honest:
 *
 *  1. timing — only a real HH:MM fires, inside a bounded window, never for a
 *     habit that is already done or not scheduled today;
 *  2. dedupe — one notification per habit per local day, even across reloads;
 *  3. permission — the UI reports the browser's actual state and never claims
 *     a grant that did not happen. Background delivery is deliberately absent
 *     from every assertion, because it does not exist.
 */

const at = (hours: number, minutes: number) => new Date(2026, 11, 4, hours, minutes, 0)

describe('reminder timing', () => {
  it('accepts only a real 24-hour HH:MM', () => {
    expect(normalizeReminder('7:05')).toBe('07:05')
    expect(normalizeReminder(' 23:59 ')).toBe('23:59')
    expect(normalizeReminder('00:00')).toBe('00:00')
    expect(normalizeReminder('24:00')).toBeNull()
    expect(normalizeReminder('07:60')).toBeNull()
    expect(normalizeReminder('')).toBeNull()
    expect(normalizeReminder(null)).toBeNull()
    expect(normalizeReminder(undefined)).toBeNull()
    expect(normalizeReminder('هر روز')).toBeNull()
  })

  it('fires inside the window and not a minute outside it', () => {
    const habits = [{ id: 'a', name: 'آب', reminder: '07:05' }]
    expect(dueReminders(habits, at(7, 5)).map((h) => h.id)).toEqual(['a'])
    expect(dueReminders(habits, at(7, 10)).map((h) => h.id)).toEqual(['a'])
    expect(dueReminders(habits, at(7, 11))).toEqual([])
    expect(dueReminders(habits, at(7, 4))).toEqual([])
  })

  it('never fires for a habit that needs nothing', () => {
    const habits = [
      { id: 'done', name: 'انجام‌شده', reminder: '07:05', completed: true },
      { id: 'off', name: 'امروز نوبتش نیست', reminder: '07:05', dueToday: false },
      { id: 'none', name: 'بدون یادآور', reminder: '' },
      { id: 'junk', name: 'مقدار خراب', reminder: 'ساعت ۷' },
      { id: 'due', name: 'در نوبت', reminder: '07:05', completed: false, dueToday: true },
    ]
    expect(dueReminders(habits, at(7, 5)).map((h) => h.id)).toEqual(['due'])
  })

  it('uses the local calendar day as the dedupe date', () => {
    expect(dateKeyOf(at(0, 30))).toBe('2026-12-04')
    expect(dateKeyOf(at(23, 59))).toBe('2026-12-04')
  })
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

describe('once per habit per day', () => {
  it('remembers a fired reminder for the same day only', () => {
    const store = memStore()
    const key = firedKey('2026-12-04', 'habit-1')
    expect(hasFired(store, key)).toBe(false)
    markFired(store, '2026-12-04', 'habit-1')
    expect(hasFired(store, key)).toBe(true)
    expect(hasFired(store, firedKey('2026-12-05', 'habit-1'))).toBe(false)
  })

  it('prunes keys from other days instead of growing forever', () => {
    const store = memStore()
    markFired(store, '2026-12-01', 'a')
    markFired(store, '2026-12-02', 'a')
    markFired(store, '2026-12-04', 'a')
    pruneFired(store, '2026-12-04')
    expect(store.data.size).toBe(1)
    expect(hasFired(store, firedKey('2026-12-04', 'a'))).toBe(true)
  })
})

type FakeNotification = {
  permission: string
  requestPermission?: () => Promise<string>
}

/**
 * A stand-in for the browser's `Notification`. It behaves like a real browser
 * in one respect that matters: after `requestPermission()` resolves, the static
 * `permission` reflects the answer — which is exactly what a granted prompt does
 * on a live page, and what the Settings UI re-reads.
 */
function stubNotification(stub: Partial<FakeNotification> & { permission?: string }, impl?: () => void) {
  const Ctor = function (this: unknown) {
    impl?.()
    return {} as unknown
  } as unknown as { new (title: string, options?: unknown): unknown }
  Object.assign(Ctor, stub)
  if (typeof stub.requestPermission === 'function') {
    const answer = stub.requestPermission
    ;(Ctor as unknown as FakeNotification).requestPermission = async () => {
      const result = await answer()
      ;(Ctor as unknown as FakeNotification).permission = result
      return result
    }
  }
  Object.defineProperty(window, 'Notification', { value: Ctor, configurable: true, writable: true })
}

describe('browser permission', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'Notification')
  })

  it('reports unsupported when the API does not exist', () => {
    Reflect.deleteProperty(window, 'Notification')
    expect(browserNotificationPermission()).toBe('unsupported')
  })

  it('maps the browser state without inventing one', () => {
    stubNotification({ permission: 'default' })
    expect(browserNotificationPermission()).toBe('default')
    stubNotification({ permission: 'denied' })
    expect(browserNotificationPermission()).toBe('denied')
    stubNotification({ permission: 'granted' })
    expect(browserNotificationPermission()).toBe('granted')
  })

  it('does not prompt again once the browser has decided', async () => {
    const requestPermission = vi.fn().mockResolvedValue('granted')
    stubNotification({ permission: 'denied', requestPermission })
    await expect(requestBrowserNotificationPermission()).resolves.toBe('denied')
    expect(requestPermission).not.toHaveBeenCalled()
  })

  it('returns whatever the browser answered to a real prompt', async () => {
    stubNotification({ permission: 'default', requestPermission: vi.fn().mockResolvedValue('granted') })
    await expect(requestBrowserNotificationPermission()).resolves.toBe('granted')
    expect(browserNotificationPermission()).toBe('granted')
  })

  it('refuses to show anything without a grant', async () => {
    stubNotification({ permission: 'default' })
    await expect(showBrowserNotification('عنوان', 'متن', 'tag-1')).resolves.toBe(false)
  })

  it('shows through the constructor when no service worker is registered', async () => {
    let raised = 0
    stubNotification({ permission: 'granted' }, () => { raised += 1 })
    await expect(showBrowserNotification('عنوان', 'متن', 'tag-1')).resolves.toBe(true)
    expect(raised).toBe(1)
  })

  it('reports false when the browser cannot raise one at all', async () => {
    stubNotification({ permission: 'granted' }, () => { throw new Error('denied on Android') })
    await expect(showBrowserNotification('عنوان', 'متن', 'tag-1')).resolves.toBe(false)
  })
})

describe('Settings → notifications', () => {
  beforeEach(() => {
    stubNotification({
      permission: 'default',
      requestPermission: vi.fn().mockResolvedValue('granted'),
    })
  })

  afterEach(() => {
    cleanup()
    Reflect.deleteProperty(window, 'Notification')
  })

  it('offers the grant, then reports the real state and the honest limit', async () => {
    render(<SettingsPage collapsed={false} onCollapseChange={() => undefined} section="notifications" />)

    expect(await screen.findByText('در انتظار مجوز')).toBeTruthy()
    const button = screen.getByRole('button', { name: /فعال‌سازی/ })
    fireEvent.click(button)

    await waitFor(() => expect(screen.getByText('فعال')).toBeTruthy())
    const hint = screen.getByText(/یادآور عادت‌ها به شکل اعلان سیستمی نمایش داده می‌شود/)
    expect(hint.textContent).toContain('باز است')
    // The page must never promise delivery while the app is closed.
    expect(hint.textContent).not.toContain('در پس‌زمینه فعال')
  })
})
