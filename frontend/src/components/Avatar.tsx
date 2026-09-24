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
}: {
  photoUrl?: string | null
  icon?: string | null
  name: string
  size?: number
  className?: string
  ring?: boolean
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

  if (src) {
    return (
      <img
        className={`avatar ${ring ? 'avatar--ring' : ''} ${className}`}
        src={src}
        alt={name}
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
      aria-label={name}
      role="img"
    >
      {icon || initialsOf(name)}
    </span>
  )
}
