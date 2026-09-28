import './ui.css'
import { Skeleton } from './Skeleton'

type PageSkeletonProps = {
  /** Number of card-shaped placeholders to stack. */
  cards?: number
  /** Render a heading placeholder above the cards. */
  title?: boolean
  /** Renders three stat tiles instead of cards. */
  stats?: boolean
  /** Extra class for page-specific layout (e.g. `nutrition-skeleton`). */
  className?: string
}

/**
 * Page-level loading placeholder shaped like the content it replaces (Phase 12).
 * Use this for the whole page; use `Skeleton` for a fragment inside a page.
 */
export function PageSkeleton({ cards = 2, title = false, stats = false, className = '' }: PageSkeletonProps) {
  return <div className={`skeleton-view ${className}`.trim()} aria-busy="true" aria-live="polite">
    {title && <div className="skeleton-heading">
      <Skeleton height="22px" width="38%" />
      <Skeleton height="13px" width="58%" />
    </div>}
    {stats
      ? <div className="skeleton-stat-row">
        <Skeleton className="skeleton-stat" height="76px" />
        <Skeleton className="skeleton-stat" height="76px" />
        <Skeleton className="skeleton-stat" height="76px" />
      </div>
      : <div className="skeleton-list">
        {Array.from({ length: Math.max(1, cards) }, (_, i) => (
          <Skeleton key={i} height="104px" />
        ))}
      </div>}
  </div>
}
