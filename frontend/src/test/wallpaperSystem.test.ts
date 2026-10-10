import { describe, expect, it } from 'vitest'

/**
 * Licensed wallpapers ship with the app. These guards make that safe to
 * maintain: every canonical theme must declare an atmosphere, every token must
 * name a file that is committed, and the overlays that keep text readable must
 * be wired to the shell rather than left as dead CSS.
 *
 * `wallpaper-manifest.json` is generated from what is actually on disk by the
 * fetch pipeline, so checking against it is the same as checking the disk —
 * without pulling node builtins into a suite that is typechecked as app code.
 */

const RAW = import.meta.glob('/src/**/*.{ts,tsx,css,json}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const THEME_SOURCE = RAW['/src/lib/theme.ts'] ?? ''
const ATMOSPHERE = RAW['/src/themes.atmosphere.css'] ?? ''
const WALLPAPER = RAW['/src/wallpaper.css'] ?? ''
const THEMES_CSS = RAW['/src/themes.css'] ?? ''
const MAIN = RAW['/src/main.tsx'] ?? ''
const SHIPPED: string[] = JSON.parse(RAW['/src/wallpaper-manifest.json'] ?? '[]')

/** The 18 canonical theme ids, read from the single registry. */
const themeIds = [...THEME_SOURCE.matchAll(/id:\s*'([a-z0-9_-]+)'/g)].map((m) => m[1])

describe('per-theme atmosphere', () => {
  it('knows every canonical theme', () => {
    // If this fails the registry moved and the guards below are vacuous.
    expect(themeIds.length).toBeGreaterThanOrEqual(18)
  })

  it('gives every theme a wallpaper token, a focal point and a tint', () => {
    const missing: string[] = []
    for (const id of themeIds) {
      const block = ATMOSPHERE.match(new RegExp(`\\[data-theme='${id}'\\]\\s*\\{([^}]*)\\}`))?.[1] ?? ''
      if (!block.includes('--wallpaper:')) missing.push(`${id}: --wallpaper`)
      if (!block.includes('--wallpaper-position:')) missing.push(`${id}: --wallpaper-position`)
      if (!block.includes('--wallpaper-tint:')) missing.push(`${id}: --wallpaper-tint`)
    }
    expect(missing).toEqual([])
  })

  it('points every wallpaper token at a file that is actually committed', () => {
    // The reverse of the old "everything is none" guard. Now that licensed art
    // ships, a URL with no file behind it would render as a broken background
    // in one theme only — which is exactly the bug this catches.
    const urls = [...ATMOSPHERE.matchAll(/--wallpaper:\s*url\(['"]?\/wallpapers\/([^'")]+)/g)]
    expect(urls).toHaveLength(themeIds.length)
    const dangling = urls.map(([, file]) => file).filter((file) => !SHIPPED.includes(file))
    expect(dangling).toEqual([])
  })

  it('gives the three centre-framed themes a portrait crop as well', () => {
    // A landscape crop of a centred subject loses it entirely on a phone.
    for (const id of ['forest', 'frost', 'nature']) {
      expect(SHIPPED).toContain(`${id}-portrait.webp`)
    }
  })

  it('states a focal point that is inside the image', () => {
    const positions = [...ATMOSPHERE.matchAll(/--wallpaper-position:\s*([\d.]+)%\s+([\d.]+)%/g)]
    expect(positions.length).toBeGreaterThan(0)
    for (const [, x, y] of positions) {
      expect(Number(x)).toBeGreaterThanOrEqual(0)
      expect(Number(x)).toBeLessThanOrEqual(100)
      expect(Number(y)).toBeGreaterThanOrEqual(0)
      expect(Number(y)).toBeLessThanOrEqual(100)
    }
  })

  it('actually paints the token on an element nothing else claims', () => {
    // The bug this exists to stop: the wallpaper layer was originally declared
    // on `.os-shell::before`, which themes.css already owns at higher
    // specificity for its `--theme-wallpaper` drift. Every token was declared,
    // every file existed, and no photograph was ever displayed.
    //
    // So: the token must be referenced by a rule, and that rule's selector must
    // not be one themes.css also styles.
    const claimsToken = /\.os-main::before\s*\{[\s\S]*?var\(--wallpaper\)/
    expect(WALLPAPER).toMatch(claimsToken)

    const usedSelectors = [...WALLPAPER.matchAll(/^\.([a-z0-9-]+)::?(?:before|after)/gm)].map(
      (m) => m[1],
    )
    for (const selector of usedSelectors) {
      const claimedElsewhere = new RegExp(`\\[data-theme[^\\]]*\\] \\.${selector}::?(before|after)`)
      expect(THEMES_CSS).not.toMatch(claimedElsewhere)
    }
  })

  it('keeps the atmosphere behind the shell, never over the text', () => {
    // z-index:-1 on the layer is what guarantees this. Without it a wallpaper
    // would cover the content and every label on the page.
    expect(WALLPAPER).toMatch(/\.os-main::before\s*\{[\s\S]*?z-index:\s*-1/)
    expect(WALLPAPER).toMatch(/pointer-events:\s*none/)
    expect(WALLPAPER).toMatch(/\.os-main\s*>\s*\*\s*\{[^}]*z-index:\s*1/)
  })

  it('overlays the wallpaper so text stays legible', () => {
    // A tint plus a directional scrim: without both, a bright photograph makes
    // every label unreadable.
    expect(WALLPAPER).toMatch(/linear-gradient\(/)
    expect(WALLPAPER).toMatch(/radial-gradient\(/)
    expect(WALLPAPER).toMatch(/--wallpaper-tint/)
  })

  it('crops differently on a phone, because a landscape crop loses its subject', () => {
    expect(WALLPAPER).toMatch(/@media\s*\(max-width:\s*720px\)[\s\S]*?background-position/)
  })

  it('is actually loaded by the app', () => {
    // CSS that nothing imports is CSS that does not exist.
    expect(MAIN).toContain("./themes.atmosphere.css")
    expect(MAIN).toContain("./wallpaper.css")
  })
})