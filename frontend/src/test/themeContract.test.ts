import { describe, expect, it } from 'vitest'
import { THEMES } from '../lib/theme'

/**
 * Theme contract (Stage: appearance rethink).
 *
 * The gallery used to sell palettes it did not render — a stock photograph sat
 * over the colour — and the copy borrowed third-party product names, while the
 * "premium" tag gated nothing. These assertions make the decisions permanent:
 * what the card shows is the palette, the names are ours, and Midnight is the
 * brand's red-on-black rather than a generic dark UI.
 *
 * The Midnight values are a product requirement, not a taste: they mirror
 * `themes.css`, and green belongs to `--success` only.
 */

const SOURCES = import.meta.glob('/src/**/*.{ts,tsx,css}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const SETTINGS = SOURCES['/src/views/SettingsPage.tsx'] ?? ''
const MIDNIGHT = THEMES.find((theme) => theme.id === 'midnight')

describe('theme catalogue', () => {
  it('ships exactly nineteen distinct themes', () => {
    expect(THEMES).toHaveLength(19)
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(19)
    expect(new Set(THEMES.map((theme) => theme.label)).size).toBe(19)
  })

  it('gives every theme a non-empty Persian name and description', () => {
    for (const theme of THEMES) {
      expect(theme.label.trim(), `${theme.id} label`).not.toBe('')
      expect(theme.hint.trim(), `${theme.id} hint`).not.toBe('')
      // Names are Persian; a Latin letter means copy pasted from somewhere else.
      expect(/[A-Za-z]/.test(theme.label), `${theme.id} label must be Persian`).toBe(false)
    }
  })

  it('does not borrow third-party product names in user-facing copy', () => {
    const banned = ['spotify', 'duolingo', 'cyberpunk', '2077', 'notion']
    for (const theme of THEMES) {
      const copy = `${theme.label} ${theme.hint}`.toLowerCase()
      for (const name of banned) {
        expect(copy.includes(name), `${theme.id} must not reference ${name}`).toBe(false)
      }
    }
  })

  it('keeps every palette visually distinct', () => {
    const signatures = THEMES.map(
      (theme) => `${theme.swatch.bg}|${theme.swatch.surface}|${theme.swatch.accent}`,
    )
    expect(new Set(signatures).size).toBe(THEMES.length)
  })

  it('paints Midnight red-on-black, never emerald', () => {
    expect(MIDNIGHT).toBeDefined()
    expect(MIDNIGHT?.kind).toBe('dark')
    expect(MIDNIGHT?.swatch).toEqual({
      bg: '#0a0a0c',
      surface: '#131317',
      accent: '#c2413a',
      ink: '#ffffff',
    })
    // A green-dominant accent is exactly the regression this file exists for.
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(MIDNIGHT!.swatch.accent.slice(i, i + 2), 16))
    expect(g).toBeLessThan(r)
    expect(g).toBeLessThan(b + 40)
  })

  it('previews the palette itself instead of a photograph', () => {
    expect(SETTINGS).not.toMatch(/tp-photo/)
    expect(SETTINGS).not.toMatch(/\/wallpapers\//)
    // The preview is driven by the same swatch the theme declares.
    expect(SETTINGS).toMatch(/className="theme-preview" style=\{\{ background: meta\.swatch\.bg \}\}/)
    expect(SETTINGS).toMatch(/tp-rail" style=\{\{ background: meta\.swatch\.surface \}\}/)
    expect(SETTINGS).toMatch(/tp-cta" style=\{\{ background: meta\.swatch\.accent/)
  })

  it('scopes each card to the theme it sells so radius and type are real', () => {
    // The card runs inside data-theme={id}: its preview radius and title font
    // resolve to that theme's tokens instead of the ambient theme's, so the
    // gallery shows the non-colour personality it is choosing between.
    expect(SETTINGS).toMatch(/data-theme=\{meta\.id\}/)
    const profile = SOURCES['/src/views/Profile.css'] ?? ''
    expect(profile).toMatch(/\.theme-preview \{\s*border-radius: var\(--radius-sm\)/)
    expect(profile).toMatch(/\.theme-card-title b \{\s*font-family: var\(--font-display\)/)
  })

  it('groups the gallery by light and dark instead of one flat wall', () => {
    expect(SETTINGS).toMatch(/theme-group-head/)
    expect(SETTINGS).toMatch(/THEMES\.filter\(\(meta\) => meta\.kind === kind\)/)
    expect(THEMES.filter((theme) => theme.kind === 'dark').length).toBe(12)
    expect(THEMES.filter((theme) => theme.kind === 'light').length).toBe(7)
  })
})
