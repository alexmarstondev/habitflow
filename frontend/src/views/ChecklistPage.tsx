import { useCallback, useEffect, useRef, useState } from 'react'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { Toast } from '../components/ui/Toast'
import { useToast } from '../components/ui/useToast'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { CompletionCheck } from '../components/ui/CompletionCheck'
import { EmptyState } from '../components/ui/EmptyState'
import { ProgressBar } from '../components/ui/ProgressBar'
import {
  Check, ChevronLeft, ChevronRight, ClipboardCheck, GripVertical, Pencil, Plus, Trash2, CalendarClock, Archive,
} from 'lucide-react'
import {
  addChecklistItem, deleteChecklistItem, editChecklistItem, getChecklist,
  finalizeDay, reorderChecklist, type DailyChecklistItem,
} from '../api'
import './ChecklistPage.css'
import { PERSIAN_LATN, isoDay, parseDay, percentOf, toFaDigits } from '../lib/format'
import { animateSuccess, useCountThrough } from '../lib/motion/anime'

function addDays(date: string | undefined, amount: number): string {
  const value = parseDay(date ?? isoDay(new Date()))
  value.setDate(value.getDate() + amount)
  return isoDay(value)
}

function localIsoDate(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function displayDate(date: string | undefined): { title: string; detail: string } {
  const longDate = (iso: string) => new Intl.DateTimeFormat(PERSIAN_LATN, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(parseDay(iso))
  // Every branch must produce a Persian long date: an empty detail made the
  // header fall back to the raw ISO `day` from the API (2026-12-07).
  if (!date) return { title: 'امروز', detail: longDate(localIsoDate()) }
  const today = localIsoDate()
  const yesterday = addDays(today, -1)
  const tomorrow = addDays(today, 1)
  if (date === today) return { title: 'امروز', detail: longDate(date) }
  if (date === yesterday) return { title: 'دیروز', detail: longDate(date) }
  if (date === tomorrow) return { title: 'فردا', detail: longDate(date) }
  return {
    title: new Intl.DateTimeFormat(PERSIAN_LATN, { weekday: 'long' }).format(parseDay(date)),
    detail: longDate(date),
  }
}

export default function ChecklistPage({ selectedDate, onDateChange }: { selectedDate?: string; onDateChange?: (date: string) => void }) {
  const [items, setItems] = useState<DailyChecklistItem[]>([])
  const [day, setDay] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [showFinalization, setShowFinalization] = useState(false)
  const [newText, setNewText] = useState('')
  const [busy, setBusy] = useState(false)
  // First load must show a placeholder, not the "no tasks yet" empty state:
  // items === [] is indistinguishable from "nothing added yet" until the
  // fetch lands, so without this guard the page flashes an empty state.
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const { message: toast, showToast, dismiss } = useToast()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmStep, setConfirmStep] = useState<'initial' | 'warning'>('initial')
  const [dragId, setDragId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const finalizingRef = useRef(false)

  const load = useCallback(() => {
    getChecklist(selectedDate).then((r) => {
      setItems(r.items)
      setDay(r.day)
      setSubmitted(r.submitted)
      setShowFinalization(r.show_finalization)
    }).catch(() => showToast('بارگذاری چک‌لیست انجام نشد'))
      .finally(() => setLoading(false))
  }, [selectedDate, showToast])

  useEffect(() => { load() }, [load])

  const done = items.filter((i) => i.done).length
  const total = items.length
  const progress = percentOf(done, total)

  // Micro-motion (Anime.js): count the label through the change instead of
  // teleporting it; the bar fill itself stays CSS-transitioned.
  useCountThrough(total > 0 ? done : null, '.checklist-progress .progressbar-head span',
    (v) => `پیشرفت امروز: ${toFaDigits(Math.round(v))} از ${toFaDigits(total)}`)

  async function addItem() {
    if (!newText.trim() || busy) return
    setBusy(true)
    try {
      const r = await addChecklistItem(newText.trim(), undefined, selectedDate)
      setItems((prev) => [...prev, r.item])
      setNewText('')
      inputRef.current?.focus()
    } catch {
      showToast('افزودن مورد انجام نشد')
    } finally { setBusy(false) }
  }

  async function toggleItem(item: DailyChecklistItem) {
    // optimistic
    setItems((prev) => prev.map((i) => i.id === item.id ? { ...i, done: !i.done } : i))
    try {
      await editChecklistItem(item.id, { done: !item.done }, selectedDate)
    } catch {
      showToast('تغییر وضعیت ذخیره نشد')
      load()
    }
  }

  const [pendingDelete, setPendingDelete] = useState<string | null>(null)

  async function removeItem(id: string) {
    // Section 10: destructive actions always confirm first.
    setPendingDelete(id)
  }

  async function confirmRemove() {
    if (!pendingDelete) return
    const id = pendingDelete
    setPendingDelete(null)
    setItems((prev) => prev.filter((i) => i.id !== id))
    try {
      await deleteChecklistItem(id, selectedDate)
    } catch {
      showToast('حذف مورد انجام نشد؛ دوباره تلاش کن.')
      load()
    }
  }

  function startEdit(item: DailyChecklistItem) {
    setEditingId(item.id)
    setEditText(item.text)
  }

  async function saveEdit() {
    if (!editingId || !editText.trim()) return
    setItems((prev) => prev.map((i) => i.id === editingId ? { ...i, text: editText.trim() } : i))
    setEditingId(null)
    try {
      await editChecklistItem(editingId, { text: editText.trim() }, selectedDate)
    } catch {
      showToast('ویرایش مورد انجام نشد')
      load()
    }
  }

  async function handleReorder(itemId: string, direction: 'up' | 'down') {
    const idx = items.findIndex((i) => i.id === itemId)
    if (idx < 0) return
    const newIdx = direction === 'up' ? idx - 1 : idx + 1
    if (newIdx < 0 || newIdx >= items.length) return
    const newItems = [...items]
    const [moved] = newItems.splice(idx, 1)
    newItems.splice(newIdx, 0, moved)
    setItems(newItems)
    try {
      await reorderChecklist(newItems.map((i) => i.id), selectedDate)
    } catch {
      showToast('ترتیب موارد ذخیره نشد')
      load()
    }
  }

  async function handleFinalize(action: 'keep' | 'archive') {
    if (finalizingRef.current) return
    finalizingRef.current = true
    setConfirmOpen(false)
    setBusy(true)
    try {
      const result = await finalizeDay(action)
      setSubmitted(true)
      let msg = action === 'archive'
        ? 'روز ثبت شد و چک‌لیست پاکسازی شد'
        : 'روز با موفقیت ثبت شد'
      if (result.report_sent && result.report_sent > 0) {
        msg += ` — گزارش به مدیر ارسال شد ✅`
      } else if (result.report_failed && result.report_failed > 0) {
        msg += ' — ارسال گزارش ناموفق بود'
      } else if (result.report_queued) {
        msg += ' — گزارش در صف ارسال'
      }
      showToast(msg, 4000)
    } catch { showToast('خطا در ثبت روز') }
    finally { setBusy(false); finalizingRef.current = false }
  }

  function openFinalizeModal() {
    setConfirmStep('initial')
    setConfirmOpen(true)
  }

  const hours = new Date().getHours()
  const isAfter7PM = hours >= 19
  const friendlyDate = displayDate(selectedDate)

  if (loading) return <PageSkeleton className="checklist-view" title cards={4} />

  return (
    <div className="page-view checklist-view">
      <header className="page-header">
        <div>
          <span className="section-label">DAILY TASKS</span>
          <h1>چک‌لیست <em>{friendlyDate.title}</em></h1>
          {(friendlyDate.detail || day) && <p className="checklist-date">{friendlyDate.detail || day}</p>}
        </div>
        {onDateChange && <div className="date-stepper">
          <button aria-label="روز بعد" onClick={() => onDateChange(addDays(selectedDate, 1))}><ChevronRight size={16} /></button>
          <button aria-label="روز قبل" onClick={() => onDateChange(addDays(selectedDate, -1))}><ChevronLeft size={16} /></button>
        </div>}
        {submitted && (
          <span className="checklist-submitted-badge">
            <Check size={14} /> ثبت شده
          </span>
        )}
      </header>

      {/* Progress bar */}
      {total > 0 && (
        <ProgressBar
          className="checklist-progress"
          value={progress}
          label={`پیشرفت امروز: ${toFaDigits(done)} از ${toFaDigits(total)}`}
          showValue
          size="sm"
        />
      )}

      {/* Quick add — first, because adding a task is the one action this page
          exists for; it used to sit below the list where it read as an
          afterthought. */}
      <div className="checklist-add-row">
        <input
          ref={inputRef}
          className="checklist-add-input"
          aria-label="افزودن مورد به چک‌لیست"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') addItem() }}
          placeholder="وظیفه‌ای برای امروز داری؟ بنویس و Enter بزن…"
          maxLength={200}
          disabled={submitted}
        />
        <button
          className="btn primary"
          onClick={() => addItem()}
          disabled={!newText.trim() || busy || submitted}
        >
          {busy ? '…' : <><Plus size={16} /> افزودن</>}
        </button>
      </div>

      {/* Items */}
      <div className="checklist-items" ref={listRef}>
        {items.length === 0 && !busy && (
          <EmptyState
            icon={<ClipboardCheck size={24} />}
            title="چک‌لیست خالی است"
            description="امروز چه کارهایی داری؟ وظایفت را اضافه کن."
          />
        )}

        {items.map((item, index) => (
          <div
            key={item.id}
            className={`checklist-item ${item.done ? 'done' : ''} ${dragId === item.id ? 'dragging' : ''}`}
            draggable
            onDragStart={() => setDragId(item.id)}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragId && dragId !== item.id) {
                const fromIdx = items.findIndex((i) => i.id === dragId)
                const toIdx = index
                const newItems = [...items]
                const [moved] = newItems.splice(fromIdx, 1)
                newItems.splice(toIdx, 0, moved)
                setItems(newItems)
                reorderChecklist(newItems.map((i) => i.id), selectedDate).catch(() => {
                  showToast('ترتیب موارد ذخیره نشد')
                  load()
                })
              }
              setDragId(null)
            }}
          >
            <CompletionCheck
              checked={item.done}
              size={26}
              label={item.text}
              onToggle={(event) => {
                toggleItem(item)
                if (!item.done) animateSuccess(event.currentTarget)
              }}
            />

            {editingId === item.id ? (
              <input
                className="checklist-edit-input"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveEdit()
                  if (e.key === 'Escape') setEditingId(null)
                }}
                onBlur={saveEdit}
                autoFocus
                maxLength={200}
              />
            ) : (
              <span className={`checklist-text ${item.done ? 'done' : ''}`}>
                {item.text}
              </span>
            )}

            <div className="checklist-item-actions">
              <button className="cl-action" onClick={() => handleReorder(item.id, 'up')} disabled={index === 0} title="بالا">
                <GripVertical size={14} />
              </button>
              <button className="cl-action" onClick={() => startEdit(item)} title="ویرایش">
                <Pencil size={14} />
              </button>
              <button className="cl-action danger" onClick={() => removeItem(item.id)} title="حذف">
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {pendingDelete && <Modal open onClose={() => setPendingDelete(null)} title="حذف مورد چک‌لیست">
        <p>این مورد برای همیشه حذف می‌شود. مطمئنی؟</p>
        <div className="modal-actions">
          <Button variant="ghost" onClick={() => setPendingDelete(null)}>انصراف</Button>
          <Button variant="danger" onClick={() => void confirmRemove()}>حذف کن</Button>
        </div>
      </Modal>}

      {/* Finalize Day button */}
      {showFinalization && !submitted && total > 0 && (
        <div className="checklist-finalize-section">
          <button
            className="btn primary finalize-btn"
            onClick={openFinalizeModal}
            disabled={busy}
          >
            <CalendarClock size={16} /> ثبت نهایی روز
          </button>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmOpen && (
        <Modal
          open
          onClose={() => setConfirmOpen(false)}
          title={confirmStep === 'initial' ? 'آیا مطمئنی؟' : 'چک‌لیست چه بشه؟'}
          className="finalize-modal"
        >
          {confirmStep === 'initial' ? (
            <>
              <div className="modal-mark"><CalendarClock size={18} /></div>
              <span className="section-label">FINALIZE DAY</span>
              <p>می‌خوای روزت رو نهایی کنی؟</p>
              <div className="finalize-actions">
                <button className="btn primary" onClick={() => {
                  if (isAfter7PM) setConfirmStep('warning')
                  else handleFinalize('keep')
                }}>
                  <Check size={16} /> بله، ثبت کن
                </button>
                <button className="btn" onClick={() => setConfirmOpen(false)}>انصراف</button>
              </div>
            </>
          ) : (
            <>
              <div className="modal-mark warning"><Archive size={18} /></div>
              <span className="section-label">CHECKLIST OPTIONS</span>
              <p className="finalize-warning-text">
                چک‌لیست امروز بعد از ثبت پاک می‌شه.
              </p>
              <div className="finalize-options">
                <button className="finalize-option" onClick={() => handleFinalize('archive')}>
                  <Archive size={18} />
                  <div>
                    <b>پاکسازی و فردا</b>
                    <span>چک‌لیست امروز حذف بشه و فردا شروع کنی</span>
                  </div>
                </button>
                <button className="finalize-option secondary" onClick={() => handleFinalize('keep')}>
                  <ClipboardCheck size={18} />
                  <div>
                    <b>نگه‌داشتن</b>
                    <span>چک‌لیست حذف نشه تا خودت پاکش کنی</span>
                  </div>
                </button>
              </div>
              <button className="btn ghost" onClick={() => setConfirmStep('initial')} style={{ marginTop: 8 }}>
                بازگشت
              </button>
            </>
          )}
        </Modal>
      )}

      {toast && <Toast message={toast} onDismiss={dismiss} />}
    </div>
  )
}
