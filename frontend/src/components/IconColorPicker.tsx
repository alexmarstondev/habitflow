import { useState } from 'react'
import { HABIT_COLORS, HABIT_ICONS, ICON_MAP } from '../lib/habitIcons'
import './IconColorPicker.css'

export function renderHabitIcon(name: string | undefined, size = 20, color?: string) {
  const Icon = ICON_MAP[name || ''] ?? ICON_MAP['sun']!
  return <Icon size={size} style={color ? { color } : undefined} strokeWidth={2} />
}

export function IconPicker({ value, onPick }: { value: string; onPick: (name: string) => void }) {
  const [open, setOpen] = useState(false)
  const CurrentIcon = ICON_MAP[value] ?? ICON_MAP['sun']!
  return (
    <div className="icon-picker">
      <button type="button" className="icon-picker-trigger" onClick={() => setOpen((o) => !o)} aria-haspopup="grid" aria-expanded={open}>
        <CurrentIcon size={18} />
      </button>
      {open && (
        <div className="icon-picker-panel">
          <div className="icon-picker-header">
            <span className="icon-picker-title">انتخاب آیکون</span>
          </div>
          <div className="icon-picker-grid" role="grid" aria-label="انتخاب آیکون">
            {HABIT_ICONS.map(({ name, Icon }) => (
              <button
                type="button"
                key={name}
                className={`icon-opt ${value === name ? 'active' : ''}`}
                onClick={() => { onPick(name); setOpen(false) }}
                title={name}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function ColorPicker({ value, onPick }: { value: string; onPick: (color: string) => void }) {
  return (
    <div className="color-picker" role="radiogroup" aria-label="انتخاب رنگ">
      {HABIT_COLORS.map((c) => (
        <button
          type="button"
          key={c}
          aria-checked={value === c}
          className={`color-opt ${value === c ? 'active' : ''}`}
          style={{ background: c }}
          onClick={() => onPick(c)}
        />
      ))}
    </div>
  )
}
