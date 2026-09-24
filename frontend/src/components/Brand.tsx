import logoUrl from '../assets/brand/zentra-logo.png'

/**
 * Zentra brand mark.
 *
 * ┌ OWNER GUIDE — replacing the avatar/logo ──────────────────────────┐
 * │ Put your own file at:                                             │
 * │   frontend/src/assets/brand/zentra-logo.png         (raster)      │
 * │ Keeping the same filename requires NO code changes.               │
 * │ For the Telegram bot profile picture, upload a 512×512 export     │
 * │ of the same asset via @BotFather → /setuserpic.                   │
 * └───────────────────────────────────────────────────────────────────┘
 */
export function BrandMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      className={`brand-logo theme-logo ${className}`}
      width={size}
      height={size}
      viewBox="0 0 768 768"
      role="img"
      aria-label="Zentra"
      style={{ overflow: 'visible' }}
    >
      <defs>
        <filter id="zentra-accent-red" colorInterpolationFilters="sRGB">
          <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 -1 0 0 0" result="red-mask" />
          <feFlood floodColor="var(--accent-bright)" result="accent" />
          <feComposite in="accent" in2="red-mask" operator="in" />
        </filter>
      </defs>
      <image href={logoUrl} width="768" height="768" preserveAspectRatio="xMidYMid meet" />
      <image href={logoUrl} width="768" height="768" preserveAspectRatio="xMidYMid meet" filter="url(#zentra-accent-red)" />
    </svg>
  )
}