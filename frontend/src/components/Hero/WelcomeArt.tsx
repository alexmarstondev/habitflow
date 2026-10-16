import mountainArt from './welcome-mountains.svg?raw'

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
 * The scrims that keep the greeting legible are baked into the SVG, and the
 * mobile crop is chosen with `preserveAspectRatio` + a taller focus band rather
 * than by stretching the desktop composition.
 */
export function WelcomeArt({ className = '' }: { className?: string }) {
  return (
    <div className={`welcome-art ${className}`.trim()} aria-hidden="true">
      <div className="welcome-art__inner" dangerouslySetInnerHTML={{ __html: mountainArt }} />
    </div>
  )
}