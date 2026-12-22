/**
 * PWA lifecycle seams (audit D9) — the two moments the browser offers
 * something the app should act on:
 *
 *  1. install: Chromium fires `beforeinstallprompt` once the app meets the
 *     installability criteria (manifest + service worker + HTTPS). The event
 *     is deferred (`preventDefault`) so the *app* decides when to ask:
 *     Settings → درباره renders «نصب برنامه» only while an offer is on the
 *     table. iOS Safari never fires it — it gets the standalone experience
 *     through the apple-* meta tags in index.html instead, never a dead
 *     button that cannot work.
 *
 *  2. update: public/sw.js `skipWaiting()`s, so a redeployed worker claims
 *     open tabs on its own. The first claim (no controller yet) is just the
 *     shell starting; any later `controllerchange` means new assets are live
 *     while this tab still runs old ones — App shows a reload toast when it
 *     sees `UPDATE_READY_EVENT`, on the user's call rather than mid-typing.
 */

/** Window event: a newer build has taken over the tab; offer a reload. */
export const UPDATE_READY_EVENT = 'zentra:app-update'

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// One deferred offer at a time; Chromium invalidates the event once prompt()
// has been called, so it is one-shot by nature, not by policy.
let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<(available: boolean) => void>()

function notify(): void {
  for (const listener of listeners) listener(deferred !== null)
}

/** Wire once at boot (main.tsx). Without the browser event it is a no-op. */
export function initInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // the app asks — not the browser's mini-infobar
    deferred = event as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
}

/** Settings subscribes; the callback fires immediately with the current state. */
export function subscribeInstallPrompt(listener: (available: boolean) => void): () => void {
  listeners.add(listener)
  listener(deferred !== null)
  return () => {
    listeners.delete(listener)
  }
}

/** One-shot prompt; `unavailable` whenever there is no live offer to spend. */
export async function promptInstall(): Promise<InstallOutcome> {
  const event = deferred
  if (!event) return 'unavailable'
  deferred = null
  notify()
  try {
    await event.prompt()
    const { outcome } = await event.userChoice
    return outcome
  } catch {
    return 'unavailable'
  }
}

/**
 * Announce service-worker takeovers as `UPDATE_READY_EVENT`.
 * `hadController` is what separates the first claim (silent — nothing is
 * stale yet) from a replacement (this tab must refresh to catch up).
 */
export function initUpdateWatcher(): void {
  const worker = navigator.serviceWorker
  if (!worker) return
  let hadController = Boolean(worker.controller)
  worker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true
      return
    }
    window.dispatchEvent(new CustomEvent(UPDATE_READY_EVENT))
  })
}
