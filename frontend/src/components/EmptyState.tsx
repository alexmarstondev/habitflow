import { Command } from 'lucide-react'

type EmptyStateProps = { children: string }

export function EmptyState({ children }: EmptyStateProps) {
  return <div className="empty-state"><Command size={19} /><span>{children}</span></div>
}
