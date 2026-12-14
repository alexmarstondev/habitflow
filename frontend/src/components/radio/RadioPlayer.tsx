import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ListMusic, Pause, PictureInPicture2, Play, Radio, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-react'
import {
  RADIO_COMMAND_EVENT,
  RADIO_STATIONS,
  describeTrack,
  emitRadioState,
  fetchNowPlaying,
  loadRadioPrefs,
  saveRadioPrefs,
  stationById,
  streamUrl,
  type NowPlayingTrack,
  type RadioCommand,
} from '../../lib/radio'
import './radio.css'

const NOW_PLAYING_POLL_MS = 60_000

/** True only inside the Electron shell — the bridge is injected by preload. */
const hasDesktopBridge = typeof window !== 'undefined' && Boolean(window.zentraDesktop)

/**
 * The 24/7 radio bar. One shared <audio> element for the whole shell,
 * preferences persisted, now-playing polled from the station's public JSON.
 * Never autoplays (browser policy) and never hides playback failures —
 * errors surface inline in the bar.
 */
export function RadioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const playingRef = useRef(false)

  const [prefs, setPrefs] = useState(() => loadRadioPrefs())
  const [playing, setPlaying] = useState(false)
  const [track, setTrack] = useState<NowPlayingTrack | null>(null)
  const [trackLoading, setTrackLoading] = useState(false)
  const [trackUnavailable, setTrackUnavailable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)

  const station = stationById(prefs.stationId)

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

  const loadNowPlaying = useCallback(async (stationId: string) => {
    setTrackLoading(true)
    const now = await fetchNowPlaying(stationId)
    setTrackLoading(false)
    if (now) {
      setTrack(now.tracks[0] ?? null)
      setTrackUnavailable(false)
    } else {
      setTrack(null)
      setTrackUnavailable(true)
    }
  }, [])

  const startPlayback = useCallback(
    async (targetId?: string) => {
      const audio = audioRef.current
      if (!audio) return
      const id = targetId ?? prefs.stationId
      if (audio.dataset.station !== id) {
        audio.dataset.station = id
        audio.src = streamUrl(id)
      }
      try {
        await audio.play()
        setError(null)
        setPlaying(true)
        playingRef.current = true
        broadcast(true, track, false, id)
        void loadNowPlaying(id)
      } catch {
        // Autoplay-policy block or a dead stream — say it, don't swallow it.
        setPlaying(false)
        playingRef.current = false
        setError('پخش انجام نشد؛ دوباره تلاش کن یا ایستگاه دیگری را انتخاب کن.')
        broadcast(false, track, false, id)
      }
    },
    [broadcast, loadNowPlaying, prefs.stationId, track],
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
      const next = { ...prefs, stationId: id }
      persist(next)
      setPanelOpen(false)
      setTrack(null)
      setTrackUnavailable(false)
      if (wasPlaying) void startPlayback(id)
      else broadcast(false, null, false, id)
    },
    [broadcast, persist, prefs, startPlayback],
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

  // One command vocabulary for every source: the Home card (DOM event) and
  // the desktop overlay window (IPC) both end up here.
  const handleCommand = useCallback(
    (command?: RadioCommand | null) => {
      if (!command) return
      if (command.type === 'toggle') toggle()
      else if (command.type === 'pause') pausePlayback()
      else if (command.type === 'play') void startPlayback(command.stationId)
      else if (command.type === 'next') cycleStation(1)
      else if (command.type === 'status') broadcast(playingRef.current, track, false, prefs.stationId)
    },
    [broadcast, cycleStation, pausePlayback, prefs.stationId, startPlayback, toggle, track],
  )

  // Commands from anywhere else in the app (Home card, overlay, desktop shell).
  useEffect(() => {
    const onCommand = (event: Event) => handleCommand((event as CustomEvent<RadioCommand>).detail)
    window.addEventListener(RADIO_COMMAND_EVENT, onCommand)
    const offDesktop = window.zentraDesktop?.onRadioCommand(handleCommand)
    return () => {
      window.removeEventListener(RADIO_COMMAND_EVENT, onCommand)
      offDesktop?.()
    }
  }, [handleCommand])

  // Now-playing ticker: only while audio is actually running.
  useEffect(() => {
    if (!playing) return
    const kickoff = window.setTimeout(() => { void loadNowPlaying(prefs.stationId) }, 0)
    const timer = window.setInterval(() => { void loadNowPlaying(prefs.stationId) }, NOW_PLAYING_POLL_MS)
    return () => {
      window.clearTimeout(kickoff)
      window.clearInterval(timer)
    }
  }, [playing, prefs.stationId, loadNowPlaying])

  // Broadcast every state change so Home/overlay cards stay in sync.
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
    broadcast(playingRef.current, null, false, prefs.stationId)
  }, [broadcast, prefs.stationId])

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
    const line = describeTrack(track ?? undefined)
    if (line) return line
    if (trackUnavailable && playing) return 'پخش زندهٔ ایستگاه در جریان است'
    return `${station.genre} · پخش ۲۴ ساعته`
  }, [playing, station.genre, track, trackLoading, trackUnavailable])

  return (
    <>
      <audio
        ref={audioRef}
        preload="none"
        onEnded={() => { setPlaying(false); playingRef.current = false }}
        onError={() => {
          if (playingRef.current) setError('ارتباط با ایستگاه قطع شد؛ بعداً دوباره تلاش کن.')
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
