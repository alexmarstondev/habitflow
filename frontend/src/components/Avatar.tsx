import { type CSSProperties } from 'react'
import { getTelegramWebApp } from '../lib/telegram'

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '؟'
  if (parts.length === 1) return parts[0].slice(0, 2)
  return parts[0][0] + parts[1][0]
}

export function Avatar({
  photoUrl,
  name,
  size = 64,
  className = '',
  ring = false,
}: {
  photoUrl?: string | null
  name: string
  size?: number
  className?: string
  ring?: boolean
}) {
  const tg = getTelegramWebApp()
  const tgPhoto = tg?.initDataUnsafe?.user?.photo_url
  const src = photoUrl || tgPhoto || null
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
      {initialsOf(name)}
    </span>
  )
}
