import './ui.css'

type SkeletonProps = { width?: string; height?: string; radius?: string; className?: string }

/** Shimmering placeholder shaped like the content it replaces (Section 18). */
export function Skeleton({ width = '100%', height = '14px', radius, className = '' }: SkeletonProps) {
  return <span
    className={`skeleton ${className}`.trim()}
    style={{ width, height, borderRadius: radius ?? 'var(--radius-sm)' }}
    aria-hidden="true"
  />
}
