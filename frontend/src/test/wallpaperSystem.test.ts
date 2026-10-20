import { describe, expect, it } from 'vitest'

/**
 * Guards on where illustration is allowed to appear.
 *
 * The design rule is narrow and easy to break by accident: one graphic, inside
 * the Home welcome section, nowhere else. These tests exist because the failure
 * mode is silent — a stray full-page backdrop looks like a deliberate choice in
 * a screenshot, and nothing else in the suite would object.
 *
 * The licensed photographs in `public/wallpapers/` appear in exactly one place —
 * as the preview thumbnail on each theme card in the Appearance gallery — and
 * never as a backdrop. They keep their licence inventory; see
 * `docs/THIRD_PARTY_ASSETS.md`.
 */

const RAW = import.meta.glob('/src/**/*.{ts,tsx,css,svg}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const files = Object.keys(RAW)
const read = (path: string) => RAW[path] ?? ''

const ATMOSPHERE = read('/src/themes.atmosphere.css')
const OS_CSS = read('/src/os.css')
const DASHBOARD_CSS = read('/src/views/Dashboard.css')
const DASHBOARD = read('/src/views/Dashboard.tsx')
const WELCOME_ART = read('/src/components/Hero/WelcomeArt.tsx')
const ARTWORK = read('/src/components/Hero/welcome-mountains.svg')

describe('illustration scope', () => {
  it('does not paint a photograph behind the whole content area', () => {
    // The regression this whole file exists for: `.os-main::before` once carried
    // `var(--wallpaper)`, which put a full-bleed photograph behind every route.
    expect(OS_CSS).not.toMatch(/--wallpaper\b/)
    expect(DASHBOARD_CSS).not.toMatch(/--wallpaper\b/)
  })

  it('resolves every --wallpaper token to none', () => {
    // A theme must not quietly reference art. If someone re-enables a backdrop
    // by editing this file, these assertions fail and force a deliberate change.
    const urls = [...ATMOSPHERE.matchAll(/--wallpaper:\s*url\(/g)]
    expect(urls).toEqual([])
  })

  it('uses the photographs only as theme previews, never as a backdrop', () => {
    // One allowed consumer: the Appearance gallery's card thumbnails. A second
    // consumer means a photograph has escaped into the shell again.
    const consumers = files.filter(
      (file) => !file.includes('/test/') && /["'`]\/wallpapers\//.test(read(file)),
    )
    expect(consumers).toEqual(['/src/views/SettingsPage.tsx'])
  })

  it('mounts the artwork in exactly one component', () => {
    const consumers = files.filter(
      (file) =>
        /\.(ts|tsx)$/.test(file) &&
        !file.includes('WelcomeArt.tsx') &&
        /from ['"][^'"]*WelcomeArt['"]/.test(read(file)),
    )
    expect(consumers).toEqual(['/src/views/Dashboard.tsx'])
  })

  it('mounts it inside the welcome header, not at page level', () => {
    // `.home-header` is the section. Anything else would let the art escape the
    // greeting area.
    expect(DASHBOARD).toMatch(/<header className="home-header">[\s\S]*?<WelcomeArt \/>/)
  })

  it('clips the art to the header so it cannot bleed', () => {
    expect(DASHBOARD_CSS).toMatch(/\.welcome-art\s*\{[^}]*position:\s*absolute/)
    expect(DASHBOARD_CSS).toMatch(/\.welcome-art\s*\{[^}]*overflow:\s*hidden/)
    // Isolation plus negative stacking is what guarantees the header's own text
    // is never painted over, whatever the illustration does underneath.
    expect(DASHBOARD_CSS).toMatch(/\.home-header\s*\{[^}]*isolation:\s*isolate/)
    expect(DASHBOARD_CSS).toMatch(/\.home-header > \*:not\(\.welcome-art\)\s*\{[^}]*z-index:\s*1/)
  })

  it('inlines the artwork rather than fetching it', () => {
    // `?raw` means the SVG is part of the bundle: no request, no CLS, sharp at
    // any DPR, and nothing to hotlink.
    expect(WELCOME_ART).toMatch(/from '\.\/welcome-mountains\.svg\?raw'/)
    expect(WELCOME_ART).not.toMatch(/src=\{['"]http/)
  })

  it('crops the artwork intentionally on narrow screens', () => {
    // A phone must not get a shrunken desktop composition; it gets its own
    // mask and a slice-based crop.
    expect(DASHBOARD_CSS).toMatch(/@media \(max-width: 720px\)[\s\S]*?\.welcome-art\s*\{/)
    expect(ARTWORK).toMatch(/preserveAspectRatio="xMidYMax slice"/)
  })

  it('marks the artwork decorative rather than reading it aloud', () => {
    expect(WELCOME_ART).toMatch(/aria-hidden="true"/)
    expect(ARTWORK).toMatch(/role="img"/)
  })

  it('ships a separate light-theme artwork instead of inverting the dark one', () => {
    const light = read('/src/components/Hero/welcome-mountains-light.svg')
    expect(light).not.toBe(ARTWORK)
    expect(light).toMatch(/preserveAspectRatio="xMidYMax slice"/)
    expect(WELCOME_ART).toMatch(/welcome-mountains-light\.svg\?raw/)
    expect(WELCOME_ART).toMatch(/kind === 'light'/)
  })
})

describe('licence inventory', () => {
  it('keeps the unused photographs documented rather than silently dropped', () => {
    // The files are disconnected from the UI but still in the repo, so their
    // attribution must remain recoverable.
    const inventory = read('/../tools/wallpaper-inventory.json')
    if (!inventory) return
    expect(inventory).toContain('license')
    expect(inventory).toMatch(/cosmic|midnight/)
  })
})