import { Target } from 'lucide-react'
import type { ActivityEvent } from '../../api'
import { ListRow } from '../ui/ListRow'
import { Badge } from '../ui/Badge'
import { toFaDigits } from '../../lib/format'
import { EVENT_ICONS, EVENT_STATUS_FA, EVENT_TONES, eventTime, relativeTime } from '../../lib/activityEvents'

/** One event row — shared by Activity (Section 9.2) and Calendar day detail (Section 9.13). */
export function ActivityEventRow({ event, nowMs, onClick }: {
  event: ActivityEvent
  nowMs?: number
  onClick?: () => void
}) {
  const Icon = EVENT_ICONS[event.type] ?? Target
  return <ListRow
    icon={<Icon size={16} />}
    title={event.title}
    subtitle={event.subtitle}
    meta={event.durationMinutes != null ? `${toFaDigits(Math.round(event.durationMinutes))} دقیقه` : undefined}
    trailing={<>
      {event.status && <Badge tone={EVENT_TONES[event.status] ?? 'neutral'}>{EVENT_STATUS_FA[event.status] ?? event.status}</Badge>}
      <time className="activity-event-time" dateTime={event.occurredAt} title={eventTime(event.occurredAt)}>{relativeTime(event.occurredAt, nowMs)}</time>
    </>}
    onClick={onClick}
  />
}
