import { AlertTriangle, Check, Info, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from './IconButton'
import './ui.css'

type ToastProps = {
  message: ReactNode
  tone?: 'ok' | 'error' | 'info'
  onDismiss?: () => void
  action?: ReactNode
  /** Extra class for page-level layout (e.g. a full-width block toast). */
  className?: string
}

const ICONS = { ok: Check, error: AlertTriangle, info: Info }

/** Canonical inline toast. Auto-dismiss timing is owned by the caller. */
export function Toast({ message, tone = 'info', onDismiss, action, className = '' }: ToastProps) {
  const Icon = ICONS[tone]
  return <div className={`toast toast-${tone}${className ? ` ${className}` : ''}`} role={tone === 'error' ? 'alert' : 'status'}>
    <Icon size={15} aria-hidden="true" />
    <span>{message}</span>
    {action}
    {onDismiss && <IconButton label="بستن پیام" onClick={onDismiss}><X size={14} /></IconButton>}
  </div>
}
