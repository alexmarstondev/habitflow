import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import './ui.css'

export type SelectOption = { value: string; label: ReactNode; disabled?: boolean }

type SelectProps = {
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  label?: ReactNode
  placeholder?: string
  disabled?: boolean
  className?: string
  id?: string
  'aria-label'?: string
}

/**
 * Custom listbox. Replaces the native `<select>` so the control matches the
 * theme on every platform: button trigger, popover listbox, roving focus,
 * Arrow/Home/End/Enter/Escape keyboard support and outside-click dismissal.
 */
export function Select({
  value, options, onChange, label, placeholder = 'انتخاب کن', disabled, className = '', id, ...rest
}: SelectProps) {
  const generated = useId()
  const selectId = id ?? generated
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(() => Math.max(0, options.findIndex((item) => item.value === value)))
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const selected = options.find((item) => item.value === value)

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
      const active = listRef.current?.querySelector<HTMLElement>('[data-active="true"]')
      active?.scrollIntoView?.({ block: 'nearest' })
    })
  }, [open])

  function move(step: number) {
    setActive((current) => {
      let next = current
      for (let index = 0; index < options.length; index += 1) {
        next = (next + step + options.length) % options.length
        if (!options[next].disabled) break
      }
      return next
    })
  }

  function commit(index: number) {
    const option = options[index]
    if (!option || option.disabled) return
    onChange(option.value)
    setOpen(false)
  }

  function openList() {
    setActive(Math.max(0, options.findIndex((item) => item.value === value)))
    setOpen(true)
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (disabled) return
    if (!open) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        openList()
      }
      return
    }
    if (event.key === 'ArrowDown') { event.preventDefault(); move(1) }
    else if (event.key === 'ArrowUp') { event.preventDefault(); move(-1) }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0) }
    else if (event.key === 'End') { event.preventDefault(); setActive(options.length - 1) }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); commit(active) }
    else if (event.key === 'Escape' || event.key === 'Tab') setOpen(false)
  }

  return <div className={`select${open ? ' open' : ''} ${className}`.trim()} ref={rootRef}>
    {label && <span className="field-label" id={`${selectId}-label`}>{label}</span>}
    <button
      type="button"
      id={selectId}
      className="select-trigger"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-labelledby={label ? `${selectId}-label ${selectId}` : undefined}
      aria-label={rest['aria-label']}
      disabled={disabled}
      onClick={() => (open ? setOpen(false) : openList())}
      onKeyDown={onKeyDown}
    >
      <span className={selected ? 'select-value' : 'select-value placeholder'}>{selected?.label ?? placeholder}</span>
      <ChevronDown size={15} aria-hidden="true" />
    </button>
    {open && <ul className="select-list" role="listbox" ref={listRef} aria-labelledby={label ? `${selectId}-label` : undefined}>
      {options.map((option, index) => <li key={option.value}>
        <button
          type="button"
          role="option"
          className="select-option"
          aria-selected={option.value === value}
          aria-disabled={option.disabled || undefined}
          data-active={index === active}
          onMouseEnter={() => setActive(index)}
          onClick={() => commit(index)}
        >
          <span>{option.label}</span>
          {option.value === value && <Check size={14} aria-hidden="true" />}
        </button>
      </li>)}
    </ul>}
  </div>
}
