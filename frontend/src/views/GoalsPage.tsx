import { useEffect, useState, type FormEvent } from 'react'
import { Plus, Target, Trash2, Check } from 'lucide-react'
import { createGoal, deleteGoal, getGoals, toggleGoalChecklistItem, updateGoal, type Goal } from '../api'
import Illustration from '../components/Illustration'
import { EmptyState } from '../components/ui/EmptyState'
import { ColorPicker, IconPicker } from '../components/IconColorPicker'
import { NumberStepper } from '../components/ui/NumberStepper'
import { renderHabitIcon } from '../lib/habitIcon'
import { percentOf, toFaDigits } from '../lib/format'
import { Input } from '../components/ui/Input'
import { Select } from '../components/ui/Select'
import { DateField } from '../components/ui/DateField'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { Modal } from '../components/ui/Modal'
import { useConfirm } from '../components/ui/ConfirmDialog'
import { Slider } from '../components/ui/Slider'
import { GOAL_CATEGORIES as CATEGORIES } from '../lib/goalCategories'

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[] | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const { confirm, dialog } = useConfirm()

  function refresh() { getGoals().then((g) => setGoals(g.goals)).catch(() => setGoals([])) }
  useEffect(() => { refresh() }, [])

  function isChecklist(goal: Goal) {
    return (goal.checklist_total ?? 0) > 0
  }

  async function changeValue(goal: Goal, delta: number) {
    const next = Math.max(0, goal.current_value + delta)
    // optimistic
    setGoals((rows) => rows?.map((r) => r.id === goal.id
      ? { ...r, current_value: next, progress_pct: percentOf(next, r.target_value) }
      : r) ?? null)
    try { await updateGoal(goal.id, next) } catch { refresh() }
  }

  async function toggleChecklist(goal: Goal, index: number) {
    // optimistic
    const total = goal.checklist_total ?? 0
    const done = (goal.checklist_done ?? 0) + (goal.checklist?.[index]?.done ? -1 : 1)
    setGoals((rows) => rows?.map((r) => r.id === goal.id
      ? {
          ...r,
          checklist: r.checklist?.map((it, idx) => idx === index ? { ...it, done: !it.done } : it),
          checklist_done: done,
          progress_pct: total ? percentOf(done, total) : r.progress_pct,
          done: total > 0 && done >= total,
        }
      : r) ?? null)
    const outcome = await toggleGoalChecklistItem(goal.id, index).catch(() => null)
    if (outcome) {
      setGoals((rows) => rows?.map((r) => r.id === goal.id
        ? { ...r, checklist_done: outcome.checklist_done, checklist_total: outcome.checklist_total, progress_pct: outcome.progress_pct, done: outcome.done }
        : r) ?? null)
    } else {
      refresh()
    }
  }

  async function remove(goalId: string) {
    const ok = await confirm({
      title: 'حذف هدف',
      message: 'این هدف و همهٔ گام‌هایش حذف شود؟ این عمل بازگشت‌پذیر نیست.',
      tone: 'danger',
    })
    if (!ok) return
    await deleteGoal(goalId).catch(() => undefined)
    refresh()
  }

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">LONG-TERM MISSIONS</span><h1>اهداف <em>من</em></h1></div>
      <button className="quick-action" onClick={() => setCreateOpen(true)}><Plus size={15} /> هدف جدید</button>
    </header>

    {goals && goals.length > 0 && (() => {
      const total = goals.length
      const done = goals.filter((g) => g.done).length
      const active = total - done
      return (
        <div className="goal-summary">
          <div className="gs-card">
            <small>کل اهداف</small><b className="font-num">{total}</b>
          </div>
          <div className="gs-card">
            <small>در جریان</small><b className="font-num">{active}</b>
          </div>
          <div className="gs-card done">
            <small>تکمیل‌شده</small><b className="font-num">{done}</b>
          </div>
        </div>
      )
    })()}

    {!goals && <PageSkeleton />}
    {goals && goals.length === 0 && <EmptyState
      variant="illustrated"
      icon={<Illustration kind="goal" />}
      title="هنوز هدفی تعریف نکردی"
      description="یک هدف بلندمدت بساز — مثل «۱۰۰ ساعت کدنویسی» یا «۵۰ چالش امنیتی» — و پیشرفتش را اینجا ببین."
    />}

    <div className="goal-list stagger">
      {goals?.map((goal) => (
        <section key={goal.id} className={`goal-card ${goal.done ? 'done' : ''}`}>
          <div className="goal-top">
            <span className="goal-icon" style={goal.color ? { color: goal.color } : undefined}>
              {renderHabitIcon(goal.icon, 20)}
            </span>
            <div className="goal-title">
              <span className="goal-cat">{CATEGORIES.find(([k]) => k === goal.category)?.[1] ?? ''}</span>
              <b>{goal.title}</b>
            </div>
            <button className="goal-delete" aria-label="حذف" title="حذف هدف" onClick={() => void remove(goal.id)}>
              <Trash2 size={14} />
            </button>
          </div>
          {goal.description && <p>{goal.description}</p>}
          <div className={`goal-progress-line ${goal.done ? 'complete' : ''}`}>
            <i style={{ width: `${goal.progress_pct}%` }} />
            {goal.done && <span className="goal-done-badge"><Check size={12} strokeWidth={3} /> انجام شد</span>}
          </div>

          {isChecklist(goal) ? (
            <>
              <ul className="goal-checklist">
                {(goal.checklist ?? []).map((item, idx) => (
                  <li key={idx} className={`goal-ci ${item.done ? 'done' : ''}`}>
                    <button
                      className={`goal-check ${item.done ? 'checked' : ''}`}
                      aria-label={item.done ? 'انجام‌نشده کن' : 'انجام‌شده کن'}
                      onClick={() => void toggleChecklist(goal, idx)}
                    >
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none">
                        <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6"
                          strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <span className="goal-ci-text">{item.text}</span>
                  </li>
                ))}
              </ul>
              <div className="goal-meta">
                <span>✓ {goal.checklist_done}/{goal.checklist_total} مورد</span>
                <span>{toFaDigits(Math.round(goal.progress_pct))}٪{goal.target_date ? ` · تا ${goal.target_date}` : ''}</span>
              </div>
            </>
          ) : (
            <>
              <div className="goal-meta">
                <span>{Math.round(goal.current_value * 10) / 10} / {goal.target_value} {goal.unit}</span>
                <span>{toFaDigits(Math.round(goal.progress_pct))}٪{goal.target_date ? ` · تا ${goal.target_date}` : ''}</span>
              </div>
              {!goal.done && <>
                <div className="goal-actions">
                  <button onClick={() => void changeValue(goal, 1)}>+1</button>
                  <button onClick={() => void changeValue(goal, 5)}>+5</button>
                  <button onClick={() => void changeValue(goal, -1)}>−1</button>
                </div>
                <Slider
                  value={goal.current_value}
                  min={0}
                  max={goal.target_value}
                  step={goal.target_value <= 20 ? 1 : 5}
                  onChange={(v) => setGoals((rows) => rows?.map((r) => r.id === goal.id ? { ...r, current_value: v } : r) ?? null)}
                  onCommit={(v) => void updateGoal(goal.id, v)}
                  label="پیشرفت هدف"
                  showValue
                />
              </>}
            </>
          )}
        </section>
      ))}
    </div>

    {createOpen && <CreateModal onClose={() => setCreateOpen(false)} onCreated={() => { setCreateOpen(false); refresh() }} />}
    {dialog}
  </div>
}

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [target, setTarget] = useState<number | ''>(100)
  const [unit, setUnit] = useState('')
  const [category, setCategory] = useState('other')
  const [targetDate, setTargetDate] = useState('')
  const [checklist, setChecklist] = useState(['', ''])
  const [icon, setIcon] = useState('target')
  const [color, setColor] = useState('')
  const [busy, setBusy] = useState(false)

  const checklistItems = checklist.map((c) => c.trim()).filter((c) => c.length > 0)
  const useChecklist = checklistItems.length > 0

  function setItem(index: number, text: string) {
    setChecklist((rows) => rows.map((r, i) => (i === index ? text : r)))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || busy) return
    setBusy(true)
    try {
      await createGoal({
        title: title.trim(), description, target_value: Number(target) || 100,
        unit, category, target_date: targetDate || undefined,
        checklist: useChecklist ? checklistItems : undefined,
        icon, color: color || undefined,
      })
      onCreated()
    } finally { setBusy(false) }
  }

  return <Modal
    open
    onClose={onClose}
    className="wide"
    title={<><Target size={16} /> هدف جدید</>}
    footer={<button type="submit" form="goal-create-form" disabled={busy || !title.trim()}>{busy ? '…' : 'ایجاد هدف'} <Plus size={15} /></button>}
  >
      <form id="goal-create-form" onSubmit={submit}>
      <span className="section-label">NEW GOAL</span>
      <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان هدف؛ مثلاً یادگیری پایتون" maxLength={140} required />
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="توضیح (اختیاری)" rows={2} maxLength={1000} />
      <div className="icon-color-row">
        <span>آیکون</span><IconPicker value={icon} onPick={setIcon} />
        <span>رنگ</span><ColorPicker value={color} onPick={setColor} />
      </div>

      <label className="field-label">📝 چک‌لیست گام‌ها <small className="muted">(خالی بگذاری، هدف عددی می‌شود)</small></label>
      {checklist.map((item, index) => (
        <div className="checklist-input-row" key={index}>
          <input
            value={item}
            onChange={(e) => setItem(index, e.target.value)}
            placeholder={`گام ${index + 1} — مثلاً «${['آموختن مبانی', 'ساخت نمونهٔ اولیه', 'انتشار نسخهٔ نهایی'][index] ?? 'گام بعدی'}»`}
            maxLength={120}
          />
          {index >= 2 && <button type="button" className="icon-ghost" aria-label="حذف گام" onClick={() => setChecklist((rows) => rows.filter((_, i) => i !== index))}><Trash2 size={14} /></button>}
        </div>
      ))}
      <button type="button" className="btn secondary small add-step" onClick={() => setChecklist((rows) => [...rows, ''])} disabled={checklist.length >= 12}>
        <Plus size={13} /> افزودن گام
      </button>

      {!useChecklist && <div className="modal-grid">
        <label>مقدار هدف<NumberStepper value={target} min={1} label="مقدار هدف" onChange={setTarget} /></label>
        <Input label="واحد" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="ساعت / جلسه / …" maxLength={24} />
        <Select label="دسته" value={category} onChange={setCategory}
          options={CATEGORIES.map(([k, l]) => ({ value: k, label: l }))} />
        <DateField label="تاریخ هدف" value={targetDate} onChange={setTargetDate} />
      </div>}
      </form>
  </Modal>
}
