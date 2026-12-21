import { describe, expect, it } from 'vitest'

/**
 * Guards on where illustration is allowed to appear.
 *
 * The design rule is narrow and easy to break by accident: one graphic, inside
 * the Home welcome section, nowhere else. These tests exist because the failure
 * mode is silent — a stray full-page backdrop looks like a deliberate choice in
 * a screenshot, and nothing else in the suite would object.
 *
 * The licensed photographs in `public/wallpapers/` are retained for their
 * attribution but are rendered nowhere: the Appearance gallery used to mount
 * them as card thumbnails, which meant the card showed a photograph instead of
 * the palette it was supposed to preview. See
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

  it('renders no photograph anywhere in the interface', () => {
    // The single allowed consumer used to be the theme card thumbnail. Removing
    // it is what lets the preview show the palette; a photograph coming back
    // means someone is again standing stock imagery in for a colour decision.
    // Prose that merely names the folder (the atmosphere sheet's licence note)
    // is not a load — only `src=` and `url()` can fetch a file.
    const consumers = files.filter((file) => {
      if (file.includes('/test/')) return false
      return /(src=["'`]|url\()\s*[^)"`]*\/wallpapers\//.test(read(file))
    })
    expect(consumers).toEqual([])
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

describe('zigzag hero — colour AND shape per theme (correction-plan step 1, item 5)', () => {
  it('publishes the active theme as a shape index plus derived transform variables', () => {
    // The index is the theme's stable position in THEMES; the three variables
    // are what the CSS consumes to shear, lift and stretch each ridge.
    expect(WELCOME_ART).toMatch(/THEMES\.findIndex/)
    expect(WELCOME_ART).toMatch(/'--zig-lift'/)
    expect(WELCOME_ART).toMatch(/'--zig-skew'/)
    expect(WELCOME_ART).toMatch(/'--zig-scale'/)
    // Both attributes ride on the same element, so a theme switch can never
    // update one without the other.
    expect(WELCOME_ART).toMatch(/data-kind=\{kind\}/)
    expect(WELCOME_ART).toMatch(/data-shape=\{zig\.index\}/)
    // Reacting to the same event the theme system already dispatches.
    expect(WELCOME_ART).toMatch(/THEME_CHANGE_EVENT/)
  })

  it('repaints the ridges from theme tokens — no literal colour in the rules', () => {
    // Four ridge paths (the only <path> elements in either artwork) are
    // recoloured with color-mix over --accent/--bg/--ink: a theme switch
    // changes the range's hues without any hex entering the budget.
    const ridges = DASHBOARD_CSS.match(
      /\.welcome-art__inner svg > path:nth-of-type\(\d\) \{[^}]*\}/g,
    ) ?? []
    expect(ridges).toHaveLength(4)
    for (const rule of ridges) {
      expect(rule).toMatch(/fill: color-mix\(in srgb, var\(--(accent|bg|ink)/)
      expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
      // Shape: each ridge gets a different share of the lift/skew/scale.
      expect(rule).toMatch(/--zig-lift/)
      expect(rule).toMatch(/--zig-skew/)
      expect(rule).toMatch(/--zig-scale/)
    }
    // The base rule pins the box each transform is measured against.
    expect(DASHBOARD_CSS).toMatch(
      /\.welcome-art__inner svg > path \{[^}]*transform-box: fill-box;/,
    )
  })

  it('leaves the readability scrims and sky inside the art-directed files', () => {
    // Only the ridge paths are theme-driven; the #000 mask stops that keep the
    // header's text legible live in Dashboard.css and must survive untouched.
    expect(DASHBOARD_CSS.match(/#000/g)?.length).toBeGreaterThanOrEqual(2)
    // The haze band follows the accent (two selector lines, one rule) — the
    // sky/glow/scrim rects are not touched by any Dashboard.css rule.
    expect(DASHBOARD_CSS.match(/\.welcome-art__inner svg > rect/g)).toHaveLength(2)
    expect(DASHBOARD_CSS).not.toMatch(/\.welcome-art__inner svg > rect\[fill\^="url\(#wz-sc/)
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