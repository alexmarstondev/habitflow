import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { toFaDigits } from '../../lib/format'
import './ui.css'

const persianParts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric' })
const persianMonthLabel = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long' })
const persianDayLabel = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric' })

const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']

function parts(date: Date) {
  const found = persianParts.formatToParts(date)
  const get = (type: string) => Number(found.find((part) => part.type === type)?.value ?? '0')
  return { year: get('year'), month: get('month'), day: get('day') }
}

function isoKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function parseIso(value: string): Date {
  return new Date(`${value}T12:00:00`)
}

/** First day of the Persian month that contains `date`, optionally shifted by `offset` months. */
function persianMonthStart(date: Date, offset = 0): Date {
  let cursor = new Date(date)
  if (offset !== 0) {
    cursor = new Date(date)
    cursor.setDate(cursor.getDate() + (offset > 0 ? 32 : -1) * Math.abs(offset))
  }
  // Walk back to day 1 of the containing Persian month.
  for (let guard = 0; guard < 40; guard += 1) {
    if (parts(cursor).day === 1) break
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1)
  }
  return cursor
}

type DateFieldProps = {
  /** ISO `YYYY-MM-DD` Gregorian value, matching the rest of the app. */
  value: string
  onChange: (value: string) => void
  label?: ReactNode
  min?: string
  max?: string
  className?: string
  placeholder?: string
}

/** Jalali date picker. Replaces the browser default date input. */
export function DateField({ value, onChange, label, min, max, className = '', placeholder = 'انتخاب تاریخ' }: DateFieldProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [monthOffset, setMonthOffset] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const selectedDate = useMemo(() => parseIso(value || isoKey(new Date())), [value])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  useEffect(() => {
    if (!open) return
    window.requestAnimationFrame(() => {
      const selected = rootRef.current?.querySelector<HTMLElement>('.datefield-grid button[aria-pressed="true"]')
      selected?.scrollIntoView?.({ block: 'nearest' })
    })
  }, [open])

  const start = useMemo(() => persianMonthStart(selectedDate, monthOffset), [selectedDate, monthOffset])
  const lead = (start.getDay() + 1) % 7
  const cells = useMemo(() => Array.from({ length: 42 }, (_, index) => {
    if (index < lead) return null
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (index - lead))
    return { date, key: isoKey(date) }
  }), [start, lead])

  const todayKey = isoKey(new Date())
  const isDisabled = (key: string) => Boolean((min && key < min) || (max && key > max))

  function pick(key: string) {
    if (isDisabled(key)) return
    onChange(key)
    setMonthOffset(0)
    setOpen(false)
  }

  return <div className={`datefield${open ? ' open' : ''} ${className}`.trim()} ref={rootRef}>
    {label && <span className="field-label" id={`${id}-label`}>{label}</span>}
    <button
      type="button"
      id={id}
      className="datefield-trigger"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-labelledby={label ? `${id}-label ${id}` : undefined}
      onClick={() => { setMonthOffset(0); setOpen((current) => !current) }}
    >
      <CalendarDays size={15} aria-hidden="true" />
      <span className={value ? '' : 'placeholder'}>{value ? toFaDigits(persianParts.format(selectedDate)) : placeholder}</span>
    </button>
    {open && <div className="datefield-pop" role="dialog" aria-label={typeof label === 'string' ? label : 'انتخاب تاریخ'}>
      <header>
        <button type="button" aria-label="ماه قبل" onClick={() => setMonthOffset((offset) => offset - 1)}><ChevronRight size={15} className="flip" /></button>
        <b>{toFaDigits(persianMonthLabel.format(start))}</b>
        <button type="button" aria-label="ماه بعد" onClick={() => setMonthOffset((offset) => offset + 1)}><ChevronRight size={15} /></button>
      </header>
      <div className="datefield-weekdays">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}</div>
      <div className="datefield-grid">
        {cells.map((cell, index) => cell === null
          ? <span key={`blank-${index}`} className="datefield-blank" />
          : <button
            key={cell.key}
            type="button"
            className={`${cell.key === value ? 'selected' : ''}${cell.key === todayKey ? ' today' : ''}`}
            aria-pressed={cell.key === value}
            disabled={isDisabled(cell.key)}
            onClick={() => pick(cell.key)}
          >{toFaDigits(persianDayLabel.format(cell.date))}</button>)}
      </div>
      <footer>
        <button type="button" onClick={() => pick(todayKey)} disabled={isDisabled(todayKey)}>امروز</button>
      </footer>
    </div>}
  </div>
}
