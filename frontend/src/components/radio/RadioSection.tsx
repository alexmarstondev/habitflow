import { useEffect, useState } from 'react'
import { ListMusic, Pause, Play, SkipForward } from 'lucide-react'
import {
  RADIO_STATIONS,
  RADIO_STATE_EVENT,
  describeTrack,
  emitRadioCommand,
  loadRadioPrefs,
  stationById,
  type RadioStateEventDetail,
} from '../../lib/radio'

/**
 * The 24/7 radios, living inside Focus › محیط صوتی — the one place in the app
 * where you go to choose what to listen to while you work. This is only the
 * face: the shared <audio> element and station switching stay with the root
 * RadioPlayer, driven through the same command/state events the Home card and
 * the desktop overlay use, so playback keeps running if you leave the page.
 */
export function RadioSection() {
  const [prefs] = useState(() => loadRadioPrefs())
  const [state, setState] = useState<RadioStateEventDetail | null>(null)

  useEffect(() => {
    const onState = (event: Event) => setState((event as CustomEvent<RadioStateEventDetail>).detail)
    window.addEventListener(RADIO_STATE_EVENT, onState)
    emitRadioCommand({ type: 'status' })
    return () => window.removeEventListener(RADIO_STATE_EVENT, onState)
  }, [])

  const station = stationById(state?.stationId ?? prefs.stationId)
  const playing = state?.playing ?? false
  const trackLine = state?.track ? describeTrack(state.track) : null
  const line = trackLine ?? (playing ? 'پخش زندهٔ ایستگاه در جریان است' : `${station.genre} · پخش ۲۴ ساعته`)

  return (
    <section className="fs-radio" aria-label="رادیوی زنترا">
      <div className="fs-radio-head">
        <ListMusic size={15} aria-hidden="true" />
        <b>رادیوی ۲۴ ساعته</b>
        <span className="fs-radio-live" aria-hidden="true"><i />زنده</span>
      </div>
      <div className="fs-radio-stations" role="radiogroup" aria-label="ایستگاه‌های رادیو">
        {RADIO_STATIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={item.id === station.id}
            className={`fs-radio-chip${item.id === station.id ? ' active' : ''}`}
            title={item.description}
            onClick={() => emitRadioCommand({ type: 'play', stationId: item.id })}
          >
            <span className="fs-radio-mark" aria-hidden="true">{item.mark}</span>
            {item.title}
          </button>
        ))}
      </div>
      <div className="fs-radio-bar">
        <button
          type="button"
          className="rp-play"
          aria-label={playing ? 'توقف پخش رادیو' : 'پخش رادیوی ۲۴ ساعته'}
          aria-pressed={playing}
          onClick={() => emitRadioCommand({ type: 'toggle' })}
        >
          {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        </button>
        <span className="fs-radio-copy">
          <b>{station.title}</b>
          <small>{state?.loading ? 'در حال دریافت…' : line}</small>
        </span>
        <button
          type="button"
          className="rp-skip"
          aria-label="ایستگاه بعدی"
          onClick={() => emitRadioCommand({ type: 'next' })}
        >
          <SkipForward size={15} aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}
