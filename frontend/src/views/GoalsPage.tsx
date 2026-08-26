import { useEffect, useState, type FormEvent } from 'react'
import { Plus, Target, Trash2 } from 'lucide-react'
import { createGoal, deleteGoal, getGoals, updateGoal, type Goal } from '../api'
import Illustration from '../components/Illustration'

const CATEGORIES: [string, string][] = [
  ['learning', '📚 یادگیری'], ['coding', '💻 کدنویسی'], ['health', '🏋️ سلامت'],
  ['mind', '🧠 ذهن'], ['language', '🌍 زبان'], ['work', '💼 کار'],
  ['creative', '🎨 خلاقیت'], ['other', '⚡ سایر'],
]

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[] | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  function refresh() { getGoals().then((g) => setGoals(g.goals)).catch(() => setGoals([])) }
  useEffect(() => { refresh() }, [])

  async function changeValue(goal: Goal, delta: number) {
    const next = Math.max(0, goal.current_value + delta)
    // optimistic
    setGoals((rows) => rows?.map((r) => r.id === goal.id
      ? { ...r, current_value: next, progress_pct: Math.min(100, Math.round(next / (r.target_value || 1) * 100)) }
      : r) ?? null)
    try { await updateGoal(goal.id, next) } catch { refresh() }
  }

  async function remove(goalId: string) {
    await deleteGoal(goalId).catch(() => undefined)
    refresh()
  }

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">LONG-TERM MISSIONS</span><h1>اهداف <em>من</em></h1></div>
      <button className="quick-action" onClick={() => setCreateOpen(true)}><Plus size={15} /> هدف جدید</button>
    </header>

    {!goals && <div className="skeleton-view"><div className="skel skel-card" /><div className="skel skel-card" /></div>}
    {goals && goals.length === 0 && <div className="empty-state illustrated">
      <Illustration kind="goal" />
      <b>هنوز هدفی تعریف نکردی</b>
      <p>یک هدف بلندمدت بساز — مثل «۱۰۰ ساعت کدنویسی» یا «۵۰ چالش امنیتی» — و پیشرفتش را اینجا ببین.</p>
    </div>}

    <div className="goal-list">
      {goals?.map((goal) => (
        <section key={goal.id} className={`goal-card ${goal.done ? 'done' : ''}`}>
          <div className="goal-top">
            <b>{CATEGORIES.find(([k]) => k === goal.category)?.[1] ?? '🎯'} {goal.title}</b>
            <button aria-label="حذف" onClick={() => void remove(goal.id)}><Trash2 size={14} /></button>
          </div>
          {goal.description && <p>{goal.description}</p>}
          <div className="goal-progress-line"><i style={{ width: `${goal.progress_pct}%` }} /></div>
          <div className="goal-meta">
            <span>{Math.round(goal.current_value * 10) / 10} / {goal.target_value} {goal.unit}</span>
            <span>{goal.progress_pct}%{goal.target_date ? ` · تا ${goal.target_date}` : ''}</span>
          </div>
          {!goal.done && <>
            <div className="goal-actions">
              <button onClick={() => void changeValue(goal, 1)}>+1</button>
              <button onClick={() => void changeValue(goal, 5)}>+5</button>
              <button onClick={() => void changeValue(goal, -1)}>−1</button>
            </div>
            <input type="range" min={0} max={goal.target_value} step={goal.target_value <= 20 ? 1 : 5}
              value={goal.current_value} onChange={(e) => {
                const v = Number(e.target.value)
                setGoals((rows) => rows?.map((r) => r.id === goal.id ? { ...r, current_value: v } : r) ?? null)
              }} onMouseUp={(e) => void updateGoal(goal.id, Number((e.target as HTMLInputElement).value))}
              onTouchEnd={(e) => void updateGoal(goal.id, Number((e.target as HTMLInputElement).value))} aria-label="پیشرفت هدف" />
          </>}
        </section>
      ))}
    </div>

    {createOpen && <CreateModal onClose={() => setCreateOpen(false)} onCreated={() => { setCreateOpen(false); refresh() }} />}
  </div>
}

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [target, setTarget] = useState<number | ''>(100)
  const [unit, setUnit] = useState('')
  const [category, setCategory] = useState('other')
  const [targetDate, setTargetDate] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || busy) return
    setBusy(true)
    try {
      await createGoal({
        title: title.trim(), description, target_value: Number(target) || 100,
        unit, category, target_date: targetDate || undefined,
      })
      onCreated()
    } finally { setBusy(false) }
  }

  return <div className="modal-backdrop" onClick={onClose}>
    <form className="modal wide" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
      <span className="section-label">NEW GOAL</span>
      <h2><Target size={16} /> هدف جدید</h2>
      <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان هدف؛ مثلاً یادگیری پایتون" maxLength={140} required />
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="توضیح (اختیاری)" rows={2} maxLength={1000} />
      <div className="modal-grid">
        <label>مقدار هدف<input type="number" min={1} value={target} onChange={(e) => setTarget(e.target.value === '' ? '' : Number(e.target.value))} required /></label>
        <label>واحد<input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="ساعت / جلسه / …" maxLength={24} /></label>
        <label>دسته<select value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></label>
        <label>تاریخ هدف<input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} /></label>
      </div>
      <button type="submit" disabled={busy || !title.trim()}>{busy ? '…' : 'ایجاد هدف'} <Plus size={15} /></button>
    </form>
  </div>
}
