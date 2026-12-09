import { useEffect, useRef, useState } from 'react'
import { Check, Search, Sparkles, X } from 'lucide-react'
import { NAV_ITEMS, type View } from '../lib/nav'
import { syncProvider } from '../api'
import { useFocusTrap } from '../lib/useFocusTrap'
import { PERSIAN_LATN } from '../lib/format'
import { EmptySearchArt } from '../components/Illustrations/EmptySearchArt'

type Command = {
  id: string
  label: string
  hint?: string
  icon: 'nav' | 'action'
  run: () => void
}

type PaletteProps = {
  open: boolean
  onClose: () => void
  onNavigate: (view: View) => void
  onAddHabit: () => void
  onStartFocus: () => void
  onToggleFirstPendingHabit: () => void
}

export function CommandPalette({ open, onClose, onNavigate, onAddHabit, onStartFocus, onToggleFirstPendingHabit }: PaletteProps) {
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  useFocusTrap(panelRef, open, onClose)

  useEffect(() => {
    if (open) { window.setTimeout(() => inputRef.current?.focus(), 30) }
  }, [open])

  if (!open) return null

  const commands: Command[] = [
    { id: 'add-habit', label: 'افزودن عادت جدید', hint: 'عملیات', icon: 'action', run: () => { onAddHabit(); onClose() } },
    { id: 'start-focus', label: 'شروع جلسه فوکوس', hint: 'تمرکز', icon: 'action', run: () => { onNavigate('focus'); onStartFocus(); onClose() } },
    { id: 'complete-habit', label: 'تکمیل اولین عادت باقی‌مانده امروز', hint: 'عملیات', icon: 'action', run: () => { onNavigate('dashboard'); onToggleFirstPendingHabit(); onClose() } },
    ...NAV_ITEMS.map((item): Command => ({
      id: `nav-${item.view}`,
      label: `رفتن به ${item.label}`,
      hint: item.shortcut,
      icon: 'nav',
      run: () => { onNavigate(item.view); onClose() },
    })),
    {
      id: 'sync-github',
      label: 'همگام‌سازی GitHub',
      hint: 'اتصال‌ها',
      icon: 'action',
      run: () => { onNavigate('connections'); void syncProvider('github').catch(() => undefined); onClose() },
    },
    {
      id: 'open-activity',
      label: 'باز کردن نمودار فعالیت',
      hint: 'فعالیت',
      icon: 'action',
      run: () => { onNavigate('activity'); onClose() },
    },
    // Views that left the desktop sidebar keep their route; this is the door
    // that stays open for them (same pattern as open-activity above).
    { id: 'open-calendar', label: 'رفتن به تقویم', hint: 'تاریخ', icon: 'nav', run: () => { onNavigate('calendar'); onClose() } },
    { id: 'open-leaderboard', label: 'رفتن به جدول امتیاز', hint: 'اجتماع', icon: 'nav', run: () => { onNavigate('leaderboard'); onClose() } },
    { id: 'open-groups', label: 'رفتن به گروه‌ها', hint: 'اجتماع', icon: 'nav', run: () => { onNavigate('groups'); onClose() } },
    { id: 'open-profile', label: 'رفتن به پروفایل', hint: 'حساب', icon: 'nav', run: () => { onNavigate('profile'); onClose() } },
    { id: 'open-appearance', label: 'رفتن به ظاهر و تم‌ها', hint: 'ظاهر', icon: 'nav', run: () => { onNavigate('appearance'); onClose() } },
    { id: 'open-connections', label: 'رفتن به اتصال‌ها', hint: 'اتصال', icon: 'nav', run: () => { onNavigate('connections'); onClose() } },
  ]

  const filtered = commands.filter((c) =>
    !query.trim() || c.label.includes(query.trim()) || c.hint?.toLowerCase().includes(query.toLowerCase()),
  )

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown') { event.preventDefault(); setCursor((c) => Math.min(c + 1, filtered.length - 1)) }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setCursor((c) => Math.max(c - 1, 0)) }
    else if (event.key === 'Enter') { event.preventDefault(); filtered[cursor]?.run() }
    else if (event.key === 'Escape') { onClose() }
  }

  return <div className="palette-backdrop" onClick={onClose}>
    <div className="palette" ref={panelRef} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Command Center" tabIndex={-1}>
      <div className="palette-input">
        <Search size={16} />
        <input ref={inputRef} value={query} placeholder="جستجوی دستور… (Add habit، Focus، Activity)"
          aria-label="جستجوی دستور" onChange={(e) => { setQuery(e.target.value); setCursor(0) }} onKeyDown={onKeyDown} />
        <kbd>ESC</kbd>
      </div>
      <div className="palette-list">
        {filtered.length === 0 && <div className="palette-empty"><EmptySearchArt /><span>چیزی پیدا نشد</span></div>}
        {filtered.map((command, i) => (
          <button key={command.id}
            className={`palette-item ${i === cursor ? 'active' : ''}`}
            onMouseEnter={() => setCursor(i)}
            onClick={() => command.run()}>
            {command.icon === 'action' ? <Sparkles size={14} /> : <Search size={14} className="dim" />}
            <span>{command.label}</span>
            {command.hint && <kbd>{command.hint}</kbd>}
          </button>
        ))}
      </div>
      <div className="palette-foot">
        <span><kbd>↑↓</kbd> حرکت</span>
        <span><kbd>↵</kbd> اجرا</span>
      </div>
    </div>
  </div>
}

export function NotificationCenter({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [notes, setNotes] = useState<{
    notifications: { id: string; kind: string; title: string; text: string; at: string; read: boolean }[]
    unread: number
  } | null>(null)

  // Anchored popover, not a modal: no Tab trap, but Escape still dismisses.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    void import('../api').then(({ getNotifications }) =>
      getNotifications().then(setNotes).catch(() => undefined),
    )
  }, [open])

  async function markAll() {
    const { markNotificationsRead } = await import('../api')
    await markNotificationsRead([], true)
    await import('../api').then(({ getNotifications }) =>
      getNotifications().then(setNotes).catch(() => undefined),
    )
  }

  async function dismiss(id: string) {
    const { dismissNotification } = await import('../api')
    await dismissNotification(id).catch(() => undefined)
    setNotes((current) => current ? {
      notifications: current.notifications.filter((n) => n.id !== id),
      unread: current.unread,
    } : current)
  }

  if (!open) return null
  return <div className="notif-panel" role="dialog" aria-label="اعلان‌ها">
    <div className="notif-head">
      <b>اعلان‌ها</b>
      <div>
        <button onClick={() => void markAll()}><Check size={14} /> خواندن همه</button>
        <button aria-label="بستن" onClick={onClose}><X size={14} /></button>
      </div>
    </div>
    {!notes && <div className="notif-empty">در حال بارگذاری…</div>}
    {notes && notes.notifications.length === 0 && <div className="notif-empty">فعلاً اعلانی نداری</div>}
    {notes?.notifications.slice(0, 12).map((note) => (
      <div key={note.id} className={`notif-row ${note.read ? '' : 'unread'}`}>
        <div><b>{note.title}</b>{note.text && <small>{note.text}</small>}<time>{new Date(note.at).toLocaleDateString(PERSIAN_LATN)}</time></div>
        <button aria-label="حذف" onClick={() => void dismiss(note.id)}><X size={14} /></button>
      </div>
    ))}
  </div>
}
