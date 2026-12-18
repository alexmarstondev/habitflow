import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Send, Timer, Users, Wifi, WifiOff } from 'lucide-react'
import {
  heartbeatSpaceRoom, leaveSpaceRoom, sendSpaceMessage, spaceSocketUrl, startSpaceTimer, stopSpaceTimer,
  type SpaceSnapshot,
} from '../api'
import { Button } from '../components/ui/Button'
import './SpaceRoom.css'

/** Poll cadence when the WebSocket is unavailable (degraded fallback). */
const FALLBACK_POLL_MS = 15000

function errorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : ''
  if (message.startsWith('API error ') && message.includes(': ')) {
    return message.slice(message.indexOf(': ') + 2)
  }
  return fallback
}

function clockText(totalSec: number): string {
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0')
  const ss = String(totalSec % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

function initialOf(name: string): string {
  const clean = name.replace(/^@/, '').trim()
  return clean ? clean.slice(0, 1).toUpperCase() : '?'
}

/**
 * Spaces v1 room (docs/SPACES_RESEARCH.md): live presence, a shared
 * server-authoritative timer and ephemeral room chat for one group.
 * The WebSocket streams snapshots; if it cannot connect, the same screen
 * keeps working on a heartbeat poll (15s) through the REST snapshot.
 */
export function SpaceRoom({ chatId }: { chatId: string }) {
  const [snapshot, setSnapshot] = useState<SpaceSnapshot | null>(null)
  const [live, setLive] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const [serverOffset, setServerOffset] = useState(0)

  const apply = useCallback((next: SpaceSnapshot) => {
    // Server clock wins: keep the offset so the countdown never depends on the
    // client's own clock being right.
    setServerOffset(next.server_now - Date.now())
    setSnapshot(next)
  }, [])

  useEffect(() => {
    if (!chatId) return
    let disposed = false
    let socket: WebSocket | null = null
    let pollTimer: number | undefined
    let retryTimer: number | undefined
    let attempt = 0

    const refresh = () => {
      heartbeatSpaceRoom(chatId)
        .then((next) => { if (!disposed) apply(next) })
        .catch(() => { if (!disposed) setNotice('اتصال به اتاق برقرار نشد.') })
    }
    const stopPolling = () => {
      if (pollTimer !== undefined) {
        window.clearInterval(pollTimer)
        pollTimer = undefined
      }
    }
    const startPolling = () => {
      if (disposed || pollTimer !== undefined) return
      refresh()
      pollTimer = window.setInterval(refresh, FALLBACK_POLL_MS)
    }

    const connect = () => {
      if (disposed) return
      if (attempt === 0) refresh()
      let next: WebSocket
      try {
        next = new WebSocket(spaceSocketUrl(chatId))
      } catch {
        startPolling()
        return
      }
      socket = next
      next.onopen = () => {
        if (disposed) return
        attempt = 0
        setLive(true)
        setNotice('')
        stopPolling()
        refresh()
      }
      next.onmessage = (event) => {
        if (disposed) return
        let payload: unknown
        try {
          payload = JSON.parse(String(event.data))
        } catch {
          return
        }
        if (!payload || typeof payload !== 'object') return
        const data = payload as { type?: string; detail?: string }
        if (data.type === 'snapshot') apply(payload as SpaceSnapshot)
        else if (data.type === 'error') setNotice(data.detail || 'درخواست در اتاق انجام نشد.')
      }
      next.onclose = () => {
        if (disposed) return
        socket = null
        setLive(false)
        startPolling()
        attempt += 1
        retryTimer = window.setTimeout(connect, Math.min(15000, 1500 * attempt))
      }
      next.onerror = () => { /* onclose follows */ }
    }
    connect()

    return () => {
      disposed = true
      stopPolling()
      if (retryTimer !== undefined) window.clearTimeout(retryTimer)
      if (socket) {
        try { socket.close() } catch { /* already closed */ }
      }
      void leaveSpaceRoom(chatId).catch(() => { /* leaving is best-effort */ })
    }
  }, [chatId, apply])

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [])

  const timer = snapshot?.timer ?? null
  const remainingSec = timer ? Math.max(0, Math.ceil((timer.ends_at - (nowMs + serverOffset)) / 1000)) : 0

  // The server clears an expired timer lazily; pull a fresh snapshot when the
  // countdown reaches zero so the room returns to idle without a reload.
  useEffect(() => {
    if (!timer || remainingSec > 0) return
    const id = window.setTimeout(() => {
      heartbeatSpaceRoom(chatId).then(apply).catch(() => { /* next tick retries */ })
    }, 900)
    return () => window.clearTimeout(id)
  }, [timer, remainingSec, chatId, apply])

  async function runSpaceAction(action: () => Promise<SpaceSnapshot>, fallback: string) {
    try {
      setNotice('')
      apply(await action())
    } catch (error) {
      setNotice(errorText(error, fallback))
    }
  }

  async function submitMessage(event: FormEvent) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || sending || !chatId) return
    setSending(true)
    try {
      setNotice('')
      const next = await sendSpaceMessage(chatId, text)
      apply(next)
      setDraft('')
    } catch (error) {
      setNotice(errorText(error, 'ارسال پیام انجام نشد.'))
    } finally {
      setSending(false)
    }
  }

  if (!snapshot) {
    return <p className="space-loading" role={notice ? 'alert' : undefined}>{notice || 'در حال باز کردن اتاق…'}</p>
  }

  const presence = snapshot.presence
  const messages = snapshot.messages

  return <section className="space-room" aria-label="اتاق تمرکز گروه">
    <header className="space-head">
      <div>
        <span className="section-label">SPACES / LIVE ROOM</span>
        <h2>{`اتاق تمرکز «${snapshot.title}»`}</h2>
        <p className="space-sub">{`${presence.length} نفر در اتاق`}</p>
      </div>
      <span className={`space-link${live ? ' is-live' : ''}`}>
        {live ? <><Wifi size={14} /> اتصال زنده</> : <><WifiOff size={14} /> حالت پشتیبان — هر 15 ثانیه به‌روزرسانی</>}
      </span>
    </header>

    <div className="space-grid">
      <section className="space-card space-timer-card" aria-label="تایمر مشترک">
        {timer ? <>
          <span className="section-label">SHARED SESSION</span>
          <div className="space-clock" dir="ltr">{clockText(remainingSec)}</div>
          <p className="space-timer-meta">{`جلسهٔ ${timer.length_min} دقیقه‌ای · شروع‌شده توسط ${timer.started_by_name}`}</p>
          <Button variant="primary" icon={<Timer size={14} />} onClick={() => void runSpaceAction(() => stopSpaceTimer(chatId), 'پایان جلسه انجام نشد.')}>پایان جلسه</Button>
        </> : <>
          <span className="section-label">SHARED TIMER</span>
          <p className="space-idle-copy">یک جلسهٔ مشترک شروع کن تا همهٔ حاضرین در اتاق با هم تمرکز کنند.</p>
          <div className="space-start-row">
            {(snapshot.lengths.length ? snapshot.lengths : [25, 50]).map((length) => (
              <Button key={length} variant="secondary" icon={<Timer size={14} />} onClick={() => void runSpaceAction(() => startSpaceTimer(chatId, length), 'شروع جلسه انجام نشد.')}>{`شروع جلسهٔ ${length} دقیقه‌ای`}</Button>
            ))}
          </div>
        </>}
      </section>

      <section className="space-card space-presence" aria-label="حاضرین اتاق">
        <span className="section-label">WHO'S HERE</span>
        {presence.length ? <ul className="space-roster">
          {presence.map((person) => <li key={person.user_id} className={`space-person is-${person.state}`}>
            <span className="space-avatar" aria-hidden="true">{initialOf(person.name)}</span>
            <span className="space-person-name">{person.name}{person.is_me ? ' (شما)' : ''}</span>
            <span className="space-person-state">
              {person.state === 'focusing' ? <><Timer size={12} /> در حال تمرکز</> : <><Users size={12} /> در اتاق</>}
            </span>
          </li>)}
        </ul> : <p className="space-empty">هنوز کسی در اتاق نیست؛ اولین نفر باش.</p>}
      </section>
    </div>

    <section className="space-card space-chat" aria-label="چت اتاق">
      <div className="space-chat-head">
        <span className="section-label">ROOM CHAT</span>
        <small>موقت — پیام‌ها ذخیره نمی‌شوند</small>
      </div>
      <div className="space-messages" aria-live="polite">
        {messages.length ? messages.map((message) => <div key={message.id} className={`space-msg${message.is_me ? ' is-me' : ''}`}>
          <b>{message.name}</b>
          <span>{message.text}</span>
        </div>) : <p className="space-empty">پیامی نیست. برای هماهنگی کوتاه بنویس.</p>}
      </div>
      {notice && <p className="space-notice" role="alert">{notice}</p>}
      <form className="space-composer" onSubmit={(event) => void submitMessage(event)}>
        <input
          className="space-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="مثلاً: امروز کد می‌زنم…"
          aria-label="پیام اتاق"
          maxLength={280}
          autoComplete="off"
        />
        <Button type="submit" variant="primary" icon={<Send size={14} />} disabled={!draft.trim()} loading={sending}>ارسال</Button>
      </form>
    </section>
  </section>
}
