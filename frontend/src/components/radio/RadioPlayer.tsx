import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ListMusic, Pause, PictureInPicture2, Play, Radio, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-react'
import {
  RADIO_CATEGORIES,
  RADIO_COMMAND_EVENT,
  RADIO_STATIONS,
  describeTrack,
  emitRadioState,
  loadRadioPrefs,
  saveRadioPrefs,
  stationById,
  stationsInCategory,
  trackAt,
  type RadioCommand,
  type RadioPrefs,
  type RadioStateEventDetail,
} from '../../lib/radio'
import { toDigits } from '../../lib/format'
import { StationArt } from './StationArt'
import './radio.css'

/** True only inside the Electron shell — the bridge is injected by preload. */
const hasDesktopBridge = typeof window !== 'undefined' && Boolean(window.zentraDesktop)

const PLAY_ERROR = 'پخش انجام نشد؛ دوباره تلاش کن یا ایستگاه دیگری را انتخاب کن.'
const clampVolume = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)

/**
 * The radio bar. One shared <audio> element for the whole shell playing the
 * bundled station playlists (see lib/radio.ts), preferences persisted,
 * never autoplays (browser policy) and never hides playback failures —
 * errors surface inline in the bar. When a track ends the next one starts
 * immediately, so a station runs without gaps.
 */
export function RadioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const playingRef = useRef(false)
  const prefsRef = useRef<RadioPrefs | null>(null)
  const errorRef = useRef<string | null>(null)
  const trackIndexRef = useRef(0)

  const [prefs, setPrefs] = useState<RadioPrefs>(() => loadRadioPrefs())
  const [playing, setPlaying] = useState(false)
  /** Position inside the current station's playlist. */
  const [trackIndex, setTrackIndex] = useState(0)
  const [trackLoading, setTrackLoading] = useState(false)
  const [error, setErrorState] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  if (prefsRef.current === null) prefsRef.current = prefs

  const station = stationById(prefs.stationId)
  // The index can trail one render behind a station switch — wrap, never miss.
  const track = trackAt(station, trackIndex)

  const setError = useCallback((value: string | null) => {
    errorRef.current = value
    setErrorState(value)
  }, [])

  const setIndex = useCallback((value: number) => {
    trackIndexRef.current = value
    setTrackIndex(value)
  }, [])

  const persist = useCallback((next: RadioPrefs) => {
    prefsRef.current = next
    setPrefs(next)
    saveRadioPrefs(next)
  }, [])

  const pushDesktop = useCallback((detail: RadioStateEventDetail) => {
    // Desktop shell: mirror the same payload to the always-on-top overlay
    // window (no-op on the web — the bridge only exists inside Electron).
    window.zentraDesktop?.pushRadioState({
      stationId: detail.stationId,
      playing: detail.playing,
      track: detail.track,
      loading: detail.loading,
    })
  }, [])

  // Keep the imperative <audio> element honest with the React state.
  useEffect(() => {
    playingRef.current = playing
  }, [playing])

  // The bar is dismissible. The shell reserves its height through --rp-bar-h
  // (sidebar height, mobile FAB clearance), so the hidden state has to reach
  // the document root or both would keep a 66px ghost strip.
  useEffect(() => {
    document.documentElement.dataset.rpHidden = prefs.hidden ? 'true' : 'false'
    return () => { delete document.documentElement.dataset.rpHidden }
  }, [prefs.hidden])

  /** Load `station:track` into the element if it is not already there, play. */
  const playIndex = useCallback(
    async (stationId: string, index: number) => {
      const audio = audioRef.current
      if (!audio) return
      const target = stationById(stationId)
      const count = target.tracks.length
      if (count === 0) return
      const wrapped = ((index % count) + count) % count
      const next = trackAt(target, wrapped)
      if (!next) return
      setIndex(wrapped)
      const key = `${stationId}:${wrapped}`
      if (audio.dataset.key !== key) {
        audio.dataset.key = key
        audio.src = next.src
        setTime(0)
        setDuration(0)
      }
      setTrackLoading(true)
      try {
        setError(null)
        await audio.play()
        setError(null)
        setPlaying(true)
        setTrackLoading(false)
        playingRef.current = true
      } catch {
        // Autoplay-policy block or an unreadable file — say it, don't swallow it.
        setPlaying(false)
        setTrackLoading(false)
        playingRef.current = false
        setError(PLAY_ERROR)
      }
    },
    [setError, setIndex],
  )

  const startPlayback = useCallback(
    (targetId?: string, indexOverride?: number) => {
      const current = prefsRef.current ?? prefs
      const id = targetId ?? current.stationId
      const count = stationById(id).tracks.length
      if (count === 0) return Promise.resolve()
      const isOther = id !== current.stationId
      const requested = indexOverride ?? (isOther ? 0 : trackIndexRef.current)
      const wrapped = ((requested % count) + count) % count
      // Naming another station adopts it as the preference too — otherwise the
      // Audio Studio and the overlay would play one station while the bar (and
      // the next reload) still believed the old one.
      if (isOther) persist({ ...current, stationId: id })
      return playIndex(id, wrapped)
    },
    [persist, playIndex, prefs],
  )

  const pausePlayback = useCallback(() => {
    audioRef.current?.pause()
    setPlaying(false)
    playingRef.current = false
  }, [])

  const selectStation = useCallback(
    (id: string) => {
      const current = prefsRef.current ?? prefs
      const wasPlaying = playingRef.current
      persist({ ...current, stationId: id })
      setPanelOpen(false)
      if (wasPlaying) void playIndex(id, 0)
      else setIndex(0)
    },
    [persist, playIndex, prefs, setIndex],
  )

  const cycleStation = useCallback(
    (step: 1 | -1) => {
      const current = prefsRef.current ?? prefs
      const index = RADIO_STATIONS.findIndex((item) => item.id === current.stationId)
      const next = RADIO_STATIONS[(index + step + RADIO_STATIONS.length) % RADIO_STATIONS.length]
      selectStation(next.id)
    },
    [prefs, selectStation],
  )

  const toggle = useCallback(() => {
    if (playingRef.current) pausePlayback()
    else void startPlayback()
  }, [pausePlayback, startPlayback])

  const skipTrack = useCallback(
    (step: 1 | -1) => {
      const current = prefsRef.current ?? prefs
      const target = stationById(current.stationId)
      const count = target.tracks.length
      if (count === 0) return
      const next = (((trackIndexRef.current + step) % count) + count) % count
      void playIndex(current.stationId, next)
    },
    [playIndex, prefs],
  )

  const playTrack = useCallback(
    (index: number, stationId?: string) => {
      const current = prefsRef.current ?? prefs
      const id = stationId ?? current.stationId
      const target = stationById(id)
      if (target.tracks.length === 0) return
      if (id !== current.stationId) persist({ ...current, stationId: id })
      void playIndex(id, index)
    },
    [persist, playIndex, prefs],
  )

  // Track ended → the next one starts at once; a station never runs dry.
  const onTrackEnded = useCallback(() => {
    const current = prefsRef.current ?? prefs
    const target = stationById(current.stationId)
    if (target.tracks.length === 0) return
    const nextIndex = (trackIndexRef.current + 1) % target.tracks.length
    void playIndex(current.stationId, nextIndex)
  }, [playIndex, prefs])

  const applyVolume = useCallback(
    (value: number) => {
      const current = prefsRef.current ?? prefs
      const volume = clampVolume(value)
      const next = { ...current, volume, muted: volume === 0 ? current.muted : false }
      persist(next)
      const audio = audioRef.current
      if (audio) {
        audio.volume = next.muted ? 0 : next.volume
        audio.muted = next.muted
      }
    },
    [persist, prefs],
  )

  const toggleMute = useCallback(() => {
    const current = prefsRef.current ?? prefs
    const next = { ...current, muted: !current.muted }
    persist(next)
    const audio = audioRef.current
    if (audio) audio.muted = next.muted
    if (audio) audio.volume = next.muted ? 0 : next.volume
  }, [persist, prefs])

  // One command vocabulary for every source: the Audio Studio section (DOM
  // event), the desktop overlay window (IPC) and media keys all end up here.
  const handleCommand = useCallback(
    (command?: RadioCommand | null) => {
      if (!command) return
      if (command.type === 'toggle') toggle()
      else if (command.type === 'pause') pausePlayback()
      else if (command.type === 'play') void startPlayback(command.stationId)
      else if (command.type === 'play-track') playTrack(command.index, command.stationId)
      else if (command.type === 'next') cycleStation(1)
      else if (command.type === 'prev') cycleStation(-1)
      else if (command.type === 'skip-track') skipTrack(command.step)
      else if (command.type === 'volume') applyVolume(command.volume)
      else if (command.type === 'mute') toggleMute()
      else if (command.type === 'status') {
        const current = prefsRef.current ?? prefs
        const audio = audioRef.current
        const detail: RadioStateEventDetail = {
          stationId: current.stationId,
          playing: playingRef.current,
          track: trackAt(stationById(current.stationId), trackIndexRef.current),
          loading: false,
          volume: current.volume,
          muted: current.muted,
          error: errorRef.current,
          trackIndex: trackIndexRef.current,
          time: audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
          duration: audio && Number.isFinite(audio.duration) ? audio.duration : 0,
        }
        emitRadioState(detail)
        pushDesktop(detail)
      }
    },
    [applyVolume, cycleStation, pausePlayback, playTrack, pushDesktop, skipTrack, startPlayback, toggle, toggleMute, prefs],
  )

  // Commands from anywhere else in the app (Audio Studio, overlay, desktop shell).
  useEffect(() => {
    const onCommand = (event: Event) => handleCommand((event as CustomEvent<RadioCommand>).detail)
    window.addEventListener(RADIO_COMMAND_EVENT, onCommand)
    const offDesktop = window.zentraDesktop?.onRadioCommand(handleCommand)
    return () => {
      window.removeEventListener(RADIO_COMMAND_EVENT, onCommand)
      offDesktop?.()
    }
  }, [handleCommand])

  // Broadcast every state change so the Audio Studio and overlay stay in sync.
  // Time updates ride along here (a few per second while playing) so the
  // Now Playing progress line is honest without a second event channel.
  useEffect(() => {
    emitRadioState({
      stationId: prefs.stationId,
      playing,
      track,
      loading: trackLoading,
      volume: prefs.volume,
      muted: prefs.muted,
      error,
      trackIndex,
      time,
      duration,
    })
  }, [prefs.stationId, prefs.volume, prefs.muted, playing, track, trackLoading, error, trackIndex, time, duration])

  useEffect(() => {
    pushDesktop({
      stationId: prefs.stationId,
      playing,
      track,
      loading: trackLoading,
    })
  }, [pushDesktop, prefs.stationId, playing, track, trackLoading])

  // Volume/mute follow the persisted preference from the very first play.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = prefs.muted ? 0 : prefs.volume
    audio.muted = prefs.muted
  }, [prefs.volume, prefs.muted])

  useEffect(() => {
    const audio = audioRef.current
    return () => {
      audio?.pause()
    }
  }, [])

  const onTimeUpdate = (audio: HTMLAudioElement) => {
    setTime(Number.isFinite(audio.currentTime) ? audio.currentTime : 0)
    if (Number.isFinite(audio.duration) && audio.duration > 0) setDuration(audio.duration)
  }

  const trackLine = useMemo(() => {
    if (trackLoading && playing) return 'در حال دریافت…'
    return describeTrack(track ?? undefined) ?? `${station.genre} · پخش ۲۴ ساعته`
  }, [playing, station.genre, track, trackLoading])

  return (
    <>
      <audio
        ref={audioRef}
        preload="none"
        onWaiting={() => setTrackLoading(true)}
        onCanPlay={() => setTrackLoading(false)}
        onPlaying={() => setTrackLoading(false)}
        onTimeUpdate={(event) => onTimeUpdate(event.currentTarget)}
        onDurationChange={(event) => {
          const value = event.currentTarget.duration
          if (Number.isFinite(value) && value > 0) setDuration(value)
        }}
        onEnded={onTrackEnded}
        onError={() => {
          if (!playingRef.current) return
          setPlaying(false)
          playingRef.current = false
          setError(PLAY_ERROR)
        }}
      />
      {panelOpen && (
        <button className="rp-backdrop" aria-label="بستن ایستگاه‌ها" onClick={() => setPanelOpen(false)} />
      )}
      {prefs.hidden ? (
        <button
          className="rp-reopen"
          aria-label="نمایش نوار رادیو"
          onClick={() => { setPanelOpen(false); persist({ ...prefs, hidden: false }) }}
        >
          <Radio size={18} aria-hidden="true" />
        </button>
      ) : (
      <section
        className={`rp-bar${panelOpen ? ' panel-open' : ''}`}
        aria-label="پخش‌کننده رادیوی زنترا"
      >
        <div className={`rp-panel${panelOpen ? ' open' : ''}`} id="rp-stations" aria-hidden={!panelOpen}>
          <div className="rp-panel-head">
            <b>ایستگاه‌ها</b>
            <span>{toDigits(RADIO_STATIONS.length)} ایستگاه · پخش آفلاین</span>
          </div>
          {/* CC BY 4.0 owes the credit where the music is chosen. */}
          <p className="rp-credit">
            <a href="https://incompetech.com" target="_blank" rel="noreferrer">Kevin MacLeod (incompetech.com)</a>
            {' · '}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
          </p>
          <div className="rp-panel-cats">
            {RADIO_CATEGORIES.map((category) => (
              <section key={category.id} className="rp-cat" aria-label={category.title}>
                <h3 className="rp-cat-title">{category.title}</h3>
                <div className="rp-station-grid">
                  {stationsInCategory(category.id).map((item) => (
                    <button
                      key={item.id}
                      className={`rp-station${item.id === prefs.stationId ? ' active' : ''}`}
                      aria-pressed={item.id === prefs.stationId}
                      tabIndex={panelOpen ? 0 : -1}
                      onClick={() => selectStation(item.id)}
                    >
                      <span className="rp-station-art" aria-hidden="true">
                        <StationArt id={item.art} />
                      </span>
                      <span className="rp-station-copy">
                        <b>{item.title}</b>
                        <small>{item.genre}</small>
                        <em>{item.description}</em>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>

        <div className="rp-now">
          <span className="rp-art" aria-hidden="true">
            <StationArt id={station.art} />
          </span>
          <span className="rp-copy">
            <b>{station.title}</b>
            <small className={error ? 'rp-error' : undefined} role={error ? 'status' : undefined}>
              {error ?? trackLine}
            </small>
          </span>
        </div>

        <div className="rp-controls">
          <button className="rp-skip" aria-label="ایستگاه قبلی" onClick={() => cycleStation(-1)}>
            <SkipBack size={16} aria-hidden="true" />
          </button>
          <button
            className="rp-play"
            aria-label={playing ? 'توقف پخش' : 'پخش رادیو'}
            aria-pressed={playing}
            onClick={toggle}
          >
            {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          </button>
          <button className="rp-skip" aria-label="ایستگاه بعدی" onClick={() => cycleStation(1)}>
            <SkipForward size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="rp-extra">
          <label className="rp-volume">
            <span className="sr-only">بلندی صدا</span>
            <button className="rp-skip" aria-label={prefs.muted ? 'روشن کردن صدا' : 'بی‌صدا'} onClick={toggleMute}>
              {prefs.muted || prefs.volume === 0 ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round((prefs.muted ? 0 : prefs.volume) * 100)}
              onChange={(event) => applyVolume(Number(event.target.value) / 100)}
              aria-label="بلندی صدا"
            />
          </label>
          <button
            className="rp-skip rp-stations-btn"
            aria-expanded={panelOpen}
            aria-controls="rp-stations"
            aria-label="فهرست ایستگاه‌ها"
            onClick={() => setPanelOpen((open) => !open)}
          >
            <ListMusic size={15} aria-hidden="true" />
            <span>ایستگاه‌ها</span>
          </button>
          {hasDesktopBridge && (
            <button
              className="rp-skip rp-overlay-btn"
              aria-label="پنجرهٔ شناور رادیو"
              onClick={() => window.zentraDesktop?.toggleOverlay()}
            >
              <PictureInPicture2 size={15} aria-hidden="true" />
            </button>
          )}
          <button
            className="rp-skip rp-hide-btn"
            aria-label="بستن نوار رادیو"
            onClick={() => { setPanelOpen(false); persist({ ...prefs, hidden: true }) }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </section>
      )}
    </>
  )
}
