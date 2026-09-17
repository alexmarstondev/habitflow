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
    <img
      src={logoUrl}
      alt="Zentra"
      width={size}
      height={size}
      className={`brand-logo theme-logo ${className}`}
      draggable={false}
    />
  )
}