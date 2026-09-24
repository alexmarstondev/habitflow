import { useCallback, useEffect, useRef, useState } from 'react'
import { BellRing, CheckCircle2, CloudRain, Coffee, Keyboard, Pause, Play, Square, Trees, Volume2, VolumeX, Waves, type LucideIcon } from 'lucide-react'
import { completeFocus, getFocusHistory, getGoals, saveReview, type FocusSession, type Goal } from '../api'
import Illustration from '../components/Illustration'
import './FocusPage.css'

type Phase = 'idle' | 'running' | 'paused'
type SoundKey = 'rain' | 'cafe' | 'forest' | 'ocean' | 'brown' | 'keyboard'

const PRESETS = [25, 50, 90]
const FOCUS_STORAGE_KEY = 'habitflow-focus-session-v1'
const FOCUS_CATEGORIES = [
  { value: 'focus', label: 'تمرکز عمیق' },
  { value: 'study', label: 'مطالعه / یادگیری' },
  { value: 'creative', label: 'خلاقیت' },
  { value: 'planning', label: 'برنامه‌ریزی' },
  { value: 'admin', label: 'کارهای اجرایی' },
  { value: 'personal', label: 'شخصی' },
]

function toDateKey(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

type PersistedFocusState = {
  status: Phase
  preset: number
  label: string
  activeMinutes: number
  deadlineMs: number | null
  remainingSec: number
}

const SOUNDS: { key: SoundKey; label: string; icon: LucideIcon }[] = [
  { key: 'rain', label: 'باران', icon: CloudRain },
  { key: 'cafe', label: 'کافه', icon: Coffee },
  { key: 'forest', label: 'جنگل', icon: Trees },
  { key: 'ocean', label: 'اقیانوس', icon: Waves },
  { key: 'brown', label: 'نویز قهوه‌ای', icon: Volume2 },
  { key: 'keyboard', label: 'کیبورد', icon: Keyboard },
]

/* ---- Web Audio soundscape (generated, no asset files) ---- */
function makeNoiseBuffer(ctx: AudioContext, kind: 'white' | 'brown') {
  const len = ctx.sampleRate * 2
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  if (kind === 'white') {
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  } else {
    let last = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.02 * white) / 1.02
      data[i] = last * 3.2
    }
  }
  return buffer
}

function makeClickBuffer(ctx: AudioContext) {
  const len = Math.floor(ctx.sampleRate * 0.06)
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < len; i++) {
    const env = Math.pow(1 - i / len, 3.2)
    data[i] = (Math.random() * 2 - 1) * env
  }
  return buffer
}

function buildGraph(ctx: AudioContext, key: SoundKey, dest: AudioNode) {
  const src = ctx.createBufferSource()
  const brown = key === 'brown' || key === 'cafe' || key === 'ocean'
  src.buffer = makeNoiseBuffer(ctx, brown ? 'brown' : 'white')
  src.loop = true

  const out = ctx.createGain()
  out.gain.value = 1
  let node: AudioNode = src

  const connect = (n: AudioNode) => { node.connect(n); node = n }

  if (key === 'rain') {
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 8200
    connect(hp); connect(lp)
  } else if (key === 'cafe') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 760; lp.Q.value = 0.6
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180
    connect(hp); connect(lp)
  } else if (key === 'forest') {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.7
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200
    connect(bp); connect(lp)
  } else if (key === 'ocean') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480; lp.Q.value = 0.8
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 260
    lfo.connect(lfoGain); lfoGain.connect(lp.frequency); lfo.start()
    connect(lp)
    ;(src as unknown as { _lfo?: OscillatorNode })._lfo = lfo
  } else if (key === 'keyboard') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400
    connect(lp)
    const click = makeClickBuffer(ctx)
    const playClick = (at?: number) => {
      const c = ctx.createBufferSource(); c.buffer = click
      const g = ctx.createGain(); g.gain.value = 0.55
      c.connect(g); g.connect(dest)
      c.start(at)
    }
    const ticker = window.setInterval(() => {
      playClick()
      if (Math.random() < 0.45) window.setTimeout(playClick, 120)
    }, 260)
    ;(src as unknown as { _ticker?: number })._ticker = ticker as unknown as number
  } else {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 460
    connect(lp)
  }

  node.connect(out); out.connect(dest)
  src.start()
  return src
}

export default function FocusPage() {
  const [preset, setPreset] = useState(25)
  const [customMinutes, setCustomMinutes] = useState<number | ''>(25)
  const [phase, setPhase] = useState<Phase>('idle')
  const [remaining, setRemaining] = useState(25 * 60)
  const [label, setLabel] = useState('')
  const [history, setHistory] = useState<FocusSession[]>([])
  const [todayMinutes, setTodayMinutes] = useState(0)
  const [toast, setToast] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [sessionMeta, setSessionMeta] = useState({
    category: 'focus',
    goalId: '',
    objective: '',
    blockers: '',
    wins: '',
    nextAction: '',
    review: '',
  })
  const [goals, setGoals] = useState<Goal[]>([])
  const [reportSaved, setReportSaved] = useState(false)
  const [readyToReport, setReadyToReport] = useState(false)
  const [partComplete, setPartComplete] = useState(false)
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null)
  const [sessionEndedAt, setSessionEndedAt] = useState<string | null>(null)
  const [testMeta, setTestMeta] = useState({ hasTests: false, plannedTests: 0, attempted: 0, correct: 0, wrong: 0, quality: 0, notes: '' })

  const [sound, setSound] = useState<SoundKey | null>(null)
  const [volume, setVolume] = useState(0.5)
  const [muted, setMuted] = useState(false)

  const intervalRef = useRef<number | null>(null)
  // Timestamp-based timer state: the remaining time is ALWAYS derived from
  // deadlineRef instead of being decremented once per tick. Browser/JS timers
  // are throttled or suspended when the phone screen locks or the tab is
  // backgrounded, so per-tick decrementing freezes the timer (user report).
  // With a deadline, any recompute — next tick, tab refocus, visibility
  // change — yields the correct remaining time regardless of how long the
  // process was suspended.
  const deadlineRef = useRef<number>(0)
  const pausedRemainingRef = useRef<number>(0)
  const activeMinutesRef = useRef<number>(0)
  const phaseRef = useRef<Phase>('idle')
  const tickRef = useRef<() => void>(() => undefined)
  const audioRef = useRef<{ ctx: AudioContext; src: AudioBufferSourceNode; master: GainNode } | null>(null)

  const persistFocusState = useCallback(() => {
    const snapshot: PersistedFocusState | null = (() => {
      if (phaseRef.current === 'running') {
        const active = activeMinutesRef.current || preset
        return {
          status: 'running',
          preset,
          label,
          activeMinutes: active,
          deadlineMs: deadlineRef.current || null,
          remainingSec: Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000)),
        }
      }
      if (phaseRef.current === 'paused') {
        const remainingAtPause = Math.max(0, Math.round(pausedRemainingRef.current || remaining))
        return {
          status: 'paused',
          preset,
          label,
          activeMinutes: activeMinutesRef.current || preset,
          deadlineMs: null,
          remainingSec: remainingAtPause,
        }
      }
      if (phaseRef.current === 'idle') {
        return null
      }
      return null
    })()

    if (!snapshot) {
      window.localStorage.removeItem(FOCUS_STORAGE_KEY)
      return
    }
    window.localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(snapshot))
  }, [label, preset, remaining])

  useEffect(() => {
    let cancelled = false
    const restore = window.setTimeout(() => {
      if (cancelled) return
    try {
      const raw = window.localStorage.getItem(FOCUS_STORAGE_KEY)
      if (!raw) return
      const state = JSON.parse(raw) as Partial<PersistedFocusState>
      if (!state || typeof state !== 'object') return
      const restoredPreset = Number(state.preset) || 25
      const restoredMinutes = Number(state.activeMinutes) || restoredPreset
      setPreset(restoredPreset)
      setCustomMinutes(restoredPreset)
      setLabel(typeof state.label === 'string' ? state.label : '')
      activeMinutesRef.current = restoredMinutes
      const safeRemaining = Math.max(0, Number(state.remainingSec) || 0)

      if (state.status === 'running' && typeof state.deadlineMs === 'number') {
        deadlineRef.current = state.deadlineMs
        phaseRef.current = 'running'
        setPhase('running')
        setRemaining(Math.max(0, Math.round((state.deadlineMs - Date.now()) / 1000)))
      } else if (state.status === 'paused') {
        pausedRemainingRef.current = safeRemaining
        phaseRef.current = 'paused'
        setPhase('paused')
        setRemaining(safeRemaining)
      } else {
        phaseRef.current = 'idle'
        setPhase('idle')
        setRemaining(restoredPreset * 60)
      }
    } catch {
      window.localStorage.removeItem(FOCUS_STORAGE_KEY)
    }
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(restore)
    }
  }, [])

  useEffect(() => {
    if (phaseRef.current !== 'running' && phaseRef.current !== 'paused') {
      window.localStorage.removeItem(FOCUS_STORAGE_KEY)
      return
    }
    persistFocusState()
  }, [phase, persistFocusState])

  useEffect(() => { void loadHistory(); void loadGoals(); return () => { clearInterval(intervalRef.current!); stopAudio() } }, [])

  async function loadHistory() {
    try {
      const data = await getFocusHistory(20)
      setHistory(data.sessions); setTodayMinutes(data.summary.today_minutes)
    } catch { /* silent */ }
  }

  async function loadGoals() {
    try {
      const data = await getGoals()
      setGoals(data.goals)
    } catch { /* silent */ }
  }

  function stopAudio() {
    const a = audioRef.current
    if (a) {
    try { a.src.stop() } catch { /* */ }
    const lfo = (a.src as unknown as { _lfo?: OscillatorNode })._lfo
    try { lfo?.stop() } catch { /* */ }
    const ticker = (a.src as unknown as { _ticker?: number })._ticker
    if (ticker) window.clearInterval(ticker)
    a.ctx.close()
      audioRef.current = null
    }
  }

  async function toggleSound(key: SoundKey) {
    if (sound === key && audioRef.current) { stopAudio(); setSound(null); return }
    stopAudio()
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new Ctx()
      await ctx.resume()
      const master = ctx.createGain()
      master.gain.value = muted ? 0 : volume
      master.connect(ctx.destination)
      const src = buildGraph(ctx, key, master)
      audioRef.current = { ctx, src, master }
      setSound(key)
    } catch { /* audio unavailable */ }
  }

  useEffect(() => {
    const a = audioRef.current
    if (a) a.master.gain.value = muted ? 0 : volume
  }, [volume, muted])

  function applyVolume(v: number) {
    setVolume(v)
    setMuted(false)
    const a = audioRef.current
    if (a) a.master.gain.value = v
  }

  function applyMute(m: boolean) {
    setMuted(m)
    const a = audioRef.current
    if (a) a.master.gain.value = m ? 0 : volume
  }

  function start(minutes?: number) {
    const mins = minutes ?? (typeof customMinutes === 'number' ? customMinutes : preset)
    if (mins < 1) return
    setPreset(mins); setRemaining(mins * 60); setSessionStartedAt(new Date().toISOString()); setPartComplete(false)
    activeMinutesRef.current = mins
    deadlineRef.current = Date.now() + mins * 60_000
    phaseRef.current = 'running'
    setPhase('running')
    clearInterval(intervalRef.current!)
    intervalRef.current = window.setInterval(tick, 1000)
  }

  function tick() {
    if (phaseRef.current !== 'running') return
    const remainingSec = Math.round((deadlineRef.current - Date.now()) / 1000)
    if (remainingSec <= 0) {
      setRemaining(0)
      void finish()
      return
    }
    setRemaining(remainingSec)
  }

  tickRef.current = tick

  function pause() {
    if (phase !== 'running') return
    clearInterval(intervalRef.current!)
    // Snapshot the remaining time at pause; resume re-derives a new deadline.
    pausedRemainingRef.current = Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000))
    phaseRef.current = 'paused'
    setPhase('paused')
  }

  function resume() {
    if (phase !== 'paused') return
    const remainingSec = pausedRemainingRef.current
    if (remainingSec <= 0) { void finish(); return }
    deadlineRef.current = Date.now() + remainingSec * 1000
    phaseRef.current = 'running'
    setPhase('running')
    clearInterval(intervalRef.current!)
    intervalRef.current = window.setInterval(tick, 1000)
    // Recompute immediately so the display is correct without waiting 1s.
    tick()
  }

  // When the phone screen locks or the tab is backgrounded, setInterval is
  // throttled/suspended, but wall-clock keeps running. On return to the app,
  // recompute the remaining time from the deadline so the timer "catches up"
  // instead of appearing frozen (user report #2).
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible' && phaseRef.current === 'running') tickRef.current()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [])

  async function finish() {
    const wasRunning = phaseRef.current === 'running'
    const notElapsedSec = wasRunning
      ? Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000))
      : pausedRemainingRef.current
    clearInterval(intervalRef.current!)
    stopAudio()
    phaseRef.current = 'idle'
    const elapsedSec = Math.max(60, (activeMinutesRef.current || preset) * 60 - notElapsedSec)
    const minutes = Math.max(1, Math.round(elapsedSec / 60))
    const endedAt = new Date().toISOString()
    const sessionId = `web-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
    setSessionEndedAt(endedAt)
    setPartComplete(true)
    setPhase('idle'); setRemaining(preset * 60)
    if (testMeta.hasTests && testMeta.correct + testMeta.wrong > testMeta.attempted) {
      setToast('تعداد پاسخ‌های صحیح و غلط نمی‌تواند از تلاش‌شده بیشتر باشد.')
      return
    }
    try {
      const result = await completeFocus({
        minutes,
        planned_minutes: preset,
        session_id: sessionId,
        label: label || sessionMeta.objective || 'Focus session',
        category: sessionMeta.category || 'focus',
        goal_id: sessionMeta.goalId || undefined,
        started_at: sessionStartedAt,
        ended_at: endedAt,
        has_tests: testMeta.hasTests,
        planned_tests: testMeta.plannedTests,
        attempted: testMeta.attempted,
        correct: testMeta.correct,
        wrong: testMeta.wrong,
        quality: testMeta.quality,
        notes: testMeta.notes,
      })
      setToast(`جلسه تمرکز کامل شد · ${minutes} دقیقه${result.xp_awarded ? ` · +${result.session.xp} امتیاز رشد` : ''}`)
      setReadyToReport(true)
      window.setTimeout(() => setToast(''), 4000)
      void loadHistory()
    } catch { setToast('ثبت جلسه ناموفق بود.') }
  }

  function abort() {
    clearInterval(intervalRef.current!)
    stopAudio()
    phaseRef.current = 'idle'
    deadlineRef.current = 0
    setPhase('idle'); setRemaining(preset * 60); setPartComplete(false); setSessionStartedAt(null); setSessionEndedAt(null)
  }

  async function saveDailyReport() {
    const reviewText = [
      sessionMeta.objective && `هدف: ${sessionMeta.objective}`,
      sessionMeta.blockers && `مسدودکننده‌ها: ${sessionMeta.blockers}`,
      sessionMeta.wins && `پیروزی‌ها: ${sessionMeta.wins}`,
      sessionMeta.nextAction && `کار بعدی: ${sessionMeta.nextAction}`,
      sessionMeta.review && `بازبینی: ${sessionMeta.review}`,
    ].filter(Boolean).join('\n')

    if (!reviewText.trim()) return
    const dayKey = toDateKey(new Date())
    try {
      await saveReview(dayKey, sessionMeta.wins || '', sessionMeta.review || sessionMeta.blockers || '')
      setReportSaved(true)
      setReadyToReport(false)
      window.setTimeout(() => setReportSaved(false), 2500)
    } catch { setToast('ذخیره گزارش روزانه ناموفق بود.') }
  }

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(remaining % 60).padStart(2, '0')
  const total = preset * 60
  const progress = phase === 'idle' ? 0 : 1 - remaining / total
  const testAccuracy = testMeta.attempted > 0 ? Math.round(testMeta.correct / testMeta.attempted * 100) : 0
  const setField = <K extends keyof typeof sessionMeta>(key: K, value: string) => {
    setSessionMeta((prev) => ({ ...prev, [key]: value }))
  }

  const buildSummary = () => {
    const lines = [
      `تاریخ: ${new Date().toLocaleDateString('fa-IR')}`,
      `نوع: ${FOCUS_CATEGORIES.find((c) => c.value === sessionMeta.category)?.label ?? sessionMeta.category}`,
      `هدف: ${sessionMeta.objective || '—'}`,
      `مسدودکننده‌ها: ${sessionMeta.blockers || '—'}`,
      `پیروزی‌ها: ${sessionMeta.wins || '—'}`,
      `کار بعدی: ${sessionMeta.nextAction || '—'}`,
      `بازبینی: ${sessionMeta.review || '—'}`,
    ]
    return lines.join('\n')
  }

  const copySummary = async () => {
    const text = buildSummary()
    try {
      await navigator.clipboard.writeText(text)
      setToast('خلاصه جلسه کپی شد.')
      window.setTimeout(() => setToast(''), 2200)
    } catch {
      setToast('کپی متن در این مرورگر ممکن نیست.')
      window.setTimeout(() => setToast(''), 2200)
    }
  }

  const exportSummary = () => {
    const text = buildSummary()
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `focus-session-${toDateKey(new Date())}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return <div className="page-view focus-view">
    <header className="page-header focus-head">
      <div><span className="section-label">DEEP WORK</span><h1>تمرکز <em>عمیق</em></h1></div>
      <div className="focus-today">امروز: <b>{todayMinutes}</b> دقیقه</div>
    </header>

    <div className="focus-advanced-toggle">
      <button className={advanced ? 'active' : ''} onClick={() => setAdvanced((v) => !v)}>
        {advanced ? 'بستن حالت پیشرفته' : 'حالت پیشرفته'}
      </button>
    </div>

    <div className="focus-stage">
      <section className={`focus-timer-card glass is-${phase}`}>
        <div className="focus-ring-wrap">
          <svg className="focus-ring" viewBox="0 0 240 240" aria-hidden="true">
            <circle className="focus-ring-bg" cx="120" cy="120" r="110" />
            <circle className="focus-ring-fg" cx="120" cy="120" r="110"
              style={{ strokeDashoffset: 691.15 * (1 - progress) }} />
          </svg>
          <div className="timer-display" role="timer" aria-live="off">
            <span key={mm} className="tick num">{mm}</span>
            <span className="tick-colon">:</span>
            <span key={ss} className="tick num">{ss}</span>
            <small>{phase === 'running' ? 'در حال اجرا' : phase === 'paused' ? 'متوقف' : 'آماده'}</small>
          </div>
        </div>

        <div className="presets">
          {PRESETS.map((m) => (
            <button key={m} className={`preset-tab ${preset === m && phase === 'idle' ? 'active' : ''}`}
              disabled={phase !== 'idle'} onClick={() => { setPreset(m); setCustomMinutes(m); setRemaining(m * 60) }}>
              {m}
            </button>
          ))}
          {phase === 'idle' && <>
            <input type="text" inputMode="numeric" value={customMinutes}
              onChange={(e) => { const value = e.target.value.replace(/[^0-9]/g, ''); setCustomMinutes(value === '' ? '' : Math.min(480, Math.max(1, Number(value)))) }}
              aria-label="مدت دلخواه (دقیقه)" />
          </>}
        </div>

        <input className="focus-label" value={label} onChange={(e) => setLabel(e.target.value)}
          maxLength={120} placeholder="روی چی تمرکز داری؟ (اختیاری)" disabled={phase !== 'idle'} />

        <div className="focus-controls">
          {phase === 'idle' && <button className="btn primary" onClick={() => start()}><Play size={16} /> شروع</button>}
          {phase === 'running' && <button className="btn" onClick={pause}><Pause size={16} /> توقف</button>}
          {phase === 'paused' && <button className="btn primary" onClick={resume}><Play size={16} /> ادامه</button>}
          {phase !== 'idle' && <button className="btn" onClick={() => void finish()}><Square size={15} /> پایان و ثبت</button>}
          {phase !== 'idle' && <button className="btn ghost" onClick={abort}>لغو</button>}
        </div>
        <p className="focus-note">پایان جلسه خودکار ثبت و امتیاز رشد می‌گیرد. رفرش صفحه جلسه را می‌بَرَد.</p>
      </section>

      <aside className="focus-soundscape glass">
        <div className="fs-head"><Waves size={16} /> <b>محیط صوتی</b></div>
        <p className="fs-sub">با نویز سفیدِ تولید‌شده تمرکز کن — بدون فایل صوتی.</p>
        <div className="fs-grid">
          {SOUNDS.map((s) => (
            <button key={s.key} className={`fs-tile ${sound === s.key ? 'active' : ''}`} onClick={() => void toggleSound(s.key)}>
              <s.icon size={18} />
              <span>{s.label}</span>
              {sound === s.key && <span className="fs-eq"><i /><i /><i /></span>}
            </button>
          ))}
        </div>
        <div className="fs-volume">
          <button className="fs-mute" onClick={() => applyMute(!muted)} aria-label="بی‌صدا">
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <input type="range" min={0} max={1} step={0.01} value={muted ? 0 : volume}
            onChange={(e) => applyVolume(Number(e.target.value))} aria-label="میزان صدا" />
        </div>
      </aside>
    </div>

    {partComplete && !readyToReport && <section className="focus-complete-card" role="status">
      <div className="focus-complete-icon"><CheckCircle2 size={22} /></div>
      <div><span className="section-label">PART COMPLETE</span><h2>بخش تمام شد.</h2><p>ثبت جلسه در حال انجام است؛ لازم نیست برای خاموش‌کردن هشدار منتظر گزارش بمانی.</p></div>
      <button className="btn primary" onClick={() => { setPartComplete(false); setReadyToReport(true) }}><BellRing size={15} /> خاموش‌کردن هشدار و بازبینی</button>
    </section>}

    {advanced && (
      <section className="focus-advanced-panel glass">
        <div className="focus-advanced-head">
          <strong>پیش‌جلسه و گزارش نهایی</strong>
          <small>{readyToReport ? 'جلسه تمام شد — گزارش آماده است' : 'قبل از شروع، هدف و زمینه جلسه را ثبت کن'}</small>
        </div>
        <div className="focus-advanced-form">
          <label>
            دسته‌بندی
            <select value={sessionMeta.category} onChange={(e) => setField('category', e.target.value)}>
              {FOCUS_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label>
            هدف مرتبط
            <select value={sessionMeta.goalId} onChange={(e) => setField('goalId', e.target.value)}>
              <option value="">بدون هدف خاص</option>
              {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
            </select>
          </label>
          <label className="full">
            هدف جلسه
            <input value={sessionMeta.objective} onChange={(e) => setField('objective', e.target.value)} placeholder="می‌خواهم در این جلسه ..." />
          </label>
          <label className="full">
            مانع‌ها / حواس‌پرتی‌ها
            <textarea value={sessionMeta.blockers} onChange={(e) => setField('blockers', e.target.value)} placeholder="چه چیزهایی تمرکز را خراب کرد؟" />
          </label>
          <label className="full">
            دستاوردها / پیروزی‌ها
            <textarea value={sessionMeta.wins} onChange={(e) => setField('wins', e.target.value)} placeholder="چه چیزی خوب پیش رفت؟" />
          </label>
          <label className="full">
            کار بعدی
            <textarea value={sessionMeta.nextAction} onChange={(e) => setField('nextAction', e.target.value)} placeholder="بعد از این جلسه چه کاری انجام می‌شود؟" />
          </label>
          <label className="full">
            بازبینی نهایی
            <textarea value={sessionMeta.review} onChange={(e) => setField('review', e.target.value)} placeholder="در یک جمله، نتیجه جلسه چه بود؟" />
          </label>
          <label className="test-toggle full"><input type="checkbox" checked={testMeta.hasTests} onChange={(event) => setTestMeta({ ...testMeta, hasTests: event.target.checked })} /><span>این بخش تست دارد</span></label>
        </div>
        {testMeta.hasTests && <div className="focus-test-panel">
          <div className="focus-test-head"><div><span className="section-label">TEST REVIEW</span><b>آمار تست</b></div><strong>{testAccuracy}٪ دقت</strong></div>
          <div className="focus-test-grid">
            <label>تست‌های برنامه‌ریزی‌شده<input inputMode="numeric" value={testMeta.plannedTests} onChange={(event) => setTestMeta({ ...testMeta, plannedTests: Math.max(0, Number(event.target.value) || 0) })} /></label>
            <label>تلاش‌شده<input inputMode="numeric" value={testMeta.attempted} onChange={(event) => setTestMeta({ ...testMeta, attempted: Math.max(0, Number(event.target.value) || 0) })} /></label>
            <label>صحیح<input inputMode="numeric" value={testMeta.correct} onChange={(event) => setTestMeta({ ...testMeta, correct: Math.max(0, Number(event.target.value) || 0) })} /></label>
            <label>غلط<input inputMode="numeric" value={testMeta.wrong} onChange={(event) => setTestMeta({ ...testMeta, wrong: Math.max(0, Number(event.target.value) || 0) })} /></label>
            <label>بی‌پاسخ<input value={Math.max(0, testMeta.plannedTests - testMeta.attempted)} readOnly /></label>
            <label>کیفیت جلسه<select value={testMeta.quality} onChange={(event) => setTestMeta({ ...testMeta, quality: Number(event.target.value) })}><option value={0}>ثبت نشده</option><option value={1}>خیلی ضعیف</option><option value={2}>ضعیف</option><option value={3}>قابل قبول</option><option value={4}>خوب</option><option value={5}>عالی</option></select></label>
          </div>
          {testMeta.correct + testMeta.wrong > testMeta.attempted && <p className="focus-test-error">صحیح + غلط نمی‌تواند از تلاش‌شده بیشتر باشد.</p>}
          <label className="full">یادداشت تست<textarea value={testMeta.notes} onChange={(event) => setTestMeta({ ...testMeta, notes: event.target.value })} placeholder="خطاهای پرتکرار یا نکته‌ی مهم این تست" /></label>
        </div>}
      </section>
    )}

    {readyToReport && (
      <section className="focus-report-card">
        <div className="focus-advanced-head">
          <strong>گزارش جلسه</strong>
          <small>{sessionStartedAt && sessionEndedAt ? `${new Date(sessionStartedAt).toLocaleTimeString('fa-IR')} تا ${new Date(sessionEndedAt).toLocaleTimeString('fa-IR')}` : reportSaved ? 'گزارش ذخیره شد' : 'خلاصه را کپی یا ذخیره کن'}</small>
        </div>
        <div className="focus-report-actions">
          <button className="primary" onClick={() => void saveDailyReport()}>ذخیره گزارش روزانه</button>
          <button onClick={() => void copySummary()}>کپی خلاصه</button>
          <button onClick={exportSummary}>خروجی .txt</button>
        </div>
      </section>
    )}

    {toast && <div className="xp-toast">{toast}</div>}

    <div className="section-head"><div><span className="section-label">SESSION HISTORY</span><h2>تاریخچه جلسات</h2></div></div>
    <div className="focus-history">
      {history.length === 0 && <div className="empty-state illustrated calm">
        <Illustration kind="focus" />
        <p>هنوز جلسه‌ای ثبت نشده. اولین جلسه تمرکز عمیق را شروع کن.</p>
      </div>}
      {history.map((s) => (
        <div key={s.id} className="focus-row">
          <b>{s.minutes} دقیقه</b>
          <span>{s.label || 'Focus session'}</span>
          <time>{new Date(s.at).toLocaleDateString('fa-IR')}</time>
          <i>+{s.xp} امتیاز</i>
        </div>
      ))}
    </div>
  </div>
}
