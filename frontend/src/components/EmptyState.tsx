import { Inbox } from 'lucide-react'
import type { ReactNode } from 'react'

type EmptyStateProps = {
  /** Short, human sentence. Never a technical error string. */
  title: string
  description?: string
  /** Optional single call to action that resolves the empty state. */
  action?: ReactNode
  children?: string
}

/** Canonical empty state (Section 18): short message + relevant CTA. */
export function EmptyState({ title, description, action, children }: EmptyStateProps) {
  return <div className="empty-state" role="status">
    <Inbox size={19} aria-hidden="true" />
    <div className="empty-state-body">
      <b>{children ?? title}</b>
      {description && <span>{description}</span>}
    </div>
    {action}
  </div>
}
