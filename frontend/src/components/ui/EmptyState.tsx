import { Inbox } from 'lucide-react'
import type { ReactNode } from 'react'

/** The CSS variants that already exist. No new styling is introduced here. */
type Variant = 'default' | 'illustrated' | 'compact' | 'inline' | 'groups' | 'hero'

/**
 * Maps a variant to the class the stylesheet already ships.
 * `hero` is the one standalone pattern (`.empty-illustrated`) — it carries its
 * own glow and no card surface, so it does not extend `.empty-state`.
 */
const VARIANT_CLASS: Record<Variant, string> = {
  default: 'empty-state',
  illustrated: 'empty-state illustrated',
  compact: 'empty-state compact',
  inline: 'empty-state inline',
  groups: 'empty-state groups-empty',
  hero: 'empty-illustrated',
}

type EmptyStateProps = {
  /** Short, human sentence. Never a technical error string. */
  title?: string
  description?: string
  /** Optional single call to action that resolves the empty state. */
  action?: ReactNode
  /** Leading element — an illustration for the illustrated variant, else Inbox. */
  icon?: ReactNode
  variant?: Variant
  /** Trailing content beyond the copy and the CTA. */
  children?: ReactNode
}

/**
 * Canonical empty state: icon + short message + optional CTA.
 *
 * Renders `<b>` and `<p>` directly (no wrapper element) so every call site
 * picks up the existing `.empty-state b` / `.empty-state p` rules.
 */
export function EmptyState({
  title,
  description,
  action,
  icon,
  variant = 'default',
  children,
}: EmptyStateProps) {
  const cls = VARIANT_CLASS[variant]
  const inline = variant === 'inline'
  return <div className={cls} role="status">
    {icon ?? (inline ? null : <Inbox size={20} aria-hidden="true" />)}
    {title && (inline ? <span>{title}</span> : <b>{title}</b>)}
    {description && <p>{description}</p>}
    {action}
    {children}
  </div>
}
