import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, CloudRain, Coffee, Flame, Keyboard, Minus, Pause, Play, Repeat, Square, Star, Trees, Volume2, VolumeX, Waves, Wind, Target, Check, X, type LucideIcon } from 'lucide-react'
import {
  abandonFocusSession, completeActiveFocusSession, completeFocus, createFocusSession, getActiveFocusSession,
  getDailyReport, getFocusDayHistory, getFocusHistory, getFocusSession, pauseFocusSession, resumeFocusSession,
  updateFocusSession, type DailyReportResponse, type FocusSession,
} from '../api'

import {
  useFocusTimer, startFocusTimer, pauseFocusTimer, resumeFocusTimer,
  cancelFocusTimer, stopFocusTimer, getFocusAlarmSettings, setFocusAlarmSettings,
  previewFocusAlarm, acknowledgeFocusAlarm, startFocusAlarm, COMPLETED_SESSION_KEY,
  getAlarmPlayback, pauseFocusAlarm, resumeFocusAlarm, stopFocusAlarm,
  subscribeFocusCompletion, type AlarmPlayback, type FocusAlarmKey, type FinishedFocusSession,
  getPartReminders, togglePartReminder, setAllPartReminders, dueReminders,
} from '../lib/focusTimer'
import { FOCUS_TOGGLE_EVENT } from '../lib/mediaKeys'
import {
  PENDING_FOCUS_REPORT_KEY, PENDING_FOCUS_SAVE_KEY,
  hasUnsavedFocusDraft, stableSessionId,
} from '../lib/focusRecovery'
import {
  clampCounts, normalizeQuality, testReview, timingSentence,
  type TestCounts,
} from '../lib/focusReview'
import { PERSIAN_LATN, formatNumber, toFaDigits } from '../lib/format'
import { buildGraph, type SoundKey } from '../lib/focusSoundGraph'
import {
  DEFAULT_TRACK_VOLUME, loadFavorites, loadLoops, loadTrackVolumes,
  saveFavorites, saveLoops, saveTrackVolumes, type AlarmSettings, type SoundTrack,
} from '../lib/soundscape'
import Illustration from '../components/Illustration'
import { FocusSceneLayer, ScenePicker } from './focus/FocusScene'
import { readStoredScene, storeScene, type SceneId } from './focus/sceneRegistry'
import { animatePageEnter, useCountThrough } from '../lib/motion/anime'
import { NumberStepper } from '../components/ui/NumberStepper'
import { QualityBadge, QualityScale } from '../components/ui/QualityScale'
import { EmptyState } from '../components/ui/EmptyState'
import { Toast } from '../components/ui/Toast'
import { useToast } from '../components/ui/useToast'
import { useConfirm } from '../components/ui/ConfirmDialog'
import { Modal } from '../components/ui/Modal'
import { DailyReportDialog } from '../components/DailyReportDialog'
import { RadioSection } from '../components/radio/RadioSection'
import { StudyDistribution } from './focus/StudyDistribution'
import './FocusPage.css'
import { Slider } from '../components/ui/Slider'

type Phase = 'idle' | 'running' | 'paused'
type PartType = 'study' | 'test' | 'review' | 'study_test'

const PRESETS = [25, 50, 90]
const FOCUS_STORAGE_KEY = 'habitflow-focus-session-v1'

/** A part carries test questions when it was set up to. */
function partTypeHasTests(partType: PartType): boolean {
  return partType === 'test' || partType === 'study_test'
}

type PersistedFocusState = {
  status: Phase
  preset: number
  label: string
  activeMinutes: number
  deadlineMs: number | null
  remainingSec: number
  startedAtMs?: number | null
  pausedSeconds?: number
  focusSeconds?: number
  sessionId?: string | null
  partType?: PartType
  plannedTests?: number | null
}

/** Spec 9.6 library: one entry per SoundCategory. `white` is generated in the browser (no file). */
const SOUNDS: (Omit<SoundTrack, 'isFavorite'> & { id: SoundKey; icon: LucideIcon })[] = [
  { id: 'rain', name: 'باران', category: 'rain', url: '/audio/rain.mp3', icon: CloudRain },
  { id: 'cafe', name: 'کافه', category: 'cafe', url: '/audio/cafe.mp3', icon: Coffee },
  { id: 'forest', name: 'جنگل', category: 'forest', url: '/audio/forest.mp3', icon: Trees },
  { id: 'ocean', name: 'اقیانوس', category: 'deep_ambient', url: '/audio/ocean.mp3', icon: Waves },
  { id: 'brown', name: 'نویز قهوه‌ای', category: 'brown_noise', url: '/audio/brown.mp3', icon: Volume2 },
  { id: 'white', name: 'نویز سفید', category: 'white_noise', url: '', icon: Wind },
  { id: 'keyboard', name: 'اتاق مطالعه', category: 'study_room', url: '/audio/keyboard.mp3', icon: Keyboard },
  { id: 'library', name: 'کتابخانه', category: 'library', url: '/audio/library.mp3', icon: BookOpen },
  { id: 'fire', name: 'آتش', category: 'fireplace', url: '/audio/fire.mp3', icon: Flame },
]

/** The ambience library, grouped by where a sound comes from — the three
 *  choices a listener actually makes between. Groups are shown together as
 *  labelled racks so nothing hides behind a filter tab. */
type AmbienceGroup = { id: 'nature' | 'indoor' | 'noise'; title: string; hint: string; keys: SoundKey[] }
const AMBIENCE_GROUPS: AmbienceGroup[] = [
  { id: 'nature', title: 'طبیعت', hint: 'باران، جنگل و اقیانوس', keys: ['rain', 'forest', 'ocean'] },
  { id: 'indoor', title: 'فضای داخلی', hint: 'کافه، کتابخانه، اتاق مطالعه و آتش', keys: ['cafe', 'library', 'keyboard', 'fire'] },
  { id: 'noise', title: 'نویز', hint: 'نویز قهوه‌ای و نویز سفید', keys: ['brown', 'white'] },
]

type StudyDraft = {
  sessionName?: string
  subject?: string
  objective?: string
  difficulty?: 'easy' | 'medium' | 'hard'
}

function readStudyDraft(): StudyDraft | null {
  try {
    const raw = window.localStorage.getItem('zentra-study-draft-v1')
    return raw ? (JSON.parse(raw) as StudyDraft) : null
  } catch {
    return null
  }
}

export default function FocusPage() {
  const shared = useFocusTimer()
  const [preset, setPreset] = useState(shared.status === 'idle' ? 25 : shared.preset)
  const [customMinutes, setCustomMinutes] = useState<number | ''>(shared.status === 'idle' ? 25 : shared.preset)
  const [phase, setPhase] = useState<Phase>(shared.status)
  const [remaining, setRemaining] = useState(shared.status === 'idle' ? 25 * 60 : shared.remainingSec)
  const [label, setLabel] = useState(shared.label)
  const [history, setHistory] = useState<FocusSession[]>([])
  const [todayMinutes, setTodayMinutes] = useState(0)
  const { message: toast, showToast, dismiss } = useToast()
  const { confirm, dialog } = useConfirm()
  /* Study is no longer a mode picked up front (the switch is gone): a session
     is study when it actually carries study details. `flagStudy` remembers who
     arrived as a study user — their disclosure opens by default — while
     `studyDetails` is that disclosure's live state (purely visual; opening it
     alone never changes what a session is). */
  const [flagStudy] = useState(() => {
    try { return window.localStorage.getItem('zentra-focus-mode-v1') === 'study' } catch { return false }
  })
  const [studyDetails, setStudyDetails] = useState(flagStudy)
  /* The two panels that used to own the page now wait off-stage: the
     soundscape collapses when a part starts (the ring is the scene), and the
     history opens only when someone asks for it. */
  const [soundOpen, setSoundOpen] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(false)
  // The timer's environment (brief section C): one persisted pick, defaulting
  // to the rainy library the design reference shows.
  const [scene, setScene] = useState<SceneId>(readStoredScene)
  const [alarmSettings, setAlarmSettings] = useState<AlarmSettings>(() => getFocusAlarmSettings())
  /* Part reminders (Focus redesign, §8). Derived from the part's own length
     and individually switchable, so a long block can carry a midpoint nudge
     without the whole system becoming noise. */
  const [remindersAllOff, setRemindersAllOff] = useState(false)
  const firedReminders = useRef<Set<number>>(new Set())
  // Mirrors the engine's playback so Play/Pause/Stop enable and disable live.
  const [alarmPlayback, setAlarmPlayback] = useState<AlarmPlayback>(() => getAlarmPlayback())
  const syncAlarm = () => setAlarmPlayback(getAlarmPlayback())
  const [sessionName, setSessionName] = useState(() => readStudyDraft()?.sessionName ?? '')
  const [subject, setSubject] = useState(() => readStudyDraft()?.subject ?? '')
  const [objective, setObjective] = useState(() => readStudyDraft()?.objective ?? '')
  const [partType, setPartType] = useState<PartType>('study')
  const [plannedTests, setPlannedTests] = useState<number | ''>(1)
  // Section 0.7: the TestResult capture is its own step, shown before Review.
  const [testEntryConfirmed, setTestEntryConfirmed] = useState(false)
  /* One yes/no answer, not a four-way enum: "does this part have a test?" is
     the only question the review depends on. `partType` stays as the persisted
     field so existing sessions keep their meaning. */
  const hasTests = partTypeHasTests(partType)
  /* What this session *is*: study when anything was filled in, when it declared
     tests, or when a study user brought their habits with them. The disclosure
     is only a drawer — opening it never changes the session's nature. */
  const studyActive = Boolean(subject.trim() || objective.trim()) || hasTests || flagStudy

  /** Answer the pre-part question. Setting it off clears the review entirely. */
  function setHasTestsChoice(yes: boolean) {
    // The persisted enum keeps its historical meanings: 'test' and
    // 'study_test' both mean "this part carries tests", 'study' and 'review'
    // both mean it does not.
    setPartType(yes ? 'study_test' : 'study')
    if (!yes) {
      setPlannedTests('')
      setTestsTotal(''); setTestsCorrect(''); setTestsWrong('')
      setTestEntryConfirmed(false)
    }
  }
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>(() => readStudyDraft()?.difficulty ?? 'medium')
  const [completedWork, setCompletedWork] = useState('')
  const [exercises, setExercises] = useState<number | ''>('')
  const [pages, setPages] = useState<number | ''>('')
  const [studyProgress, setStudyProgress] = useState<number | ''>('')
  const [focusScore, setFocusScore] = useState<number | ''>('')
  const [testsTotal, setTestsTotal] = useState<number | ''>('')
  const [testsCorrect, setTestsCorrect] = useState<number | ''>('')
  const [testsWrong, setTestsWrong] = useState<number | ''>('')
  const [alarmAcknowledged, setAlarmAcknowledged] = useState(false)
  const [nextStep, setNextStep] = useState('')
  const [reportOpen, setReportOpen] = useState(false)
  /* Where the completion modal stands: 'choice' is the quick-save/full-report
     fork, 'full' is inside the report. A restored draft reopens in 'full' —
     the user was already writing it. */
  const [reportStep, setReportStep] = useState<'choice' | 'full'>('choice')
  const [pendingStudy, setPendingStudy] = useState<{
    minutes: number; label: string; sessionId: string; serverSessionId?: string | null; targetMinutes: number; actualSeconds: number
    focusSeconds: number; pausedSeconds: number; startedAt: string | null; endedAt: string; partType: typeof partType
    testsTotal?: number | ''; testsCorrect?: number | ''; testsWrong?: number | ''
    completedWork?: string; focusScore?: number | ''
  } | null>(null)
  const [selectedSession, setSelectedSession] = useState<FocusSession | null>(null)
  const [editingSession, setEditingSession] = useState(false)
  const [fullHistory, setFullHistory] = useState(false)
  const [dailyReport, setDailyReport] = useState<DailyReportResponse | null>(null)
  const [dailyReportOpen, setDailyReportOpen] = useState(false)

  const [sound, setSound] = useState<SoundKey | null>(null)
  const [trackVolumes, setTrackVolumes] = useState<Record<string, number>>(() => loadTrackVolumes())
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites())
  const [loops, setLoops] = useState<Record<string, boolean>>(() => loadLoops())
  const [muted, setMuted] = useState(false)
  const [audioError, setAudioError] = useState('')
  const activeVolume = sound ? (trackVolumes[sound] ?? DEFAULT_TRACK_VOLUME) : DEFAULT_TRACK_VOLUME

  const intervalRef = useRef<number | null>(null)
  // Timestamp-based timer state: the remaining time is ALWAYS derived from
  // deadlineRef instead of being decremented once per tick. Browser/JS timers
  // are throttled or suspended when the phone screen locks or the tab is
  // backgrounded, so per-tick decrementing freezes the timer (user report).
  // With a deadline, any recompute — next tick, tab refocus, visibility
  // change — yields the correct remaining time regardless of how long the
  // process was suspended.
  const deadlineRef = useRef<number>(0)
  const activeSessionIdRef = useRef<string | null>(null)
const storageRestoreDone = useRef(false)
  const pausedRemainingRef = useRef<number>(0)
  const activeMinutesRef = useRef<number>(0)
  const phaseRef = useRef<Phase>('idle')
  const tickRef = useRef<() => void>(() => undefined)
  const audioRef = useRef<
    | { kind: 'asset'; element: HTMLAudioElement }
    | { kind: 'generated'; ctx: AudioContext; src: AudioBufferSourceNode; master: GainNode }
    | null
  >(null)
  const audioGenerationRef = useRef(0)
  const finishedHandlerRef = useRef<(session: FinishedFocusSession) => void>(() => undefined)
  const saveSessionRef = useRef<(input: FinishedFocusSession & { sessionId: string; serverSessionId?: string | null; sessionLabel: string; quick?: boolean }) => Promise<void>>(async () => undefined)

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
          sessionId: activeSessionIdRef.current,
          partType,
          plannedTests: plannedTests === '' ? null : plannedTests,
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
          sessionId: activeSessionIdRef.current,
          partType,
          plannedTests: plannedTests === '' ? null : plannedTests,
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
  }, [label, preset, remaining, partType, plannedTests])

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
      // Without this the part type reset to 'study' on every reload, so the
      // TestResult step vanished for any session that crossed a refresh.
      if (state.partType) setPartType(state.partType)
      if (typeof state.plannedTests === 'number') setPlannedTests(state.plannedTests)
      activeSessionIdRef.current = typeof state.sessionId === 'string' ? state.sessionId : null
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
    } finally {
      storageRestoreDone.current = true
    }
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(restore)
    }
  }, [])

  useEffect(() => {
    let active = true
    void getActiveFocusSession().then(({ session }) => {
      if (!active) return
      // The server is the source of truth. A session that is not there cannot
      // be finished, paused or reviewed - and a snapshot left behind by a
      // session that ended elsewhere (another tab, a crash, a completed part)
      // would otherwise strand the user on a phantom timer with the presets
      // locked and no way to start anything new.
      if (!session) {
        if (!activeSessionIdRef.current) return
        window.localStorage.removeItem(FOCUS_STORAGE_KEY)
        activeSessionIdRef.current = null
        // Keep whatever length the phantom session had, so returning to idle
        // lands on the same plan the user had picked rather than a default.
        const staleMinutes = activeMinutesRef.current || 25
        activeMinutesRef.current = 0
        phaseRef.current = 'idle'
        setPhase('idle')
        setRemaining(staleMinutes * 60)
        return
      }
      if (activeSessionIdRef.current || shared.status !== 'idle') return
      const minutes = session.target_minutes ?? session.planned_duration ?? session.minutes
      const remaining = Math.max(0, session.remaining_seconds ?? minutes * 60)
      activeSessionIdRef.current = session.id
      activeMinutesRef.current = minutes
      setPreset(minutes)
      setCustomMinutes(minutes)
      setLabel(session.label ?? '')
      // The recovered session carries the setup decisions; without this a
      // resumed session silently dropped its test requirement.
      if (session.part_type) setPartType(session.part_type)
      else if (session.has_tests) setPartType('study_test')
      if (session.has_tests && typeof session.planned_tests === 'number') setPlannedTests(session.planned_tests)
      setRemaining(remaining)
      if (session.status === 'paused') {
        pausedRemainingRef.current = remaining
        phaseRef.current = 'paused'
        setPhase('paused')
      } else {
        deadlineRef.current = Date.now() + remaining * 1000
        phaseRef.current = 'running'
        setPhase('running')
        intervalRef.current = window.setInterval(tickRef.current, 1000)
      }
    }).catch(() => undefined)
    return () => { active = false }
  }, [shared.status])

  // Activity feed deep-link (/focus?session=<id>): open that session's review
  // modal read-only, then drop the query so later visits don't reopen it.
  useEffect(() => {
    const sessionId = new URLSearchParams(window.location.search).get('session')
    if (!sessionId) return
    window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    let active = true
    void getFocusSession(sessionId).then(({ session }) => {
      if (active) setSelectedSession(session)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (phaseRef.current !== 'running' && phaseRef.current !== 'paused') {
      // This runs synchronously on mount, before the restore above has had its
      // tick - wiping the key first made the whole restore block unreachable
      // dead code, so sessionId was always lost and completion fell back to the
      // legacy route while the original server session stayed `active` forever.
      if (!storageRestoreDone.current) return
      // A completion that still owes the server a session needs the id in here.
      if (hasUnsavedFocusDraft()) return
      window.localStorage.removeItem(FOCUS_STORAGE_KEY)
      return
    }
    persistFocusState()
  }, [phase, persistFocusState])

  useEffect(() => {
    const restorePending = window.setTimeout(() => {
      try {
        const pending = window.localStorage.getItem(PENDING_FOCUS_REPORT_KEY)
        if (pending) {
          const session = JSON.parse(pending) as typeof pendingStudy
          if (session?.sessionId && session?.endedAt) {
            setPendingStudy(session)
            if (session.partType) setPartType(session.partType)
            if (typeof session.testsTotal === 'number') setTestsTotal(session.testsTotal)
            if (typeof session.testsCorrect === 'number') setTestsCorrect(session.testsCorrect)
            if (typeof session.testsWrong === 'number') setTestsWrong(session.testsWrong)
            if (typeof session.completedWork === 'string') setCompletedWork(session.completedWork)
            if (typeof session.focusScore === 'number') setFocusScore(session.focusScore)
            setReportOpen(true)
            setReportStep('full')
            setAlarmAcknowledged(true)
          }
        }
        const completed = window.localStorage.getItem(COMPLETED_SESSION_KEY)
        if (completed) {
          // Read only. Deleting here left the session in a JS local across the
          // gap to the scheduled save - a refresh in that window lost it. The
          // draft is cleared once the server confirms instead.
          const session = JSON.parse(completed) as FinishedFocusSession
          window.setTimeout(() => void finishedHandlerRef.current(session), 0)
        }
        // A finished simple-mode session whose submit failed (offline, refresh,
        // closed tab) is retried automatically instead of being lost.
        const pendingSave = window.localStorage.getItem(PENDING_FOCUS_SAVE_KEY)
        if (pendingSave) {
          const input = JSON.parse(pendingSave) as FinishedFocusSession & { sessionId: string; serverSessionId?: string | null; sessionLabel: string }
          if (input?.sessionId) window.setTimeout(() => void saveSessionRef.current(input), 0)
        }
      } catch { /* ignore malformed local state */ }
    }, 0)
    const unsubscribe = subscribeFocusCompletion((session) => void finishedHandlerRef.current(session))
    void getFocusDayHistory(localDateKey(), 100).then((data) => {
      setHistory(data.sessions)
      setTodayMinutes(data.summary.today_minutes)
    }).catch(() => undefined)
    const interval = intervalRef
    return () => { window.clearTimeout(restorePending); unsubscribe(); clearInterval(interval.current!); stopAudio() }
  }, [])

  // Section 0.7: keep the draft in step with what the user has typed. Without
  // this a refresh mid-report reopened the screen with the counts reset to ''.
  useEffect(() => {
    if (!reportOpen || !pendingStudy?.sessionId) return
    try {
      window.localStorage.setItem(PENDING_FOCUS_REPORT_KEY, JSON.stringify({
        ...pendingStudy, partType, testsTotal, testsCorrect, testsWrong, completedWork, focusScore,
      }))
    } catch { /* storage unavailable */ }
  }, [reportOpen, pendingStudy, partType, testsTotal, testsCorrect, testsWrong, completedWork, focusScore])

  // When active, the shared engine is the source of truth for display.
  const active = shared.status !== 'idle'
  const displayPhase: Phase = active ? shared.status : phase
  const displayRemaining = active ? shared.remainingSec : remaining

  // Today's focus minutes count through when a session saves.
  useCountThrough(todayMinutes, '.focus-today b', (v) => toFaDigits(String(Math.round(v))))

  // Timer state transitions: the status label re-enters on start/pause/resume
  // (mount skipped — the first paint is already in place).
  const phaseSeen = useRef(false)
  useEffect(() => {
    if (!phaseSeen.current) { phaseSeen.current = true; return }
    animatePageEnter('.focus-timer-card .timer-display small', { duration: 320 })
  }, [displayPhase])

  // The report flow reveals each step as it activates; the modal shell itself
  // stays CSS-owned (motion.css's modal-pop). A part without tests never
  // renders the entry step, so nothing is targeted there.
  useEffect(() => {
    if (alarmAcknowledged && document.querySelector('.test-result-step')) animatePageEnter('.test-result-step', { duration: 340 })
  }, [alarmAcknowledged])
  useEffect(() => {
    if (testEntryConfirmed && document.querySelector('.test-result-summary')) animatePageEnter('.test-result-summary', { duration: 340 })
  }, [testEntryConfirmed])

  function localDateKey() {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  }

  const todayKey = localDateKey()

  async function loadHistory(all = fullHistory) {
    try {
      const data = all ? await getFocusHistory(100) : await getFocusDayHistory(todayKey, 100)
      setHistory(data.sessions); setTodayMinutes(data.summary.today_minutes)
    } catch { /* silent */ }
  }

  async function openDailyReport() {
    try {
      const report = await getDailyReport(todayKey)
      setDailyReport(report)
      setDailyReportOpen(true)
    } catch {
      showToast('گزارش روز بارگذاری نشد.', 3500)
    }
  }

  function stopAudio() {
    audioGenerationRef.current += 1
    const a = audioRef.current
    if (a) {
      if (a.kind === 'asset') {
        a.element.pause()
        a.element.currentTime = 0
        a.element.removeAttribute('src')
        a.element.load()
        audioRef.current = null
        return
      }
      try { a.src.stop() } catch { /* source may already be stopped */ }
      const sourceMeta = a.src as unknown as {
        _lfo?: OscillatorNode
        _ticker?: number
        _delayedTimers?: number[]
        _extraSources?: AudioScheduledSourceNode[]
        _extraTimers?: number[]
      }
      try { sourceMeta._lfo?.stop() } catch { /* oscillator may already be stopped */ }
      if (sourceMeta._ticker) window.clearInterval(sourceMeta._ticker)
      sourceMeta._delayedTimers?.forEach((timer) => window.clearTimeout(timer))
      sourceMeta._extraTimers?.forEach((timer) => window.clearInterval(timer))
      sourceMeta._extraSources?.forEach((source) => { try { source.stop() } catch { /* already stopped */ } })
      try { a.src.disconnect() } catch { /* graph may already be disconnected */ }
      void a.ctx.close()
      audioRef.current = null
    }
  }

  const volumeFor = (key: SoundKey) => trackVolumes[key] ?? DEFAULT_TRACK_VOLUME

  /** Loop-off for generated graphs: play one short cycle, then stop. */
  function scheduleGeneratedStop(generation: number) {
    window.setTimeout(() => {
      if (audioGenerationRef.current !== generation) return
      if (!audioRef.current || audioRef.current.kind !== 'generated') return
      stopAudio()
      setSound(null)
    }, 2100)
  }

  async function startGenerated(key: SoundKey, generation: number, showNotice: boolean) {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) throw new Error('Web Audio API is unavailable')
    const ctx = new Ctx()
    await ctx.resume()
    const master = ctx.createGain()
    master.gain.value = muted ? 0 : volumeFor(key)
    master.connect(ctx.destination)
    const src = buildGraph(ctx, key, master)
    if (generation !== audioGenerationRef.current) {
      try { src.stop() } catch { /* source was not started */ }
      await ctx.close()
      return
    }
    audioRef.current = { kind: 'generated', ctx, src, master }
    setSound(key)
    if (showNotice) setAudioError('نسخهٔ فایل در دسترس نبود؛ صدای سازگار مرورگر فعال شد.')
    if (loops[key] === false) scheduleGeneratedStop(generation)
  }

  async function toggleSound(key: SoundKey) {
    if (sound === key && audioRef.current) { stopAudio(); setSound(null); return }
    stopAudio()
    setSound(null)
    setAudioError('')
    const generation = audioGenerationRef.current
    const track = SOUNDS.find((entry) => entry.id === key)
    const loopOn = loops[key] !== false
    if (track?.url) {
      try {
        const asset = new Audio(track.url)
        asset.loop = loopOn
        asset.preload = 'auto'
        asset.volume = muted ? 0 : volumeFor(key)
        if (!loopOn) {
          asset.onended = () => {
            const current = audioRef.current
            if (current?.kind === 'asset' && current.element === asset) { stopAudio(); setSound(null) }
          }
        }
        await asset.play()
        if (generation !== audioGenerationRef.current) {
          asset.pause()
          asset.removeAttribute('src')
          asset.load()
          return
        }
        audioRef.current = { kind: 'asset', element: asset }
        setSound(key)
        return
      } catch { /* fall through to the generated graph */ }
    }
    try {
      await startGenerated(key, generation, Boolean(track?.url))
    } catch {
      setAudioError('پخش صدا در این مرورگر در دسترس نیست. یک‌بار دیگر امتحان کن.')
    }
  }

  function toggleFavorite(key: SoundKey) {
    setFavorites((prev) => (prev.includes(key) ? prev.filter((id) => id !== key) : [...prev, key]))
  }

  function toggleLoop(key: SoundKey) {
    const next = loops[key] === false
    setLoops((prev) => ({ ...prev, [key]: next }))
    const a = audioRef.current
    if (sound !== key || !a) return
    if (a.kind === 'asset') a.element.loop = next
    else if (!next) scheduleGeneratedStop(audioGenerationRef.current)
  }

  /**
 * The reminders for the current part length, read from storage during render.
 * A nonce bumps whenever the user toggles one, so a toggle re-reads without an
 * effect that would cause a second render pass.
 */
  const [remindersNonce, setRemindersNonce] = useState(0)
  const partReminders = useMemo(
    () => getPartReminders(preset || 25),
    // remindersNonce is the deliberate re-read trigger for a toggle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [preset, remindersNonce],
  )

  /**
   * Fire any reminder that has just come due, and never the same one twice.
   *
   * The interval ticks about once a second, so a naive "now >= mark" test would
   * re-ring on every tick for a whole minute. Firing on the exact minute and
   * recording it is what keeps this from becoming notification spam.
   */
  useEffect(() => {
    if (phase !== 'running' || alarmSettings.muted) return
    const planned = activeMinutesRef.current || preset || 25
    const elapsed = Math.max(0, Math.floor((planned * 60 - displayRemaining) / 60))
    for (const reminder of dueReminders(partReminders, elapsed)) {
      if (firedReminders.current.has(reminder.atMinute)) continue
      firedReminders.current.add(reminder.atMinute)
      startFocusAlarm(alarmSettings.soundId as FocusAlarmKey)
      syncAlarm()
      showToast(reminder.label, 2500)
    }
  // preset is read for the part's length and must re-evaluate when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, displayRemaining, partReminders, alarmSettings, preset])

  function toggleReminder(index: number) {
    const next = togglePartReminder(preset || 25, index)
    setRemindersAllOff(next.every((reminder) => !reminder.enabled))
    setRemindersNonce((value) => value + 1)
  }

  function toggleAllReminders() {
    setAllPartReminders(preset || 25, remindersAllOff)
    setRemindersAllOff(!remindersAllOff)
    setRemindersNonce((value) => value + 1)
  }

  function updateAlarmSettings(patch: Partial<AlarmSettings>) {
    setAlarmSettings((prev) => {
      const next = { ...prev, ...patch }
      setFocusAlarmSettings(next)
      return next
    })
  }

  useEffect(() => { saveTrackVolumes(trackVolumes) }, [trackVolumes])
  useEffect(() => { saveFavorites(favorites) }, [favorites])
  useEffect(() => { saveLoops(loops) }, [loops])

  useEffect(() => {
    const a = audioRef.current
    if (!a || !sound) return
    const v = trackVolumes[sound] ?? DEFAULT_TRACK_VOLUME
    if (a.kind === 'asset') a.element.volume = muted ? 0 : v
    else a.master.gain.value = muted ? 0 : v
  }, [trackVolumes, muted, sound])

  function applyVolume(v: number) {
    setMuted(false)
    const key = sound ?? 'default'
    setTrackVolumes((prev) => ({ ...prev, [key]: v }))
    const a = audioRef.current
    if (a) {
      if (a.kind === 'asset') a.element.volume = v
      else a.master.gain.value = v
    }
  }

  function applyMute(m: boolean) {
    setMuted(m)
    const a = audioRef.current
    if (!a || !sound) return
    const v = trackVolumes[sound] ?? DEFAULT_TRACK_VOLUME
    if (a.kind === 'asset') a.element.volume = m ? 0 : v
    else a.master.gain.value = m ? 0 : v
  }

  async function start(minutes?: number) {
    const mins = Math.min(480, Math.max(1, Math.round(minutes ?? (typeof customMinutes === 'number' ? customMinutes : preset))))
    if (mins < 1) return
    let serverSessionId: string | null = null
    try {
      const response = await createFocusSession({
        planned_duration: mins,
        label: label || sessionName || subject || 'Focus session',
        subject,
        topic: objective,
        goal: nextStep,
        difficulty,
        mode: studyActive ? 'study' : 'simple',
        has_tests: hasTests,
        planned_tests: hasTests ? Math.max(1, Number(plannedTests) || 1) : undefined,
      })
      serverSessionId = response.session.id
    } catch (error) {
      const status = (error as { status?: number }).status
      if (status !== 401 && status !== 403) {
        showToast('شروع جلسه تمرکز ثبت نشد.', 3500)
        return
      }
    }
    setPreset(mins); setRemaining(mins * 60)
    if (studyActive) {
      window.localStorage.setItem('zentra-focus-mode-v1', 'study')
      window.localStorage.setItem('zentra-study-draft-v1', JSON.stringify({ sessionName, subject, objective, difficulty }))
    }
    activeMinutesRef.current = mins
    activeSessionIdRef.current = serverSessionId
    deadlineRef.current = Date.now() + mins * 60 * 1000
    phaseRef.current = 'running'
    setPhase('running')
    // The ring is the scene once a part runs: the soundscape steps aside.
    setSoundOpen(false)
    startFocusTimer(mins, label)
  }

  function updateCustomMinutes(value: number | '') {
    setCustomMinutes(value)
    if (typeof value === 'number' && Number.isFinite(value)) {
      const mins = Math.min(480, Math.max(1, Math.round(value)))
      setPreset(mins)
      setRemaining(mins * 60)
    }
  }

  function tick() {
    if (phaseRef.current !== 'running') return
    const remainingSec = Math.round((deadlineRef.current - Date.now()) / 1000)
    if (remainingSec <= 0) {
      setRemaining(0)
      void finish(true)
      return
    }
    setRemaining(remainingSec)
  }

  tickRef.current = tick

  async function pause() {
    if (phase !== 'running') return
    if (activeSessionIdRef.current) {
      try { await pauseFocusSession(activeSessionIdRef.current) }
      catch { showToast('توقف موقت روی سرور ثبت نشد.'); return }
    }
    clearInterval(intervalRef.current!)
    pausedRemainingRef.current = Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000))
    phaseRef.current = 'paused'
    setPhase('paused')
    pauseFocusTimer()
  }

  async function resume() {
    if (phase !== 'paused') return
    const remainingSec = pausedRemainingRef.current
    if (remainingSec <= 0) { void finish(true); return }
    if (activeSessionIdRef.current) {
      try { await resumeFocusSession(activeSessionIdRef.current) }
      catch { showToast('ادامه جلسه روی سرور ثبت نشد.'); return }
    }
    deadlineRef.current = Date.now() + remainingSec * 1000
    phaseRef.current = 'running'
    setPhase('running')
    clearInterval(intervalRef.current!)
    if (shared.status === 'idle') intervalRef.current = window.setInterval(tickRef.current, 1000)
    resumeFocusTimer()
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

  // Desktop media keys: pause/resume the running session without leaving the
  // current view. Marking the event handled (preventDefault) tells the
  // shell-side handler in lib/mediaKeys.ts to stay out — this page owns the
  // server session and the interval refs, so doing both would double-pause.
  // The latest pause/resume live in a ref because both are re-created every
  // render: the listener stays subscribed once without going stale.
  const focusToggleHandlers = useRef({ pause, resume })
  useEffect(() => { focusToggleHandlers.current = { pause, resume } })
  useEffect(() => {
    function onFocusToggle(event: Event) {
      if (phaseRef.current === 'running') {
        event.preventDefault()
        void focusToggleHandlers.current.pause()
      } else if (phaseRef.current === 'paused') {
        event.preventDefault()
        void focusToggleHandlers.current.resume()
      }
    }
    window.addEventListener(FOCUS_TOGGLE_EVENT, onFocusToggle)
    return () => window.removeEventListener(FOCUS_TOGGLE_EVENT, onFocusToggle)
  }, [])

  async function confirmFinish() {
    const ok = await confirm({
      title: 'پایان پارت',
      message: `این پارت همین حالا تمام شود؟\nتمرکز واقعی: ${toFaDigits(Math.max(1, Math.ceil((preset * 60 - displayRemaining) / 60)))} دقیقه`,
      tone: 'danger',
    })
    if (ok) void finish()
  }

  async function finish(expired = false) {
    const session = stopFocusTimer() ?? {
      minutes: Math.max(1, Math.ceil((preset * 60 - remaining) / 60)),
      label,
      targetMinutes: preset,
      actualSeconds: Math.max(1, preset * 60 - remaining),
      focusSeconds: Math.max(1, preset * 60 - remaining),
      pausedSeconds: 0,
      startedAt: null,
      endedAt: new Date().toISOString(),
    }
    clearInterval(intervalRef.current!)
    phaseRef.current = 'idle'
    setPhase('idle'); setRemaining(preset * 60)
    await handleFinishedSession(session, expired)
  }

  async function handleFinishedSession(session: FinishedFocusSession, expired = false) {
    clearInterval(intervalRef.current!)
    phaseRef.current = 'idle'
    setPhase('idle')
    setRemaining(preset * 60)
    // The engine rings from its own expiry handler; if this page's tick won
    // the race to zero, nobody has rung yet — spec 9.5 requires the alarm to
    // start automatically either way. Restart-safe (stop + start).
    if (expired) { startFocusAlarm(); syncAlarm() }
    const sessionId = activeSessionIdRef.current ?? stableSessionId(session)
    const draft = { ...session, sessionId, serverSessionId: activeSessionIdRef.current }
    setAlarmAcknowledged(false)
    setTestEntryConfirmed(false)
    // Carry the entered counts in the draft: a refresh mid-report would
    // otherwise reopen the screen with the numbers the user already typed gone.
    const pending = { ...draft, partType, testsTotal, testsCorrect, testsWrong, completedWork, focusScore }
    setPendingStudy(pending)
    window.localStorage.setItem(PENDING_FOCUS_REPORT_KEY, JSON.stringify(pending))
    // Every part ends at the same fork: save it with the defaults in one tap,
    // or open the full report. The report is never forced.
    setReportStep('choice')
    setReportOpen(true)
  }

  // D2: closing the report without submitting used to only close the modal,
  // leaving the server session active — the next start 409'd on the orphan.
  // Closing now abandons it (the same honest end as «لغو») and drops the
  // draft, except when a save is already queued for retry: that retry owns
  // the session and must still be able to land it.
  function closeReport() {
    const queuedSave = window.localStorage.getItem(PENDING_FOCUS_SAVE_KEY)
    const serverId = pendingStudy?.serverSessionId ?? activeSessionIdRef.current
    setReportOpen(false)
    setPendingStudy(null)
    setReportStep('choice')
    window.localStorage.removeItem(PENDING_FOCUS_REPORT_KEY)
    if (queuedSave || !serverId) return
    activeSessionIdRef.current = null
    void abandonFocusSession(serverId).catch(() => undefined)
  }

  /** One tap, the defaults: no report, no counts, no rating. */
  async function quickSave() {
    if (!pendingStudy) return
    const input = {
      ...pendingStudy, sessionId: pendingStudy.sessionId, sessionLabel: pendingStudy.label, quick: true,
    }
    // The report is no longer waiting on anyone — the save draft takes over as
    // the copy the shell-side flush retries from.
    window.localStorage.removeItem(PENDING_FOCUS_REPORT_KEY)
    window.localStorage.setItem(PENDING_FOCUS_SAVE_KEY, JSON.stringify(input))
    await saveSession(input)
  }

  async function saveSession(input: FinishedFocusSession & { sessionId: string; serverSessionId?: string | null; sessionLabel: string; quick?: boolean }) {
    if (!input.quick && studyActive && !testReportValid) {
      showToast('برای ثبت تست، تعداد کل و درست/غلط را کامل و درست وارد کن.')
      return
    }
    try {
      let session: FocusSession
      let xpAwarded = false
      if (input.serverSessionId) {
        const result = await completeActiveFocusSession(input.serverSessionId, {
          // Only sent for a part that was declared to have tests; a "no tests"
          // part must not grow a review block it never asked for.
          tests_total: reportHasTests && testsTotal !== '' ? testsTotal : undefined,
          tests_correct: reportHasTests && testsCorrect !== '' ? testsCorrect : undefined,
          tests_wrong: reportHasTests && testsWrong !== '' ? testsWrong : undefined,
          tests_unanswered: reportHasTests && testsTotal !== ''
            ? Math.max(0, testsTotal - (testsCorrect || 0) - (testsWrong || 0))
            : undefined,
          quality: quality == null ? undefined : quality,
          notes: completedWork || undefined,
        })
        session = result.session
        xpAwarded = session.xp > 0
        // Completion carries the numbers; anything the user named — including
        // an intent typed while the timer ran — syncs after, best effort.
        if (sessionName.trim() || subject.trim() || objective.trim()) {
          try {
            await updateFocusSession(input.serverSessionId, {
              ...(sessionName.trim() && { session_name: sessionName }),
              ...(subject.trim() && { subject }),
              ...(objective.trim() && { objective }),
            })
          } catch { /* the session itself is already saved; name can wait */ }
        }
      } else {
        const result = await completeFocus({
          minutes: input.minutes, session_id: input.sessionId,
          label: input.sessionLabel || 'Focus session', category: 'focus', mode: studyActive ? 'study' : 'simple',
          session_name: studyActive ? sessionName : input.sessionLabel,
          subject: subject || undefined, objective: objective || undefined,
          difficulty: studyActive ? difficulty : undefined, completed_work: studyActive ? completedWork : undefined,
          exercises: studyActive && exercises !== '' ? exercises : undefined, pages: studyActive && pages !== '' ? pages : undefined,
          progress: studyActive && studyProgress !== '' ? studyProgress : undefined,
          focus_score: studyActive && focusScore !== '' ? focusScore : undefined,
          // Quality is 1..5 on both ends; sending the 1..10 rating here would
          // be clamped by the server and stored as a different number.
          quality: studyActive && focusScore !== '' ? focusScore : undefined,
          notes: studyActive ? completedWork : undefined,
          next_step: studyActive ? nextStep : undefined,
          target_minutes: studyActive ? pendingStudy?.targetMinutes ?? input.targetMinutes : input.targetMinutes,
          actual_seconds: studyActive ? pendingStudy?.actualSeconds ?? input.actualSeconds : input.actualSeconds,
          focus_seconds: studyActive ? pendingStudy?.focusSeconds ?? input.focusSeconds : input.focusSeconds,
          paused_seconds: studyActive ? pendingStudy?.pausedSeconds ?? input.pausedSeconds : input.pausedSeconds,
          started_at: studyActive ? pendingStudy?.startedAt ?? input.startedAt : input.startedAt,
          ended_at: studyActive ? pendingStudy?.endedAt ?? input.endedAt : input.endedAt,
          part_type: studyActive ? partType : undefined,
          tests_total: studyActive && testsTotal !== '' ? testsTotal : undefined,
          tests_correct: studyActive && testsCorrect !== '' ? testsCorrect : undefined,
          tests_wrong: studyActive && testsWrong !== '' ? testsWrong : undefined,
        })
        session = result.session
        xpAwarded = result.xp_awarded
      }
      showToast(`جلسه ثبت شد · ${toFaDigits(input.minutes)} دقیقه${xpAwarded ? ` · +${toFaDigits(session.xp)} امتیاز رشد` : ''}`, 4000)
      activeSessionIdRef.current = null
      setReportOpen(false); setPendingStudy(null); setReportStep('choice')
      window.localStorage.removeItem(PENDING_FOCUS_REPORT_KEY)
      window.localStorage.removeItem(PENDING_FOCUS_SAVE_KEY)
      window.localStorage.removeItem(COMPLETED_SESSION_KEY)
      acknowledgeFocusAlarm()
      syncAlarm()
      setCompletedWork(''); setExercises(''); setPages(''); setStudyProgress(''); setFocusScore(''); setNextStep('')
      setTestsTotal(''); setTestsCorrect(''); setTestsWrong(''); setTestEntryConfirmed(false)
      void loadHistory()
    } catch {
      // Keep the local draft so the session is retried on reload instead of lost.
      showToast('ثبت جلسه ناموفق بود؛ نگه‌داشته شد تا با اتصال دوباره ثبت شود.', 5000)
    }

  }
  saveSessionRef.current = saveSession

  async function saveEditedSession() {
    if (!selectedSession) return
    try {
      const result = await updateFocusSession(selectedSession.id, {
        session_name: sessionName, subject, objective, difficulty, completed_work: completedWork,
        exercises: exercises === '' ? null : exercises, pages: pages === '' ? null : pages,
        progress: studyProgress === '' ? null : studyProgress, focus_score: focusScore === '' ? null : focusScore, next_step: nextStep,
      })
      setSelectedSession(result.session); setEditingSession(false); void loadHistory()
      showToast('گزارش جلسه ویرایش شد.')
    } catch { showToast('ویرایش جلسه ناموفق بود.') }
  }

  finishedHandlerRef.current = handleFinishedSession

  function openSession(session: FocusSession) {
    setSelectedSession(session)
    setSessionName(session.session_name || session.label || '')
    setSubject(session.subject || ''); setObjective(session.objective || '')
    setDifficulty(session.difficulty || 'medium'); setCompletedWork(session.completed_work || '')
    setExercises(session.exercises ?? ''); setPages(session.pages ?? '')
    setStudyProgress(session.progress ?? ''); setFocusScore(session.focus_score ?? '')
    setNextStep(session.next_step || '')
    setEditingSession(false)
  }

  async function abort() {
    if (activeSessionIdRef.current) {
      try { await abandonFocusSession(activeSessionIdRef.current) }
      catch { showToast('لغو جلسه روی سرور ثبت نشد.'); return }
    }
    clearInterval(intervalRef.current!)
    phaseRef.current = 'idle'
    deadlineRef.current = 0
    activeSessionIdRef.current = null
    // The snapshot drives the next mount; leaving it behind is what strands a
    // later visit on a session that no longer exists.
    window.localStorage.removeItem(FOCUS_STORAGE_KEY)
    setPhase('idle'); setRemaining(preset * 60)
    cancelFocusTimer()
  }

  const mm = toFaDigits(String(Math.floor(displayRemaining / 60)).padStart(2, '0'))
  const ss = toFaDigits(String(displayRemaining % 60).padStart(2, '0'))
  const total = preset * 60
  const timerProgress = displayPhase === 'idle' ? 0 : 1 - displayRemaining / total
  // Timer-specific ring (audit §1.5): 691.15 is 2π·r for the r=110 stroke in
  // this 240 viewBox. The offset is countdown-driven state, not a generic
  // percentage, so this circle intentionally stays hand-rolled instead of
  // using the shared ProgressRing.
  const TIMER_RING_LENGTH = 691.15
  // A part only ever carries a review when it was set up with tests — "no
  // tests" parts must never show the test block at all.
  const reportHasTests = partTypeHasTests(pendingStudy?.partType ?? partType)

  /* One source of truth for the review arithmetic, shared with the server via
     lib/focusReview. attempted = correct + wrong, unanswered = total -
     attempted, accuracy = correct / attempted and 0 — never NaN — when nothing
     was attempted. */
  const review = testReview({
    total: testsTotal === '' ? 0 : testsTotal,
    correct: testsCorrect === '' ? 0 : testsCorrect,
    wrong: testsWrong === '' ? 0 : testsWrong,
  })
  const testTotal = review.total
  const testCorrect = review.correct
  const testWrong = review.wrong
  const testAnswered = review.attempted
  const testUnanswered = review.unanswered
  const testAccuracy = review.accuracy
  const testReportValid = !reportHasTests || (testTotal > 0 && testAnswered <= testTotal)

  /* Planned and actual are two different numbers and stay that way: a 90
     minute plan the user cut short at 15 must never read as a finished 90. */
  const reportPlannedMinutes = pendingStudy?.targetMinutes ?? preset
  const reportActualMinutes = pendingStudy?.focusSeconds != null
    ? Math.max(1, Math.round(pendingStudy.focusSeconds / 60))
    : Math.max(1, Math.round(((preset * 60 - displayRemaining) || 0) / 60))
  const reportTimingNote = timingSentence(reportPlannedMinutes, reportActualMinutes)
  // 1..5, sent to the server only when the user actually chose one.
  const quality = normalizeQuality(focusScore)

  /** Move one count and let the shared rule settle the other two. */
  function applyCounts(field: keyof TestCounts, value: number | '') {
    const previous: TestCounts = { total: testTotal, correct: testCorrect, wrong: testWrong }
    // '' means "not entered yet". Only the field the user actually edited may
    // be blanked; clamping must never empty one they did not touch.
    if (value === '') {
      const patch = { [field]: 0 }
      const next = clampCounts({ ...previous, ...patch }, previous)
      setTestsTotal(field === 'total' ? '' : next.total)
      setTestsCorrect(field === 'correct' ? '' : next.correct)
      setTestsWrong(field === 'wrong' ? '' : next.wrong)
      return
    }
    const next = clampCounts({ ...previous, [field]: value }, previous)
    setTestsTotal(next.total)
    setTestsCorrect(next.correct)
    setTestsWrong(next.wrong)
  }
  function setTestsTotalSafe(value: number | '') { applyCounts('total', value) }
  function setTestsCorrectSafe(value: number | '') { applyCounts('correct', value) }
  function setTestsWrongSafe(value: number | '') { applyCounts('wrong', value) }

  // Planned and actual are two different numbers and stay that way: a 90
  // minute plan the user cut short at 15 reads 90 planned, 15 actual.
  const reportStart = pendingStudy?.startedAt
    ? new Date(pendingStudy.startedAt).toLocaleTimeString(PERSIAN_LATN, { hour: '2-digit', minute: '2-digit' }) : '—'
  const reportEnd = pendingStudy
    ? new Date(pendingStudy.endedAt).toLocaleTimeString(PERSIAN_LATN, { hour: '2-digit', minute: '2-digit' }) : '—'
  const difficultyLabel = difficulty === 'easy' ? 'آسان' : difficulty === 'hard' ? 'سخت' : 'متوسط'

// The most specific thing the user actually named, never a placeholder.
const intent = sessionName.trim() || subject.trim() || objective.trim() || label.trim() || ''

  return <div className="page-view focus-view">
    <header className="page-header focus-head">
      <div><span className="section-label">DEEP WORK</span><h1>تمرکز <em>عمیق</em></h1></div>
    </header>
    <div className="focus-actions-bar">
      {/* Today's own record, in the one place that answers "how much today?" —
          without it the timer is the only number on the page. */}
      <div className="focus-today-total">
        <span>تمرکز امروز</span>
        <b>{toFaDigits(todayMinutes)}</b>
        <small>دقیقه</small>
      </div>
      <ScenePicker scene={scene} onPick={(id) => { setScene(id); storeScene(id) }} />
      <button className="btn report-entry" onClick={() => void openDailyReport()}>گزارش روز <small>کپی / دانلود</small></button>
    </div>

    <div className="focus-stage">
      <section className={`focus-timer-card glass ${studyActive ? 'is-study' : 'is-simple'} is-${displayPhase}${scene !== 'none' ? ' has-scene' : ''}`}>
        <FocusSceneLayer id={scene} />
        <div className="focus-ring-wrap" aria-label={`زمان باقی‌مانده ${mm}:${ss}`}>
          <svg className="focus-ring" viewBox="0 0 240 240" aria-hidden="true">
            <circle className="focus-ring-bg" cx="120" cy="120" r="110" />
            <circle className="focus-ring-fg" cx="120" cy="120" r="110"
              style={{ strokeDashoffset: TIMER_RING_LENGTH * (1 - timerProgress) }} />
          </svg>
          <div className="timer-display" role="timer" aria-live="off">
            <span className="timer-digits" dir="ltr">
              <span key={mm} className="tick num">{mm}</span>
              <span className="tick-colon">:</span>
              <span key={ss} className="tick num">{ss}</span>
            </span>
            <small>{displayPhase === 'running' ? 'در حال اجرا' : displayPhase === 'paused' ? 'متوقف' : 'آماده'}</small>
            {/* What this block of time is *for*. A countdown with no subject is
                the same screen every time, which is why a focus session without
                one feels empty. Never invented: shown only when set. */}
            {intent && <em className="timer-intent">{intent}</em>}
          </div>
        </div>

        {/* Everything the ring does not own sits in one control column beside
            it: the stage uses the full width instead of centering a 240px ring
            in a 1100px card, and the row below the ring keeps its own rhythm. */}
        <div className="focus-timer-body">
        <div className="presets">
          {PRESETS.map((m) => (
            <button key={m} className={`preset-tab ${preset === m && phase === 'idle' ? 'active' : ''}`}
              disabled={phase !== 'idle'} onClick={() => { setPreset(m); setCustomMinutes(m); setRemaining(m * 60) }}>
              {toFaDigits(m)}
            </button>
          ))}
          {phase === 'idle' && <>
            <NumberStepper value={customMinutes} min={1} max={480} step={5} label="مدت دلخواه (دقیقه)"
              onChange={updateCustomMinutes} />
          </>}
        </div>

        {/* One line to name the session — typed now or never. Never a gate. */}
        {phase === 'idle' && <input className="focus-label" aria-label="نام جلسه تمرکز" value={label} onChange={(e) => setLabel(e.target.value)}
          maxLength={120} placeholder="روی چی تمرکز داری؟ (اختیاری)" />}
        {/* The intent can be named while the ring is already turning; it lands
            in the report with everything else the user chose to give. */}
        {phase !== 'idle' && <input className="focus-label focus-intent" aria-label="هدف این جلسه" value={objective}
          onChange={(e) => setObjective(e.target.value)} maxLength={500} placeholder="داری روی چی کار می‌کنی؟ (اختیاری)" />}
        {/* Study notes are a drawer, not a checkpoint: open it when it helps. */}
        {phase === 'idle' &&
        <details className="study-details" open={studyDetails}>
          <summary onClick={(event) => { event.preventDefault(); setStudyDetails((open) => !open) }}>
            <Target size={16} /> <b>جزئیات پارت</b> <small>درس، هدف — اختیاری</small>
          </summary>
          {studyDetails && <div className="study-fields study-setup">
            <div className="study-intro"><Target size={18} /><div><b>این پارت دربارهٔ چیست؟</b><span>هرچه دقیق‌تر بنویسی، گزارش پایان پارت مفیدتر می‌شود.</span></div></div>
            <div className="study-identity">
              <label>
                <span>درس یا موضوع اصلی</span>
                <input aria-label="درس یا موضوع اصلی" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="مثلاً فیزیک" maxLength={120} />
              </label>
              <label>
                <span>هدف این پارت</span>
                <input aria-label="هدف این پارت" value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="مثلاً حل تمرین‌های فصل سوم" maxLength={500} />
              </label>
            </div>
          </div>}
        </details>}
        {/* The brief asks one question before a part starts: does it have a test?
            It stays in the open — it decides what the end screen will ask for.
            Two explicit choices, and the count appears only when it applies. */}
        {phase === 'idle' && <>
          <div className="part-picker" role="radiogroup" aria-label="آیا این پارت تست دارد؟">
            <button
              type="button"
              role="radio"
              aria-checked={hasTests}
              className={`part-option ${hasTests ? 'active' : ''}`}
              onClick={() => setHasTestsChoice(true)}
            >
              <Check size={15} aria-hidden="true" />
              <b>بله، تست دارد</b>
              <small>بعد از پایان، نتیجه را وارد می‌کنم</small>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={!hasTests}
              className={`part-option ${!hasTests ? 'active' : ''}`}
              onClick={() => setHasTestsChoice(false)}
            >
              <Minus size={15} aria-hidden="true" />
              <b>نه، فقط مطالعه</b>
              <small>بخش آمار تست اصلاً نمایش داده نمی‌شود</small>
            </button>
          </div>
          {hasTests && <label className="planned-tests">
            <span>چند تست برای این پارت برنامه‌ریزی شده؟</span>
            <NumberStepper
              value={plannedTests}
              min={1}
              max={10000}
              label="تعداد تست پیش‌بینی‌شده"
              unit="تست"
              placeholder="—"
              onChange={setPlannedTests}
            />
          </label>}
        </>}

        <div className="focus-controls">
          {displayPhase === 'idle' && <button className="focus-cta" onClick={() => start()}><Play size={18} /> <span>شروع پارت</span><small>{toFaDigits(preset)} دقیقه{studyActive && subject ? ` · ${subject}` : ''}</small></button>}
          {displayPhase === 'running' && <button className="btn primary" onClick={pause}><Pause size={16} /> توقف موقت</button>}
          {displayPhase === 'paused' && <button className="btn primary" onClick={resume}><Play size={16} /> ادامه مطالعه</button>}
          {displayPhase !== 'idle' && <button className="btn danger-action" onClick={() => void confirmFinish()}><Square size={16} /> پایان پارت</button>}
          {displayPhase !== 'idle' && <button className="btn ghost" onClick={abort}>لغو</button>}
        </div>
        <p className="focus-note">جلسه خودکار تمام می‌شود؛ بعد از پایان بین ثبت سریع و گزارش کامل انتخاب می‌کنی.</p>
        </div>
      </section>

      <aside className="focus-soundscape glass">
        {/* Demoted from a wall to a row: the panel opens when asked, collapses
            the moment a part starts, and the summary always names what (if
            anything) is playing right now. */}
        <details className="fs-details" open={soundOpen}>
          <summary className="fs-head" onClick={(event) => { event.preventDefault(); setSoundOpen((open) => !open) }}>
            <span className="fs-head-icon" aria-hidden="true"><Waves size={16} /></span>
            <b>محیط صوتی</b>
            <small className="fs-head-sub">استودیوی صدا</small>
            <small className="fs-state">{sound ? SOUNDS.find((track) => track.id === sound)?.name : 'بی‌صدا'}</small>
          </summary>
        {/* Two separate racks, never one mixed control wall: radio discovery
            and station playback on one side, the ambience mixer on the other.
            Each has its own volume and neither stops the other. */}
        <div className="studio-grid">
          <RadioSection />
          <section className="studio-ambience" aria-label="صداهای محیطی">
            <header className="amb-head">
              <span className="amb-head-icon" aria-hidden="true"><Waves size={15} /></span>
              <span className="amb-head-copy">
                <b>صداهای محیطی</b>
                <small>کنار رادیو پخش می‌شوند؛ هر صدا تکرار و میزان صدای مستقل دارد</small>
              </span>
              <span className={`amb-state${sound ? ' on' : ''}`}>
                {sound ? SOUNDS.find((track) => track.id === sound)?.name : 'بی‌صدا'}
              </span>
            </header>
            {AMBIENCE_GROUPS.map((group) => (
              <div key={group.id} className="amb-group">
                <div className="amb-group-head">
                  <b>{group.title}</b>
                  <small>{group.hint}</small>
                </div>
                <div className={`fs-grid amb-grid amb-${group.id}`}>
                  {group.keys.map((key) => {
                    const s = SOUNDS.find((entry) => entry.id === key)!
                    const Icon = s.icon
                    const isFav = favorites.includes(key)
                    const loopOn = loops[key] !== false
                    const isActive = sound === key
                    return (
                      <div key={key} className={`fs-tile${isActive ? ' active' : ''}${isFav ? ' is-fav' : ''}`}>
                        <div className="fs-tile-actions">
                          <button type="button" className={`fs-fav${isFav ? ' on' : ''}`} aria-pressed={isFav}
                            aria-label={`علاقه‌مندی ${s.name}`} title="علاقه‌مندی"
                            onClick={() => toggleFavorite(key)}>
                            <Star size={14} fill={isFav ? 'currentColor' : 'none'} aria-hidden="true" />
                          </button>
                          <button type="button" className={`fs-loop${loopOn ? ' on' : ''}`} aria-pressed={loopOn}
                            aria-label={`تکرار ${s.name}`} title="تکرار پخش"
                            onClick={() => toggleLoop(key)}>
                            <Repeat size={14} aria-hidden="true" />
                          </button>
                        </div>
                        <button type="button" className="fs-tile-main" aria-pressed={isActive} onClick={() => void toggleSound(key)}>
                          <span className="fs-tile-icon" aria-hidden="true"><Icon size={18} /></span>
                          <span className="fs-tile-name">{s.name}</span>
                          {isActive && <span className="fs-eq" aria-hidden="true"><i /><i /><i /></span>}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
            <div className="fs-volume amb-volume">
              <button
                type="button"
                className={`fs-mute${muted ? ' on' : ''}`}
                onClick={() => applyMute(!muted)}
                aria-label={muted ? 'روشن کردن صدای محیط' : 'بی‌صدا کردن صدای محیط'}
                aria-pressed={muted}
              >
                {muted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
              </button>
              <Slider
                className="focus-volume-slider"
                value={muted ? 0 : activeVolume}
                min={0}
                max={1}
                step={0.01}
                onChange={applyVolume}
                label={sound ? `میزان صدای محیط — ${SOUNDS.find((t) => t.id === sound)?.name ?? ''}` : 'میزان صدای محیط'}
              />
            </div>
          </section>
        </div>
        {/* Set-once preferences live behind a native disclosure: the left rail
            stays a player, not a control panel. */}
        <details className="focus-advanced">
          <summary>یادآورها و صدای پایان تایمر</summary>
        {(partReminders.length > 0 || remindersAllOff) && <div className="part-reminders">
          <div className="pr-head">
            <b>یادآورهای داخل پارت</b>
            <button type="button" className="pr-all" onClick={toggleAllReminders}
              aria-pressed={remindersAllOff}>
              {remindersAllOff ? 'روشن کن همه' : 'خاموش کن همه'}
            </button>
          </div>
          <p className="pr-sub">بر اساس طول همین پارت تنظیم شده‌اند؛ هرکدام را می‌توانی جدا خاموش کنی.</p>
          <ul className="pr-list">
            {partReminders.map((reminder, index) => (
              <li key={`${reminder.atMinute}-${index}`}>
                <button type="button" className={`pr-item${reminder.enabled ? ' is-on' : ''}`}
                  role="switch" aria-checked={reminder.enabled} onClick={() => toggleReminder(index)}>
                  <span className="pr-dot" aria-hidden="true" />
                  <b>{reminder.label}</b>
                </button>
              </li>
            ))}
          </ul>
        </div>}
        <div className="alarm-picker">
          <b>صدای پایان تایمر</b>
          <div className="alarm-options">
            {([
              ['chime', 'زنگ شاد'], ['bell', 'ناقوس گرم'], ['digital', 'بوق دیجیتال'], ['soft', 'نسیم آرام'],
            ] as [FocusAlarmKey, string][]).map(([key, text]) => (
              <button key={key} type="button" className={alarmSettings.soundId === key ? 'active' : ''} onClick={() => { updateAlarmSettings({ soundId: key }); previewFocusAlarm(key) }}>{text}</button>
            ))}
          </div>
          <div className="alarm-settings">
            <div className="alarm-transport" role="group" aria-label="پخش زنگ">
              <button type="button" className="alarm-ctl" aria-label="پخش زنگ" title="پخش"
                disabled={alarmPlayback === 'ringing'}
                onClick={() => {
                  if (alarmPlayback === 'paused') resumeFocusAlarm()
                  else previewFocusAlarm(alarmSettings.soundId as FocusAlarmKey)
                  syncAlarm()
                }}>
                <Play size={14} />
              </button>
              <button type="button" className="alarm-ctl" aria-label="توقف موقت زنگ" title="توقف موقت"
                disabled={alarmPlayback !== 'ringing'}
                onClick={() => { pauseFocusAlarm(); syncAlarm() }}>
                <Pause size={14} />
              </button>
              <button type="button" className="alarm-ctl" aria-label="قطع زنگ" title="قطع"
                disabled={alarmPlayback === 'idle'}
                onClick={() => { stopFocusAlarm(); syncAlarm() }}>
                <Square size={14} />
              </button>
              <span className="alarm-ctl-state" aria-live="polite">
                {alarmPlayback === 'ringing' ? 'در حال پخش' : alarmPlayback === 'paused' ? 'متوقف شده' : 'آماده'}
              </span>
            </div>
            <Slider className="alarm-vol" label="میزان صدای زنگ" value={alarmSettings.volume} min={0} max={1} step={0.01}
              onChange={(v) => updateAlarmSettings({ volume: v })} />
            <NumberStepper value={alarmSettings.repeatCount} min={1} max={10} label="تعداد تکرار زنگ"
              onChange={(n) => updateAlarmSettings({ repeatCount: typeof n === 'number' && n > 0 ? n : 1 })} />
            <button type="button" className={`fs-mute${alarmSettings.muted ? ' on' : ''}`} aria-pressed={alarmSettings.muted}
              aria-label="بی‌صدا کردن زنگ" title="بی‌صدا کردن زنگ"
              onClick={() => updateAlarmSettings({ muted: !alarmSettings.muted })}>
              {alarmSettings.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
          </div>
        </div>
        </details>
        {audioError && <p className="fs-error" role="status">{audioError}</p>}
        </details>
      </aside>
    </div>

      {toast && <Toast message={toast} onDismiss={dismiss} />}
      {dialog}

    {/* Off the timer screen until asked for: the ring is the page, the record
        is one tap below it. */}
    <details className="focus-history-details" open={historyOpen}>
      <summary className="section-head focus-history-head"
        onClick={(event) => { event.preventDefault(); setHistoryOpen((open) => !open) }}>
        <div><span className="section-label">{fullHistory ? 'ALL SESSIONS' : 'TODAY SESSIONS'}</span><h2>{fullHistory ? 'تمام تاریخچه' : 'جلسه‌های امروز'}</h2></div>
        <span className="history-caret" aria-hidden="true">▾</span>
      </summary>
      <div className="focus-history-tools">
        <button className="btn ghost" onClick={() => { const next = !fullHistory; setFullHistory(next); void loadHistory(next) }}>
          {fullHistory ? 'فقط امروز' : 'مشاهده تمام تاریخچه'}
        </button>
      </div>
      <div className="focus-history">
      {history.length === 0 && <EmptyState
        variant="illustrated"
        icon={<Illustration kind="focus" />}
        description="هنوز جلسه‌ای ثبت نشده. اولین جلسه تمرکز عمیق را شروع کن."
      />}
      {history.map((s) => (
        <button key={s.id} className={`focus-row ${s.mode === 'study' ? 'study-session-row' : ''}`} onClick={() => openSession(s)}>
          <b>{toFaDigits(s.minutes)} دقیقه</b>
          <span><strong>{s.session_name || s.label || 'Focus session'}</strong><small>{s.subject || 'Focus ساده'}</small></span>
          <time>{new Date(s.at).toLocaleDateString(PERSIAN_LATN)}</time>
          {s.mode === 'study' && <i className={`difficulty-dot difficulty-${s.difficulty || 'medium'}`}>{s.difficulty === 'easy' ? 'آسان' : s.difficulty === 'hard' ? 'سخت' : 'متوسط'}</i>}
          <i>+{toFaDigits(s.xp)} امتیاز</i>
        </button>
      ))}
      </div>
    </details>
    {reportOpen && pendingStudy && <Modal open onClose={closeReport}
      className="wide study-report-modal" title={alarmAcknowledged ? 'گزارش پارت' : 'زمان پارت تمام شد'}>
        <span className="section-label">PART COMPLETE</span>
        <div className="completion-summary">
          <b>{subject || 'پارت تمرکز'}</b>
          <span>{reportStart} → {reportEnd}</span>
          <div>
            <strong>{toFaDigits(reportActualMinutes)} دقیقه</strong>
            {/* Planned and actual as two numbers with the difference named: a
                90 minute plan finished at 15 is not a finished 90. */}
            <small>{reportTimingNote}</small>
          </div>
          <dl className="completion-split">
            <div><dt>برنامه</dt><dd>{toFaDigits(reportPlannedMinutes)} دقیقه</dd></div>
            <div><dt>واقعی</dt><dd>{toFaDigits(reportActualMinutes)} دقیقه</dd></div>
          </dl>
        </div>
        {!alarmAcknowledged && <div className="completion-ack">
          <button className="btn primary" onClick={() => { acknowledgeFocusAlarm(); setAlarmAcknowledged(true); syncAlarm() }}>فهمیدم</button>
          <small>زنگ را قطع کن و یکی از دو راه ثبت را بزن.</small>
        </div>}

        {/* The fork: one tap with the defaults, or the full report — the
            report is never forced on a part that does not need one. */}
        {alarmAcknowledged && reportStep === 'choice' && <div className="report-choice">
          <div className="rc-copy">
            <b>این پارت چطور ثبت شود؟</b>
            <span>ثبت سریع با پیش‌فرض‌هاست؛ گزارش کامل جای تست‌ها و کیفیت و یادداشت است.</span>
          </div>
          <div className="rc-actions">
            <button className="btn primary" onClick={() => void quickSave()}>
              <Check size={16} /> <span>ثبت سریع</span><small>با پیش‌فرض‌ها</small>
            </button>
            <button className="btn" onClick={() => setReportStep('full')}>
              <BookOpen size={16} /> <span>گزارش کامل</span><small>تست، کیفیت و یادداشت</small>
            </button>
          </div>
        </div>}

        {alarmAcknowledged && reportStep === 'full' && <div className="study-report-body">
          <div className="part-report-col">
            {alarmAcknowledged && reportHasTests && !testEntryConfirmed && <div className="test-result-step" data-testid="test-result-step">
              <span className="section-label">TEST RESULT</span>
              <h3>نتیجه تست‌های این پارت</h3>
              <div className="test-entry-grid">
                <label className="metric-stepper"><span><Target size={14} />کل تست</span>
                  <NumberStepper value={testsTotal} min={0} max={10000} label="کل تست" onChange={setTestsTotalSafe} /></label>
                <label className="metric-stepper"><span><Check size={14} />درست</span>
                  <NumberStepper value={testsCorrect} min={0} max={testTotal > 0 ? testTotal : undefined} label="درست" onChange={setTestsCorrectSafe} /></label>
                <label className="metric-stepper"><span><X size={14} />غلط</span>
                  <NumberStepper value={testsWrong} min={0} max={testTotal > 0 ? Math.max(0, testTotal - testCorrect) : undefined} label="غلط" onChange={setTestsWrongSafe} /></label>
                <div className="metric-stepper is-derived"><span><Minus size={14} />نزده</span>
                  <div className="derived-value">{toFaDigits(testUnanswered)}</div></div>
              </div>
              <ul className="test-relations">
                <li>زده = درست + غلط <b>{toFaDigits(testAnswered)}</b></li>
                <li>نزده = کل − زده <b>{toFaDigits(testUnanswered)}</b></li>
                <li>دقت = درست ÷ زده <b>{formatNumber(testAccuracy)}%</b></li>
              </ul>
              {!testReportValid && <small className="inline-error">برای ثبت تست، تعداد کل باید بیشتر از صفر باشد و مجموع درست و غلط از آن بیشتر نشود.</small>}
              <div className="modal-actions">
                <button className="btn primary" disabled={!testReportValid} onClick={() => setTestEntryConfirmed(true)}>ادامه به گزارش پارت</button>
              </div>
            </div>}

            {(!reportHasTests || testEntryConfirmed) && <div className="part-report">
              {reportHasTests && <div className="test-summary test-result-summary" data-testid="test-result-summary">
                <span>کل <b>{toFaDigits(testTotal)}</b></span>
                <span>زده <b>{toFaDigits(testAnswered)}</b></span>
                <span>درست <b>{toFaDigits(testCorrect)}</b></span>
                <span>غلط <b>{toFaDigits(testWrong)}</b></span>
                <span>نزده <b>{toFaDigits(testUnanswered)}</b></span>
                <span>دقت <b>{formatNumber(testAccuracy)}%</b></span>
              </div>}
              <dl className="part-report-grid">
                <div className="pr-row"><dt>درس</dt><dd>{subject || '—'}</dd></div>
                <div className="pr-row"><dt>موضوع</dt><dd>{objective || '—'}</dd></div>
                <div className="pr-row"><dt>زمان برنامه‌ریزی‌شده</dt><dd className="pr-num">{toFaDigits(reportPlannedMinutes)} دقیقه</dd></div>
                <div className="pr-row"><dt>زمان واقعی</dt><dd className="pr-num">{toFaDigits(reportActualMinutes)} دقیقه</dd></div>
                <div className="pr-row"><dt>شروع</dt><dd className="pr-num">{reportStart}</dd></div>
                <div className="pr-row"><dt>پایان</dt><dd className="pr-num">{reportEnd}</dd></div>
                <div className="pr-row"><dt>سختی</dt><dd>{difficultyLabel}</dd></div>
                <div className="pr-row pr-notes"><dt>یادداشت</dt><dd><textarea value={completedWork} onChange={(e) => setCompletedWork(e.target.value)} aria-label="یادداشت جلسه" placeholder="در این پارت چه کاری انجام دادی؟" maxLength={1000} /></dd></div>
              </dl>
              <QualityScale value={focusScore} onChange={(value) => setFocusScore(value)} label="کیفیت این پارت" />
              <div className="modal-actions"><button className="btn primary" disabled={!testReportValid} onClick={() => void saveSession({ ...pendingStudy, sessionId: pendingStudy.sessionId, sessionLabel: pendingStudy.label })}>ثبت پارت</button></div>
            </div>}
          </div>
          <aside className="report-viz-col">
            <StudyDistribution sessions={history} />
          </aside>
        </div>}
    </Modal>}
    {selectedSession && <Modal open onClose={() => setSelectedSession(null)}
      className="study-detail-modal" title={selectedSession.session_name || selectedSession.label || 'Focus session'}>
        <div className="detail-top"><span className="section-label">FOCUS SESSION</span><button className="btn ghost" onClick={() => setEditingSession(!editingSession)}>{editingSession ? 'لغو ویرایش' : 'ویرایش'}</button></div>
        {editingSession ? <><input value={sessionName} onChange={(e) => setSessionName(e.target.value)} aria-label="نام جلسه" placeholder="نام جلسه" /><input value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="موضوع" placeholder="موضوع" /><input value={objective} onChange={(e) => setObjective(e.target.value)} aria-label="هدف" placeholder="هدف" /><div className="difficulty-picker">{(['easy', 'medium', 'hard'] as const).map((value) => <button key={value} className={`difficulty difficulty-${value} ${difficulty === value ? 'active' : ''}`} onClick={() => setDifficulty(value)}>{value === 'easy' ? 'آسان' : value === 'medium' ? 'متوسط' : 'سخت'}</button>)}</div><textarea value={completedWork} onChange={(e) => setCompletedWork(e.target.value)} aria-label="گزارش کار" placeholder="گزارش کار" />        <div className="study-numbers"><NumberStepper value={exercises} min={0} label="تعداد تست" onChange={setExercises} /><NumberStepper value={pages} min={0} label="صفحه" onChange={setPages} /><NumberStepper value={studyProgress} min={0} max={100} label="پیشرفت درصدی" onChange={setStudyProgress} /><NumberStepper value={focusScore} min={1} max={10} label="کیفیت تمرکز از 10" onChange={setFocusScore} /></div><input value={nextStep} onChange={(e) => setNextStep(e.target.value)} aria-label="قدم بعد" placeholder="قدم بعد" /><button className="btn primary" onClick={() => void saveEditedSession()}>ذخیره ویرایش</button></> : <><p className="modal-subtitle">{selectedSession.subject} · {toFaDigits(selectedSession.minutes)} دقیقه · {new Date(selectedSession.at).toLocaleString(PERSIAN_LATN)}</p><div className="session-detail-grid"><b>هدف</b><span>{selectedSession.objective || '—'}</span><b>سختی</b><span>{selectedSession.difficulty === 'easy' ? 'آسان' : selectedSession.difficulty === 'hard' ? 'سخت' : 'متوسط'}</span><b>انجام‌شده</b><span>{selectedSession.completed_work || '—'}</span><b>تست / صفحه</b><span><bdi dir="ltr">{toFaDigits(selectedSession.exercises ?? '—')} / {toFaDigits(selectedSession.pages ?? '—')}</bdi></span><b>پیشرفت</b><span>{selectedSession.progress != null ? `${toFaDigits(selectedSession.progress)}%` : '—'}</span><b>کیفیت</b><QualityBadge value={selectedSession.focus_score} /><b>جلسه بعد</b><span>{selectedSession.next_step || '—'}</span></div></>}
    </Modal>}
    {dailyReportOpen && dailyReport && <DailyReportDialog report={dailyReport} onClose={() => setDailyReportOpen(false)} />}
  </div>
}
