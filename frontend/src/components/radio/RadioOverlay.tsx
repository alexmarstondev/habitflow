import { useEffect, useMemo, useState } from 'react'
import { Pause, Play, SkipBack, SkipForward, X } from 'lucide-react'
import {
  RADIO_STATIONS,
  describeTrack,
  loadRadioPrefs,
  stationById,
  type RadioCommand,
} from '../../lib/radio'
import type { RadioStatePayload } from '../../lib/desktop'
import './radio.css'

/**
 * The desktop overlay window's UI (Electron, always-on-top, frameless).
 *
 * It owns no audio: it mirrors the shell player over IPC
 * (pushRadioState in / pushRadioCommand out) and renders a compact transport.
 * Opened via `#overlay`; on the web this route simply explains that the
 * floating window belongs to the desktop build — no fake controls.
 */
export function RadioOverlay() {
  const [prefs] = useState(() => loadRadioPrefs())
  const [state, setState] = useState<RadioStatePayload | null>(null)
  const [linked, setLinked] = useState(false)

  // Transparent window: only the card itself paints.
  useEffect(() => {
    document.documentElement.setAttribute('data-window', 'overlay')
    return () => document.documentElement.removeAttribute('data-window')
  }, [])

  const desktop = typeof window !== 'undefined' ? window.zentraDesktop : undefined

  useEffect(() => {
    if (!desktop) return
    const offState = desktop.onRadioState((payload) => {
      setState(payload)
      setLinked(true)
    })
    // Ask the shell player for its current state (it replies over the same
    // channel); a short delay lets the main window finish mounting first.
    const kickoff = window.setTimeout(() => desktop.pushRadioCommand({ type: 'status' }), 250)
    return () => {
      window.clearTimeout(kickoff)
      offState()
    }
  }, [desktop])

  const station = stationById(state?.stationId ?? prefs.stationId)
  const playing = state?.playing ?? false

  const line = useMemo(() => {
    if (state?.loading) return 'در حال دریافت…'
    const trackLine = describeTrack(state?.track ?? undefined)
    if (trackLine) return trackLine
    if (playing) return 'پخش زندهٔ ایستگاه در جریان است'
    return `${station.genre} · پخش ۲۴ ساعته`
  }, [playing, state?.loading, state?.track, station.genre])

  const send = (command: RadioCommand) => desktop?.pushRadioCommand(command)
  const cycle = (step: 1 | -1) => {
    const index = RADIO_STATIONS.findIndex((item) => item.id === station.id)
    const next = RADIO_STATIONS[(index + step + RADIO_STATIONS.length) % RADIO_STATIONS.length]
    send({ type: 'play', stationId: next.id })
  }

  return (
    <div className="ro-root" dir="rtl">
      <span className="rp-art ro-art" aria-hidden="true">{station.mark}</span>
      <span className="ro-copy">
        <b>{station.title}</b>
        <small>{desktop ? line : 'پنجرهٔ شناور فقط در نسخهٔ دسکتاپ در دسترس است.'}</small>
      </span>
      {desktop && linked && (
        <span className="ro-controls">
          <button className="rp-skip" aria-label="ایستگاه قبلی" onClick={() => cycle(-1)}>
            <SkipBack size={15} aria-hidden="true" />
          </button>
          <button
            className="rp-play"
            aria-label={playing ? 'توقف پخش' : 'پخش رادیو'}
            aria-pressed={playing}
            onClick={() => send({ type: 'toggle' })}
          >
            {playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
          </button>
          <button className="rp-skip" aria-label="ایستگاه بعدی" onClick={() => cycle(1)}>
            <SkipForward size={15} aria-hidden="true" />
          </button>
        </span>
      )}
      {desktop && (
        <button className="ro-close" aria-label="بستن پنجرهٔ شناور" onClick={() => desktop.closeOverlay()}>
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
