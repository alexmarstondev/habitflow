import {
  BookOpen, Check, Circle, Dumbbell, Flame, Heart, Sparkles, X, Zap, type LucideIcon,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { toFaDigits } from '../../lib/format'
import { EmptyState } from '../ui/EmptyState'
import { categoryLabel } from './evolution.progress'
import type { ZoneHabit, ZoneId, ZoneView } from './evolution.types'

const ZONE_LUCIDE: Record<ZoneId, LucideIcon> = {
  head: BookOpen,
  chest: Heart,
  arms: Zap,
  legs: Dumbbell,
  whole: Sparkles,
}

/**
 * Marker anchors, in % of the stage viewport. One overlay serves both the 3D
 * scene and the 2D fallback, so these are tuned against both — the markers are
 * the body regions themselves (click reveals the category), not a floating
 * metric card.
 */
const ZONE_POS: Record<ZoneId, { x: number; y: number }> = {
  head: { x: 50, y: 15 },
  chest: { x: 50, y: 33 },
  arms: { x: 64, y: 45 },
  legs: { x: 50, y: 65 },
  whole: { x: 50, y: 86 },
}

export function EvolutionZones({
  zones, selected, pulseZone, onSelect, onHover,
}: {
  zones: ZoneView[]
  selected: ZoneId | null
  pulseZone: ZoneId | null
  onSelect: (zone: ZoneId) => void
  onHover: (zone: ZoneId | null) => void
}) {
  return (
    <div className="evolution-markers">
      {zones.map((zone) => {
        const Icon = ZONE_LUCIDE[zone.id]
        const position = ZONE_POS[zone.id]
        return (
          <button
            key={zone.id}
            type="button"
            className={[
              'evolution-marker',
              selected === zone.id ? 'is-selected' : '',
              pulseZone === zone.id ? 'is-pulse' : '',
            ].filter(Boolean).join(' ')}
            data-state={zone.state}
            data-zone={zone.id}
            style={{ '--em-x': `${position.x}%`, '--em-y': `${position.y}%` } as CSSProperties}
            aria-pressed={selected === zone.id}
            aria-label={
              `ناحیه ${zone.label}`
              + (zone.total > 0
                ? ` — ${toFaDigits(String(zone.done))} از ${toFaDigits(String(zone.total))} امروز`
                : ' — بدون عادت')
            }
            onClick={() => onSelect(zone.id)}
            onMouseEnter={() => onHover(zone.id)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(zone.id)}
            onBlur={() => onHover(null)}
          >
            <span className="em-dot" aria-hidden="true"><Icon size={14} strokeWidth={2.2} /></span>
            <span className="em-label">{zone.label}</span>
          </button>
        )
      })}
    </div>
  )
}

function HabitRow({ habit, onToggle }: { habit: ZoneHabit; onToggle: (id: string) => void }) {
  return (
    <li className={`ep-habit${habit.completed ? ' is-done' : ''}`}>
      <button
        type="button"
        aria-pressed={habit.completed}
        aria-label={`${habit.completed ? 'لغو تکمیل' : 'تکمیل'} ${habit.name}`}
        onClick={() => onToggle(habit.id)}
      >
        <span className="ep-mark" aria-hidden="true">
          {habit.completed ? <Check size={14} /> : <Circle size={14} />}
        </span>
        <span className="ep-name">{habit.name}</span>
        {habit.streak > 0 && (
          <span className="ep-streak">
            <Flame size={12} aria-hidden="true" />
            <bdi dir="ltr">{toFaDigits(String(habit.streak))}</bdi>
          </span>
        )}
        <span className="ep-state">{habit.completed ? 'انجام شد' : 'مانده'}</span>
      </button>
    </li>
  )
}

/**
 * What a click on a body region reveals: the category's real progress for the
 * viewed day plus its habits, each completable in place (the same optimistic
 * toggle Home has always used). When a zone genuinely mixes categories (mind
 * holds learning + mindfulness, whole holds everything) the list is grouped
 * under the category names instead of one flat wall.
 */
export function EvolutionPanel({
  zone, onToggle, onClose,
}: {
  zone: ZoneView
  onToggle: (id: string) => void
  onClose: () => void
}) {
  const Icon = ZONE_LUCIDE[zone.id]
  const categoryKeys = [...new Set(zone.habits.map((habit) => habit.categoryKey))]
  const grouped = zone.total > 0 && categoryKeys.length > 1

  return (
    <div className="evolution-panel" role="region" aria-label={`جزئیات ناحیه ${zone.label}`}>
      <div className="ep-head">
        <span className="ep-icon" aria-hidden="true"><Icon size={16} /></span>
        <span className="ep-title">
          <b>{zone.label}</b>
          {zone.total > 0 && (
            <small>
              <bdi dir="ltr">{toFaDigits(String(zone.done))} از {toFaDigits(String(zone.total))}</bdi> امروز
            </small>
          )}
        </span>
        <button type="button" className="ep-close" aria-label="بستن جزئیات" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      {zone.total === 0 ? (
        <EmptyState
          title="هنوز عادتی در این دسته نداری"
          description="عادت‌هایت را از صفحهٔ عادت‌ها بساز تا این ناحیه زنده شود."
        />
      ) : grouped ? (
        categoryKeys.map((key) => (
          <div key={key} className="ep-group">
            <h4 className="ep-group-label">{categoryLabel(key)}</h4>
            <ul className="ep-list">
              {zone.habits
                .filter((habit) => habit.categoryKey === key)
                .map((habit) => <HabitRow key={habit.id} habit={habit} onToggle={onToggle} />)}
            </ul>
          </div>
        ))
      ) : (
        <ul className="ep-list">
          {zone.habits.map((habit) => <HabitRow key={habit.id} habit={habit} onToggle={onToggle} />)}
        </ul>
      )}
    </div>
  )
}
