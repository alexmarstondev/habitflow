import { useEffect, useState } from 'react'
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
 */
function currentKind(): 'dark' | 'light' {
  const id = document.documentElement.dataset.theme
  return THEMES.find((theme) => theme.id === id)?.kind ?? 'dark'
}

export function WelcomeArt({ className = '' }: { className?: string }) {
  const [kind, setKind] = useState(currentKind)

  useEffect(() => {
    const onChange = () => setKind(currentKind())
    window.addEventListener(THEME_CHANGE_EVENT, onChange)
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onChange)
  }, [])

  return (
    <div className={`welcome-art ${className}`.trim()} aria-hidden="true">
      <div
        className="welcome-art__inner"
        dangerouslySetInnerHTML={{ __html: kind === 'light' ? lightArt : darkArt }}
      />
    </div>
  )
}
