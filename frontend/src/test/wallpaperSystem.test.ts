import { describe, expect, it } from 'vitest'

/**
 * The wallpaper system exists so licensed assets can be dropped in later
 * without touching a component. These guards make that promise falsifiable:
 * every canonical theme must declare an atmosphere, and the overlays that keep
 * text readable must be wired to the shell rather than left as dead CSS.
 */

const RAW = import.meta.glob('/src/**/*.{ts,tsx,css}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const THEME_SOURCE = RAW['/src/lib/theme.ts'] ?? ''
const ATMOSPHERE = RAW['/src/themes.atmosphere.css'] ?? ''
const WALLPAPER = RAW['/src/wallpaper.css'] ?? ''
const MAIN = RAW['/src/main.tsx'] ?? ''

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

  it('keeps every token at none until a real asset exists', () => {
    // A URL with no file behind it renders as a broken background; the fallback
    // gradient is what ships until licensed art is committed.
    const urls = [...ATMOSPHERE.matchAll(/--wallpaper:\s*url\(/g)]
    expect(urls).toHaveLength(0)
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

  it('keeps the atmosphere behind the shell, never over the text', () => {
    // z-index:-1 on the pseudo-elements is what guarantees this. Without it a
    // wallpaper would cover the sidebar and every label on the page.
    expect(WALLPAPER).toMatch(/\.os-shell::before[\s\S]*?z-index:\s*-1/)
    expect(WALLPAPER).toMatch(/\.os-shell::after[\s\S]*?z-index:\s*-1/)
    expect(WALLPAPER).toMatch(/pointer-events:\s*none/)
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