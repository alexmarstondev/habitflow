import { useEffect, useState, type CSSProperties } from 'react'
import darkArt from './welcome-mountains.svg?raw'
import lightArt from './welcome-mountains-light.svg?raw'
import { THEMES, THEME_CHANGE_EVENT } from '../../lib/theme'

/**
 * The welcome section's only piece of artwork.
 *
 * Scope matters here: this renders inside the Home greeting and nowhere else.
 * It is a background layer of that one section (`position:absolute`, `inset:0`,
 * `z-index:0`) — it cannot bleed into the sidebar, the topbar, or any other
 * route, because nothing else mounts this component.
 *
 * It is inline SVG rather than an <img>: no network request, no layout shift,
 * and it stays sharp at any DPR without shipping a second asset.
 *
 * Light themes get a separately art-directed sunrise variant instead of an
 * inverted dark image, because inverting a dusk scene produces grey mud and
 * dark text loses its contrast.
 *
 * The ridges themselves are theme-reactive (correction-plan step 1, item 5):
 * `Dashboard.css` repaints them from theme tokens (colour) and applies the
 * `--zig-*` variables computed here to shear, lift and stretch each ridge
 * (shape), so every theme in `THEMES` draws its own zigzag silhouette — both
 * change on `THEME_CHANGE_EVENT`, never one without the other.
 */

/** The zigzag silhouette a theme draws: its stable index in `THEMES` plus the
 *  three derived values `Dashboard.css` consumes. Deterministic, so the same
 *  theme always draws the same mountains — across reloads and sessions. */
type Zig = { index: number; vars: CSSProperties }

function currentZig(): Zig {
  const id = document.documentElement.dataset.theme
  const index = Math.max(0, THEMES.findIndex((theme) => theme.id === id))
  return {
    index,
    vars: {
      // Lift in viewBox units (560 tall), skew in degrees, stretch unitless —
      // coprime cycles, so all 19 shipped themes get a distinct combination.
      '--zig-lift': String(((index * 7) % 13) - 6),
      '--zig-skew': `${((index * 5) % 9) - 4}deg`,
      '--zig-scale': (1 + ((index * 3) % 7) / 25).toFixed(3),
    } as CSSProperties,
  }
}

function currentKind(): 'dark' | 'light' {
  const id = document.documentElement.dataset.theme
  return THEMES.find((theme) => theme.id === id)?.kind ?? 'dark'
}

export function WelcomeArt({ className = '' }: { className?: string }) {
  const [kind, setKind] = useState(currentKind)
  const [zig, setZig] = useState(currentZig)

  useEffect(() => {
    const onChange = () => {
      setKind(currentKind())
      setZig(currentZig())
    }
    window.addEventListener(THEME_CHANGE_EVENT, onChange)
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onChange)
  }, [])

  return (
    <div
      className={`welcome-art ${className}`.trim()}
      aria-hidden="true"
      data-kind={kind}
      data-shape={zig.index}
      style={zig.vars}
    >
      <div
        className="welcome-art__inner"
        dangerouslySetInnerHTML={{ __html: kind === 'light' ? lightArt : darkArt }}
      />
    </div>
  )
}
