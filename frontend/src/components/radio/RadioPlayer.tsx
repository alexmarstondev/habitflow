import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ListMusic, Pause, PictureInPicture2, Play, Radio, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-react'
import {
  RADIO_COMMAND_EVENT,
  RADIO_STATIONS,
  describeTrack,
  emitRadioState,
  loadRadioPrefs,
  saveRadioPrefs,
  stationById,
  trackAt,
  type NowPlayingTrack,
  type RadioCommand,
} from '../../lib/radio'
import './radio.css'

/** True only inside the Electron shell — the bridge is injected by preload. */
const hasDesktopBridge = typeof window !== 'undefined' && Boolean(window.zentraDesktop)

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

  const [prefs, setPrefs] = useState(() => loadRadioPrefs())
  const [playing, setPlaying] = useState(false)
  /** Position inside the current station's playlist. */
  const [trackIndex, setTrackIndex] = useState(0)
  const [trackLoading, setTrackLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)

  const station = stationById(prefs.stationId)
  // The index can trail one render behind a station switch — wrap, never miss.
  const track = trackAt(station, trackIndex)

  const persist = useCallback((next: typeof prefs) => {
    setPrefs(next)
    saveRadioPrefs(next)
  }, [])

  const broadcast = useCallback(
    (playingNow: boolean, current: NowPlayingTrack | null, loading: boolean, stationId: string) => {
      const detail = { stationId, playing: playingNow, track: current, loading }
      emitRadioState(detail)
      // Desktop shell: mirror the same payload to the always-on-top overlay
      // window (no-op on the web — the bridge only exists inside Electron).
      window.zentraDesktop?.pushRadioState(detail)
    },
    [],
  )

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
      const next = trackAt(stationById(stationId), index)
      if (!next) return
      const key = `${stationId}:${index}`
      if (audio.dataset.key !== key) {
        audio.dataset.key = key
        audio.src = next.src
      }
      try {
        await audio.play()
        setError(null)
        setPlaying(true)
        playingRef.current = true
        broadcast(true, next, false, stationId)
      } catch {
        // Autoplay-policy block or an unreadable file — say it, don't swallow it.
        setPlaying(false)
        playingRef.current = false
        setError('پخش انجام نشد؛ دوباره تلاش کن یا ایستگاه دیگری را انتخاب کن.')
        broadcast(false, next, false, stationId)
      }
    },
    [broadcast],
  )

  const startPlayback = useCallback(
    (targetId?: string) => {
      const id = targetId ?? prefs.stationId
      // A command naming another station starts it at track 1; replaying the
      // current one continues from where it stopped.
      const index = targetId && targetId !== prefs.stationId ? 0 : trackIndex
      return playIndex(id, index)
    },
    [playIndex, prefs.stationId, trackIndex],
  )

  const pausePlayback = useCallback(() => {
    audioRef.current?.pause()
    setPlaying(false)
    playingRef.current = false
    broadcast(false, track, false, prefs.stationId)
  }, [broadcast, prefs.stationId, track])

  const selectStation = useCallback(
    (id: string) => {
      const wasPlaying = playingRef.current
      persist({ ...prefs, stationId: id })
      setPanelOpen(false)
      setTrackIndex(0)
      if (wasPlaying) void playIndex(id, 0)
      else broadcast(false, trackAt(stationById(id), 0), false, id)
    },
    [broadcast, persist, prefs, playIndex],
  )

  const cycleStation = useCallback(
    (step: 1 | -1) => {
      const index = RADIO_STATIONS.findIndex((item) => item.id === prefs.stationId)
      const next = RADIO_STATIONS[(index + step + RADIO_STATIONS.length) % RADIO_STATIONS.length]
      selectStation(next.id)
    },
    [prefs.stationId, selectStation],
  )

  const toggle = useCallback(() => {
    if (playingRef.current) pausePlayback()
    else void startPlayback()
  }, [pausePlayback, startPlayback])

  // Track ended → the next one starts at once; a station never runs dry.
  const onTrackEnded = useCallback(() => {
    const current = stationById(prefs.stationId)
    if (current.tracks.length === 0) return
    const nextIndex = (trackIndex + 1) % current.tracks.length
    setTrackIndex(nextIndex)
    void playIndex(prefs.stationId, nextIndex)
  }, [playIndex, prefs.stationId, trackIndex])

  // One command vocabulary for every source: the Focus section (DOM event)
  // and the desktop overlay window (IPC) both end up here.
  const handleCommand = useCallback(
    (command?: RadioCommand | null) => {
      if (!command) return
      if (command.type === 'toggle') toggle()
      else if (command.type === 'pause') pausePlayback()
      else if (command.type === 'play') {
        // Naming another station adopts it as the preference too — otherwise
        // the Focus chips and the overlay would play one station while the
        // bar (and the next reload) still believed the old one.
        if (command.stationId && command.stationId !== prefs.stationId) {
          persist({ ...prefs, stationId: command.stationId })
        }
        void startPlayback(command.stationId)
      }
      else if (command.type === 'next') cycleStation(1)
      else if (command.type === 'status') broadcast(playingRef.current, track, false, prefs.stationId)
    },
    [broadcast, cycleStation, pausePlayback, persist, prefs, startPlayback, toggle, track],
  )

  // Commands from anywhere else in the app (Focus section, overlay, desktop shell).
  useEffect(() => {
    const onCommand = (event: Event) => handleCommand((event as CustomEvent<RadioCommand>).detail)
    window.addEventListener(RADIO_COMMAND_EVENT, onCommand)
    const offDesktop = window.zentraDesktop?.onRadioCommand(handleCommand)
    return () => {
      window.removeEventListener(RADIO_COMMAND_EVENT, onCommand)
      offDesktop?.()
    }
  }, [handleCommand])

  // Broadcast every state change so Focus/overlay cards stay in sync.
  useEffect(() => {
    emitRadioState({ stationId: prefs.stationId, playing, track, loading: trackLoading })
  }, [prefs.stationId, playing, track, trackLoading])

  // Volume/mute follow the persisted preference from the very first play.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = prefs.muted ? 0 : prefs.volume
    audio.muted = prefs.muted
  }, [prefs.volume, prefs.muted])

  // Initial state broadcast so late subscribers can ask-and-receive.
  useEffect(() => {
    broadcast(playingRef.current, track, false, prefs.stationId)
  }, [broadcast, prefs.stationId, track])

  useEffect(() => {
    const audio = audioRef.current
    return () => {
      audio?.pause()
    }
  }, [])

  const onVolume = (value: number) => {
    const next = { ...prefs, volume: value, muted: value === 0 ? prefs.muted : false }
    persist(next)
    if (audioRef.current) {
      audioRef.current.volume = next.muted ? 0 : next.volume
      audioRef.current.muted = next.muted
    }
  }

  const onMute = () => {
    const next = { ...prefs, muted: !prefs.muted }
    persist(next)
    if (audioRef.current) audioRef.current.muted = next.muted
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
        onEnded={onTrackEnded}
        onError={() => {
          if (playingRef.current) setError('پخش انجام نشد؛ دوباره تلاش کن یا ایستگاه دیگری را انتخاب کن.')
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
            <span>۲۴ ساعته، رایگان، بدون وقفه</span>
          </div>
          {/* CC BY 4.0 owes the credit where the music is chosen. */}
          <p className="rp-credit">
            <a href="https://incompetech.com" target="_blank" rel="noreferrer">Kevin MacLeod (incompetech.com)</a>
            {' · '}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
          </p>
          <div className="rp-station-grid">
            {RADIO_STATIONS.map((item) => (
              <button
                key={item.id}
                className={`rp-station${item.id === prefs.stationId ? ' active' : ''}`}
                aria-pressed={item.id === prefs.stationId}
                tabIndex={panelOpen ? 0 : -1}
                onClick={() => selectStation(item.id)}
              >
                <span className="rp-station-art" aria-hidden="true">
                  {item.mark}
                </span>
                <span className="rp-station-copy">
                  <b>{item.title}</b>
                  <small>{item.genre}</small>
                  <em>{item.description}</em>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rp-now">
          <span className="rp-art" aria-hidden="true">
            {station.mark}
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
            <button className="rp-skip" aria-label={prefs.muted ? 'روشن کردن صدا' : 'بی‌صدا'} onClick={onMute}>
              {prefs.muted || prefs.volume === 0 ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round((prefs.muted ? 0 : prefs.volume) * 100)}
              onChange={(event) => onVolume(Number(event.target.value) / 100)}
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
