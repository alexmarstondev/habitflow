import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

type ErrorStateProps = {
  /** Human sentence naming what failed, if the failure has a name. */
  title?: string
  /** The underlying error text, shown verbatim. */
  message: string
  /** Typically a retry action. */
  action?: ReactNode
  icon?: ReactNode
}

/**
 * Canonical failure state: icon + what failed + the raw message + retry.
 *
 * Separate from `EmptyState` on purpose — an error is not an empty list, and
 * it announces itself with `role="alert"` rather than `role="status"`.
 * The icon only appears when there is a title to anchor it, so a bare
 * error string renders exactly as it did before.
 */
export function ErrorState({ title, message, action, icon }: ErrorStateProps) {
  return <div className="error-state" role="alert">
    {icon ?? (title ? <TriangleAlert size={24} aria-hidden="true" /> : null)}
    {title && <b>{title}</b>}
    <p>{message}</p>
    {action}
  </div>
}
