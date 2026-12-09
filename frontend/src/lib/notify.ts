/**
 * System (browser) notifications — the permission half of habit reminders.
 *
 * Scope is deliberately narrow and honest: this can only raise a notification
 * while a Zentra tab is alive. There is no push service, no background worker
 * and no server-side delivery behind it, so nothing in this file may imply
 * "you will be notified when the app is closed". Settings says that out loud.
 *
 * Two delivery paths, in order:
 *  1. the service worker (registered in production by `main.tsx`) — the only way
 *     mobile Chrome/Android can raise a notification at all;
 *  2. the `Notification` constructor — desktop browsers where no worker is
 *     registered (e.g. a local dev build).
 * Both are wrapped because a denied permission or a missing worker must degrade
 * to "no notification" and report that truthfully, never throw into the app.
 */

import { normalizeReminder } from './reminders'

export type BrowserPermission = 'unsupported' | 'default' | 'granted' | 'denied'

function mapPermission(value: string): BrowserPermission {
  if (value === 'granted') return 'granted'
  if (value === 'denied') return 'denied'
  return 'default'
}

/** Current permission, including `unsupported` where the API does not exist. */
export function browserNotificationPermission(): BrowserPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  try {
    return mapPermission(window.Notification.permission)
  } catch {
    return 'unsupported'
  }
}

/**
 * Ask for permission. Returns the state afterwards, which is the only thing a
 * caller may trust: browsers may resolve without ever prompting (Safari-style
 * behaviour) and a denied prompt can never be re-raised from script.
 */
export async function requestBrowserNotificationPermission(): Promise<BrowserPermission> {
  const before = browserNotificationPermission()
  if (before === 'unsupported' || before !== 'default') return before
  try {
    const result = await window.Notification.requestPermission()
    return mapPermission(result)
  } catch {
    // A throw here means the browser refused the gesture; re-read the real state
    // rather than inventing one.
    return browserNotificationPermission()
  }
}

/**
 * Ask for permission at the moment a habit carrying a reminder is saved. The
 * save click is a user gesture — the one context where browsers actually raise
 * the prompt; a request from a timer or a page load resolves `default` silently
 * and the reminder field stays a dead promise (the buried-Settings-gap that
 * made "reminders" feel fake). Fire-and-forget on purpose: a save must never
 * wait on a prompt the user is free to ignore, and a real grant nudges the
 * scheduler so the first reminder works without waiting for the next tick.
 */
export function askReminderPermission(reminder?: string | null): void {
  if (!normalizeReminder(reminder)) return // no deliverable time → nothing to grant
  if (browserNotificationPermission() !== 'default') return // granted: done; denied/unsupported: un-askable
  void requestBrowserNotificationPermission().then((next) => {
    if (next === 'granted') window.dispatchEvent(new Event('zentra:permission'))
  })
}

/**
 * Show one notification. Returns true only if some delivery path accepted it —
 * false means "nothing was shown", which callers use to avoid marking a
 * reminder as delivered.
 */
export async function showBrowserNotification(
  title: string,
  body: string,
  tag: string,
): Promise<boolean> {
  if (browserNotificationPermission() !== 'granted') return false

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      if (registration) {
        await registration.showNotification(title, {
          body,
          tag,
          icon: '/logo-512.png',
          badge: '/logo-512.png',
        })
        return true
      }
    } catch {
      // No worker (dev build) or a worker that cannot show one — fall through
      // to the direct constructor instead of reporting a false failure.
    }
  }

  try {
    new window.Notification(title, { body, tag, icon: '/logo-512.png' })
    return true
  } catch {
    // Mobile Chrome reaches this line and throws: no worker registered there.
    // Report honestly that nothing was shown.
    return false
  }
}
