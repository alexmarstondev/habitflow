/*
 * ZENTRA service worker — offline shell (app-readiness work).
 *
 * Rules that come from the directive, not from convention:
 *
 *  - Section 5.1: the server is the single source of truth. `/api/*` is never
 *    cached or served from cache, so a reconnecting client can never show a
 *    stale habit count, XP total, or focus session as if it were current.
 *  - Section 6: data integrity outranks UX. The offline experience is limited
 *    to the app shell and static assets (which are content-hashed and
 *    immutable); every piece of user data is fetched from the network or the
 *    screen shows its real error/empty state.
 *  - Cross-origin requests (telegram-web-app.js, fonts) are left alone.
 *
 * Strategy
 *  - navigations  : network first, cached index.html as the offline shell
 *  - /assets/*    : cache first (Vite content-hashes them, so they never change)
 *  - images/audio : cache first with a background refresh
 *  - everything else on our origin: pass through to the network untouched
 */

const VERSION = 'zentra-shell-v1'
const SHELL_URLS = ['/', '/index.html']

function isStatic(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    /\.(?:js|mjs|css|woff2?|ttf|png|jpe?g|svg|webp|ico|mp3|ogg|wav)$/.test(url.pathname)
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

async function networkFirstShell(request) {
  const cache = await caches.open(VERSION)
  try {
    const response = await fetch(request)
    if (response && response.ok) cache.put('/index.html', response.clone())
    return response
  } catch {
    return (await cache.match(request)) || (await cache.match('/index.html')) || Response.error()
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION)
  const cached = await cache.match(request, { ignoreSearch: true })
  if (cached) {
    // Refresh in the background; a failure here must not disturb the page.
    fetch(request)
      .then((response) => {
        if (response && response.ok) cache.put(request, response.clone())
      })
      .catch(() => undefined)
    return cached
  }
  const response = await fetch(request)
  if (response && response.ok) cache.put(request, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstShell(request))
    return
  }
  if (isStatic(url)) {
    event.respondWith(cacheFirst(request))
  }
})
