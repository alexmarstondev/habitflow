import { useEffect, useState } from 'react'
import {
  Coffee,
  Cpu,
  Moon,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Sun,
  Target,
  Volume2,
  VolumeX,
  Waves,
  type LucideIcon,
} from 'lucide-react'
import {
  RADIO_CATEGORIES,
  RADIO_STATE_EVENT,
  RADIO_STATIONS,
  emitRadioCommand,
  loadRadioPrefs,
  stationById,
  stationsInCategory,
  trackAt,
  type RadioCategoryId,
  type RadioStateEventDetail,
  type RadioStation,
} from '../../lib/radio'
import { toDigits } from '../../lib/format'
import { Slider } from '../ui/Slider'
import { StationArt } from './StationArt'
import './radio.css'

const CATEGORY_ICONS: Record<RadioCategoryId, LucideIcon> = {
  lofi: Moon,
  focus: Target,
  ambient: Waves,
  electronic: Cpu,
  jazz: Coffee,
  relax: Sun,
}

/** m:ss with Latin digits — one direction-neutral clock string. */
function clock(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

/**
 * The Audio Studio's radio half — category navigation over the bundled
 * stations, rich station cards with their own artwork, and the Now Playing
 * dock. This is only the face: the shared <audio> element and station/track
 * switching stay with the root RadioPlayer, driven through the same
 * command/state events the bottom bar and desktop overlay use, so playback
 * keeps running if you leave the page.
 *
 * The ambience/noise mixer is a separate block (FocusPage): radio selection
 * and ambient sound controls never share a control or a volume.
 */
export function RadioSection() {
  const [state, setState] = useState<RadioStateEventDetail | null>(null)
  const [prefs] = useState(() => loadRadioPrefs())
  const fallbackStation = stationById(prefs.stationId)
  const station = state?.stationId ? stationById(state.stationId) : fallbackStation
  // Browsing a category is a view choice, valid until the playing station
  // changes elsewhere (bottom bar, overlay, media keys): then the studio
  // follows that station's own category again. No effect needed to reset it.
  const [picked, setPicked] = useState<{ stationId: string; category: RadioCategoryId } | null>(null)
  const stateStationId = station.id
  const category = picked && picked.stationId === stateStationId ? picked.category : station.category
  const setCategory = (next: RadioCategoryId) => setPicked({ stationId: stateStationId, category: next })

  useEffect(() => {
    const onState = (event: Event) => setState((event as CustomEvent<RadioStateEventDetail>).detail)
    window.addEventListener(RADIO_STATE_EVENT, onState)
    emitRadioCommand({ type: 'status' })
    return () => window.removeEventListener(RADIO_STATE_EVENT, onState)
  }, [])

  const playing = state?.playing ?? false
  const loading = state?.loading ?? false
  const error = state?.error ?? null
  const track = state?.track ?? trackAt(station, 0)
  const trackIndex = state?.trackIndex ?? (
    track ? Math.max(0, station.tracks.findIndex((item) => item.title === track.title)) : 0
  )
  const volume = state?.volume ?? prefs.volume
  const muted = state?.muted ?? prefs.muted
  const time = state?.time ?? 0
  const duration = state?.duration ?? 0
  const progress = duration > 0 ? Math.min(100, Math.max(0, (time / duration) * 100)) : 0
  const cards = stationsInCategory(category)

  const onCard = (item: RadioStation) => {
    if (item.id === station.id) emitRadioCommand({ type: 'toggle' })
    else emitRadioCommand({ type: 'play', stationId: item.id })
  }

  return (
    <section className="audio-radio" aria-label="رادیوی زنترا">
      <header className="ar-head">
        <span className="ar-head-icon" aria-hidden="true">
          <Radio size={16} />
        </span>
        <span className="ar-head-copy">
          <b>رادیوی زنترا</b>
          <small>ایستگاه‌های دسته‌بندی‌شده برای تمرکز، مطالعه و استراحت</small>
        </span>
        <span className="ar-count">{toDigits(RADIO_STATIONS.length)} ایستگاه</span>
      </header>

      <div className="ar-cats" role="group" aria-label="دسته‌بندی‌های رادیو">
        {RADIO_CATEGORIES.map((item) => {
          const Icon = CATEGORY_ICONS[item.id]
          const active = item.id === category
          return (
            <button
              key={item.id}
              type="button"
              className={`ar-cat${active ? ' active' : ''}`}
              aria-pressed={active}
              onClick={() => setCategory(item.id)}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{item.title}</span>
            </button>
          )
        })}
      </div>

      <div className="ar-stations" role="group" aria-label="ایستگاه‌های دسته">
        {cards.map((item) => {
          const isCurrent = item.id === station.id
          const isPlaying = isCurrent && playing
          return (
            <button
              key={item.id}
              type="button"
              className={`ar-card${isCurrent ? ' active' : ''}${isPlaying ? ' is-playing' : ''}`}
              aria-pressed={isCurrent}
              onClick={() => onCard(item)}
            >
              <span className="ar-card-art">
                <StationArt id={item.art} />
                <span className="ar-card-shade" aria-hidden="true" />
                <span className="ar-card-play" aria-hidden="true">
                  {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                </span>
                {isPlaying && (
                  <span className="ar-eq" aria-hidden="true">
                    <i /><i /><i /><i />
                  </span>
                )}
              </span>
              <span className="ar-card-body">
                <span className="ar-card-top">
                  <b>{item.title}</b>
                  <span className="ar-genre">{item.genre}</span>
                </span>
                <em>{item.description}</em>
                <span className="ar-card-meta">
                  <span className="ar-card-count">{toDigits(item.tracks.length)} قطعه</span>
                  <span className="ar-card-tracks">
                    {item.tracks.map((entry) => entry.title).join(' · ')}
                  </span>
                </span>
              </span>
            </button>
          )
        })}
      </div>

      <div className={`ar-now${playing ? ' is-playing' : ''}`} role="group" aria-label="در حال پخش رادیو">
        <div className="ar-now-cover">
          <StationArt id={station.art} />
          {playing && (
            <span className="ar-eq ar-now-eq" aria-hidden="true">
              <i /><i /><i /><i />
            </span>
          )}
        </div>

        <div className="ar-now-body">
          <div className="ar-now-top">
            <span className="ar-now-station">
              <b>{station.title}</b>
              <em>{station.genre}</em>
            </span>
            <span className={`ar-now-state${playing ? ' on' : ''}${error ? ' err' : ''}`}>
              {error ? 'خطا' : loading && playing ? 'در حال دریافت…' : playing ? 'در حال پخش' : 'متوقف'}
            </span>
          </div>
          <strong className="ar-now-track">{track ? track.title : 'قطعه‌ای در صف نیست'}</strong>
          <small
            className={error ? 'ar-now-error' : undefined}
            role={error ? 'status' : undefined}
          >
            {error ?? `${track ? track.artist : 'Kevin MacLeod'} — پخش آفلاین و بدون اینترنت`}
          </small>
          <div className="ar-progress" aria-hidden="true">
            <i style={{ width: `${progress}%` }} />
          </div>
          <div className="ar-now-times" dir="ltr">
            <span>{clock(time)}</span>
            <span>{clock(duration)}</span>
          </div>
        </div>

        <div className="ar-now-side">
          <div className="ar-now-controls" role="group" aria-label="کنترل‌های پخش رادیو">
            <button
              type="button"
              className="ar-ctl"
              aria-label="قطعهٔ قبلی"
              onClick={() => emitRadioCommand({ type: 'skip-track', step: -1 })}
            >
              <SkipBack size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ar-now-play"
              aria-label={playing ? 'توقف پخش رادیو' : 'پخش رادیو'}
              aria-pressed={playing}
              onClick={() => emitRadioCommand(playing ? { type: 'pause' } : { type: 'play', stationId: station.id })}
            >
              {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="ar-ctl"
              aria-label="قطعهٔ بعدی"
              onClick={() => emitRadioCommand({ type: 'skip-track', step: 1 })}
            >
              <SkipForward size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="ar-volume">
            <button
              type="button"
              className={`ar-mute${muted ? ' on' : ''}`}
              aria-label={muted ? 'روشن کردن صدای رادیو' : 'بی‌صدا کردن صدای رادیو'}
              aria-pressed={muted}
              onClick={() => emitRadioCommand({ type: 'mute' })}
            >
              {muted || volume === 0 ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
            </button>
            <Slider
              className="ar-volume-slider"
              label="بلندی صدای رادیو"
              value={muted ? 0 : volume}
              min={0}
              max={1}
              step={0.01}
              onChange={(value) => emitRadioCommand({ type: 'volume', volume: value })}
            />
          </div>
        </div>

        <div className="ar-queue" role="group" aria-label="قطعه‌های این ایستگاه">
          {station.tracks.map((item, index) => {
            const current = index === Math.max(0, Math.min(station.tracks.length - 1, trackIndex))
            return (
              <button
                key={item.src}
                type="button"
                className={`ar-queue-item${current ? ' active' : ''}`}
                aria-pressed={current}
                onClick={() => emitRadioCommand({ type: 'play-track', stationId: station.id, index })}
              >
                <span className="ar-queue-num" aria-hidden="true">{toDigits(index + 1)}</span>
                <span className="ar-queue-name" dir="ltr">{item.title}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* CC BY 4.0 owes the credit where the music is chosen. */}
      <p className="ar-credit">
        <span>موسیقی:</span>{' '}
        <a href="https://incompetech.com" target="_blank" rel="noreferrer">Kevin MacLeod (incompetech.com)</a>
        {' · '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
      </p>
    </section>
  )
}
