import { AlarmClock, Bell, X } from 'lucide-react'
import { Button } from './ui/Button'
import { IconButton } from './ui/IconButton'

export type ReminderNotice = {
  id: string
  name: string
  reminder?: string | null
  /** Local calendar day the reminder belongs to (the snooze key's date). */
  day: string
}

/**
 * The in-app half of habit reminders. It carries its own actions now: snooze
 * (ten minutes, persisted per habit/day) or dismiss for the day. The banner is
 * not a button itself — a click on the copy must not silently burn the day's
 * only reminder while the user was reaching for snooze.
 */
export function ReminderBanner({
  notice,
  onSnooze,
  onDismiss,
}: {
  notice: ReminderNotice
  onSnooze: () => void
  onDismiss: () => void
}) {
  return (
    <div className="reminder-banner" role="status">
      <Bell size={16} aria-hidden="true" />
      <span className="reminder-banner-copy">
        <b>یادآوری:</b> {notice.name}{notice.reminder ? ` — موعد ${notice.reminder}` : ''} رسید.
      </span>
      <div className="reminder-banner-actions">
        <Button className="reminder-snooze" variant="ghost" icon={<AlarmClock size={15} aria-hidden="true" />} onClick={onSnooze}>
          ۱۰ دقیقه دیگر
        </Button>
        <IconButton label="بستن یادآوری" onClick={onDismiss}>
          <X size={16} />
        </IconButton>
      </div>
    </div>
  )
}
