import { useState, type CSSProperties } from 'react'

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '؟'
  if (parts.length === 1) return parts[0].slice(0, 2)
  return parts[0][0] + parts[1][0]
}

export function Avatar({
  photoUrl,
  icon,
  name,
  size = 64,
  className = '',
  ring = false,
  decorative = false,
}: {
  photoUrl?: string | null
  icon?: string | null
  name: string
  size?: number
  className?: string
  ring?: boolean
  /** The surrounding button already carries the accessible name — hide the
   *  initials/photo text so label-content-name-mismatch can't split on it. */
  decorative?: boolean
}) {
  const [failed, setFailed] = useState(false)
  // IMPORTANT: never fall back to the current Telegram user's photo.
  // Each avatar must use ITS OWN photo or a deterministic initials fallback.
  const src = photoUrl && !failed ? photoUrl : null
  const style = {
    width: size,
    height: size,
    fontSize: Math.round(size * 0.38),
  } as CSSProperties
  const hidden = decorative ? 'true' : undefined

  if (src) {
    return (
      <img
        className={`avatar ${ring ? 'avatar--ring' : ''} ${className}`}
        src={src}
        alt={decorative ? '' : name}
        aria-hidden={hidden}
        width={size}
        height={size}
        style={style}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    )
  }
  return (
    <span
      className={`avatar avatar--initials ${ring ? 'avatar--ring' : ''} ${className}`}
      style={style}
      aria-label={decorative ? undefined : name}
      aria-hidden={hidden}
      role="img"
    >
      {icon || initialsOf(name)}
    </span>
  )
}
