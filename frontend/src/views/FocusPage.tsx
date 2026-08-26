import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Square, Timer as TimerIcon } from 'lucide-react'
import { completeFocus, getFocusHistory, type FocusSession } from '../api'
import Illustration from '../components/Illustration'

const PRESETS = [25, 50, 90]
type Phase = 'idle' | 'running' | 'paused'

export default function FocusPage() {
  const [preset, setPreset] = useState(25)
  const [customMinutes, setCustomMinutes] = useState<number | ''>(25)
  const [phase, setPhase] = useState<Phase>('idle')
  const [remaining, setRemaining] = useState(25 * 60)
  const [label, setLabel] = useState('')
  const [history, setHistory] = useState<FocusSession[]>([])
  const [todayMinutes, setTodayMinutes] = useState(0)
  const [toast, setToast] = useState('')
  const intervalRef = useRef<number | null>(null)
  const startedRef = useRef<number>(0)

  useEffect(() => { void loadHistory() }, [])

  async function loadHistory() {
    try {
      const data = await getFocusHistory(20)
      setHistory(data.sessions); setTodayMinutes(data.summary.today_minutes)
    } catch { /* silent */ }
  }

  function start(minutes?: number) {
    const mins = minutes ?? (typeof customMinutes === 'number' ? customMinutes : preset)
    if (mins < 1) return
    setPreset(mins)
    setRemaining(mins * 60)
    startedRef.current = Date.now()
    setPhase('running')
    clearInterval(intervalRef.current!)
    intervalRef.current = window.setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) { finish(mins); return 0 }
        return r - 1
      })
    }, 1000)
  }

  function pause() { if (phase === 'running') { clearInterval(intervalRef.current!); setPhase('paused') } }
  function resume() {
    if (phase !== 'paused') return
    setPhase('running')
    intervalRef.current = window.setInterval(() => {
      setRemaining((r) => { if (r <= 1) { finish(preset); return 0 } ; return r - 1 })
    }, 1000)
  }

  async function finish(autoMinutes?: number) {
    clearInterval(intervalRef.current!)
    const elapsedSec = autoMinutes ? autoMinutes * 60 : Math.round((Date.now() - startedRef.current) / 1000)
    const minutes = Math.max(1, Math.round(elapsedSec / 60))
    setPhase('idle'); setRemaining(preset * 60)
    try {
      const result = await completeFocus({
        minutes, session_id: `web-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        label: label || 'Focus session', category: 'focus',
      })
      setToast(`🧠 فوکوس کامل شد · ${minutes} دقیقه${result.xp_awarded ? ` · ⭐ +${result.session.xp} XP` : ''}`)
      window.setTimeout(() => setToast(''), 4000)
      void loadHistory()
    } catch { setToast('ثبت جلسه ناموفق بود.') }
  }

  function abort() { clearInterval(intervalRef.current!); setPhase('idle'); setRemaining(preset * 60) }

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(remaining % 60).padStart(2, '0')

  return <div className="page-view focus-view">
    <header className="page-header">
      <div><span className="section-label">DEEP WORK</span><h1>Focus <em>Mode</em></h1></div>
      <div className="focus-today">🧠 امروز: <b>{todayMinutes}</b> دقیقه</div>
    </header>

    <section className="focus-card glass">
      <div className="presets">
        {PRESETS.map((m) => (
          <button key={m} className={preset === m && phase === 'idle' ? 'active' : ''}
            disabled={phase !== 'idle'} onClick={() => { setPreset(m); setCustomMinutes(m); setRemaining(m * 60) }}>
            {m} دقیقه
          </button>
        ))}
        {phase === 'idle' && <>
          <input type="number" min={1} max={480} value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value === '' ? '' : Number(e.target.value))}
            aria-label="مدت دلخواه (دقیقه)" />
          <span>دقیقه</span>
        </>}
      </div>

      <div className={`timer-display ${phase}`} role="timer" aria-live="off">
        {mm}<span>:</span>{ss}
        <small>{phase === 'running' ? 'در حال اجرا' : phase === 'paused' ? 'متوقف' : 'آماده'}</small>
      </div>

      <input className="focus-label" value={label} onChange={(e) => setLabel(e.target.value)}
        maxLength={120} placeholder="روی چی تمرکز داری؟ (اختیاری)" disabled={phase !== 'idle'} />

      <div className="focus-controls">
        {phase === 'idle' && <button className="primary" onClick={() => start()}><Play size={16} /> شروع</button>}
        {phase === 'running' && <button onClick={pause}><Pause size={16} /> توقف</button>}
        {phase === 'paused' && <button className="primary" onClick={resume}><Play size={16} /> ادامه</button>}
        {phase !== 'idle' && <button onClick={() => void finish()}><Square size={15} /> پایان و ثبت</button>}
        {phase !== 'idle' && <button className="ghost-button" onClick={abort}>لغو</button>}
      </div>
      <p className="focus-note"><TimerIcon size={12} /> پایان جلسه به‌صورت خودکار ثبت و XP می‌گیرد. رفرش صفحه جلسه را می‌بَرَد.</p>
    </section>

    {toast && <div className="xp-toast">{toast}</div>}

    <div className="section-head"><div><span className="section-label">SESSION HISTORY</span><h2>تاریخچه فوکوس</h2></div></div>
    <div className="focus-history">
      {history.length === 0 && <div className="empty-state illustrated calm">
        <Illustration kind="focus" />
        <p>هنوز جلسه‌ای ثبت نشده. اولین Deep Work را شروع کن 🧠</p>
      </div>}
      {history.map((s) => (
        <div key={s.id} className="focus-row">
          <b>{s.minutes} دقیقه</b>
          <span>{s.label || 'Focus session'}</span>
          <time>{new Date(s.at).toLocaleDateString('fa-IR')}</time>
          <i>+{s.xp} XP</i>
        </div>
      ))}
    </div>
  </div>
}
