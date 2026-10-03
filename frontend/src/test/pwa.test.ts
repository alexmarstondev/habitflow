import { describe, expect, it } from 'vitest'
import swSource from '../../public/sw.js?raw'
import manifestSource from '../../public/manifest.webmanifest?raw'
import mainSource from '../main.tsx?raw'

/**
 * App-readiness guardrails: the pieces that make ZENTRA installable and
 * usable without a network, plus the one rule the offline layer must never
 * break — Section 5.1 says the server is the single source of truth, so a
 * service worker must never answer an `/api/*` request from cache.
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
