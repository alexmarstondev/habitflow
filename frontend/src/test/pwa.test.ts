import { describe, expect, it, vi } from 'vitest'
import swSource from '../../public/sw.js?raw'
import manifestSource from '../../public/manifest.webmanifest?raw'
import indexHtml from '../../index.html?raw'
import mainSource from '../main.tsx?raw'
import appSource from '../App.tsx?raw'
import settingsSource from '../views/SettingsPage.tsx?raw'

/**
 * App-readiness guardrails: the pieces that make ZENTRA installable and
 * usable without a network, plus the one rule the offline layer must never
 * break — Section 5.1 says the server is the single source of truth, so a
 * service worker must never answer an `/api/*` request from cache.
 *
 * D9 (audit) adds the interactive half: iOS standalone meta tags, the
 * deferred install prompt, and the update-reload flow that tells an open
 * tab a redeploy has taken over.
 */

const manifest = JSON.parse(manifestSource) as {
  name?: string
  start_url?: string
  display?: string
  icons?: { src: string; sizes: string; purpose?: string }[]
}

describe('offline shell', () => {
  it('exposes a complete, installable web manifest', () => {
    expect(manifest.name).toBeTruthy()
    expect(manifest.start_url).toBe('/')
    expect(manifest.display).toBe('standalone')
    const icons = manifest.icons ?? []
    expect(icons.length).toBeGreaterThan(0)
    expect(icons.some((icon) => icon.sizes === '512x512')).toBe(true)
    expect(icons.some((icon) => icon.purpose === 'maskable')).toBe(true)
  })

  it('never answers /api/* from the cache (Section 5.1)', () => {
    const guard = swSource.match(/url\.pathname\.startsWith\(['"]\/api\/['"]\)\)\s*return/)
    expect(guard, 'the fetch handler must bail out before touching /api/').not.toBeNull()
    // A blanket respondWith would cache everything, API included.
    expect(swSource).not.toMatch(/respondWith\(\s*fetch\(/)
  })

  it('bails out of the API route before any respondWith call', () => {
    const handler = swSource.slice(swSource.indexOf("addEventListener('fetch'"))
    const guardIndex = handler.indexOf("/api/")
    const respondIndex = handler.indexOf('respondWith')
    expect(guardIndex, 'guard must exist').toBeGreaterThan(-1)
    expect(respondIndex, 'respondWith must exist').toBeGreaterThan(-1)
    expect(guardIndex).toBeLessThan(respondIndex)
  })

  it('precaches the app shell so a navigation can fall back offline', () => {
    expect(swSource).toContain('index.html')
    expect(swSource).toContain('caches.open')
    expect(swSource).toContain('networkFirstShell')
  })

  it('does not swallow user-facing navigation errors', () => {
    // Offline must fall back to the shell, not to a synthetic success.
    expect(swSource).toContain('Response.error()')
  })

  it('registers the worker in production builds only', () => {
    expect(mainSource).toContain("navigator.serviceWorker.register('/sw.js')")
    expect(mainSource).toContain('import.meta.env.PROD')
  })
})

describe('iOS standalone meta (D9)', () => {
  it('declares the tags Safari needs for Add to Home Screen', () => {
    expect(indexHtml).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />')
    expect(indexHtml).toContain('<meta name="mobile-web-app-capable" content="yes" />')
    expect(indexHtml).toContain('<meta name="apple-mobile-web-app-title" content="Zentra" />')
    expect(indexHtml).toContain('<link rel="apple-touch-icon" sizes="180x180"')
  })

  it('keeps the status bar out of the page (nothing pads safe-area-inset-top)', () => {
    expect(indexHtml).toMatch(/apple-mobile-web-app-status-bar-style" content="default"/)
    expect(indexHtml).not.toMatch(/status-bar-style" content="black-translucent"/)
  })
})

describe('install prompt (D9)', () => {
  it('defers the browser offer and surfaces it in Settings → درباره', () => {
    expect(mainSource).toContain('initInstallPrompt()')
    expect(settingsSource).toContain('subscribeInstallPrompt')
    expect(settingsSource).toContain('promptInstall')
    expect(settingsSource).toContain('نصب برنامه')
  })

  it('hands a live offer to subscribers and spends it exactly once', async () => {
    vi.resetModules()
    const { initInstallPrompt, subscribeInstallPrompt, promptInstall } = await import('../lib/pwa')
    initInstallPrompt()
    const seen: boolean[] = []
    const unsubscribe = subscribeInstallPrompt((available) => seen.push(available))
    expect(seen).toEqual([false])

    const prompt = vi.fn().mockResolvedValue(undefined)
    // The real API exposes userChoice as a Promise *property*, not a method —
    // count reads through a getter so the one-shot contract stays observable.
    let choiceReads = 0
    const event = Object.assign(new Event('beforeinstallprompt'), { prompt })
    Object.defineProperty(event, 'userChoice', {
      get: () => {
        choiceReads += 1
        return Promise.resolve({ outcome: 'accepted' })
      },
    })
    window.dispatchEvent(event)
    expect(seen).toEqual([false, true])

    await expect(promptInstall()).resolves.toBe('accepted')
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(choiceReads).toBe(1)
    // One-shot: the offer is spent, subscribers see it gone.
    expect(seen.at(-1)).toBe(false)
    await expect(promptInstall()).resolves.toBe('unavailable')
    unsubscribe()
  })

  it('reports unavailable when the browser never offered', async () => {
    vi.resetModules()
    const { promptInstall } = await import('../lib/pwa')
    await expect(promptInstall()).resolves.toBe('unavailable')
  })
})

describe('update-reload flow (D9)', () => {
  it('watches the service worker in production builds only', () => {
    expect(mainSource).toContain('initUpdateWatcher()')
    expect(mainSource).toContain('import.meta.env.PROD')
  })

  it('App offers a reload when the update event fires', () => {
    expect(appSource).toContain('UPDATE_READY_EVENT')
    expect(appSource).toContain('window.location.reload()')
    expect(appSource).toContain('نسخهٔ جدیدی از زنترا آماده است.')
    expect(appSource).toContain('تازه‌سازی')
  })

  it('stays silent on the first claim, announces every later takeover', async () => {
    vi.resetModules()
    const listeners: Array<() => void> = []
    const fakeWorker = {
      controller: null as unknown,
      addEventListener: (_type: string, callback: () => void) => listeners.push(callback),
    }
    Object.defineProperty(navigator, 'serviceWorker', {
      value: fakeWorker, configurable: true, writable: true,
    })
    const { initUpdateWatcher, UPDATE_READY_EVENT } = await import('../lib/pwa')
    const seen: string[] = []
    const onUpdate = (event: Event) => seen.push(event.type)
    window.addEventListener(UPDATE_READY_EVENT, onUpdate)

    initUpdateWatcher()
    expect(listeners).toHaveLength(1)
    // First claim: the shell starts, nothing is stale — silent.
    fakeWorker.controller = {}
    listeners[0]()
    expect(seen).toEqual([])
    // A redeploy claims the running tab — the page must offer a reload.
    listeners[0]()
    expect(seen).toEqual([UPDATE_READY_EVENT])

    window.removeEventListener(UPDATE_READY_EVENT, onUpdate)
  })
})
