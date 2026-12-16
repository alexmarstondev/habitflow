/**
 * ZENTRA Radio — bundled stations, no third-party streams.
 *
 * Every track ships with the app (`public/audio/music/`, provenance in that
 * folder's README and in docs/THIRD_PARTY_ASSETS.md): Kevin MacLeod's
 * Incompetech catalogue under CC BY 4.0, trimmed to short excerpts. The old
 * design proxied SomaFM through our backend — their TOS now forbids exactly
 * that (research + decision in docs/RADIO_RESEARCH.md) — so the proxy is gone
 * and playback is a plain <audio> element cycling each station's playlist.
 *
 * Design rules for this module:
 *  - Pure + testable: no DOM access except localStorage through safe guards.
 *  - Never throw on bad storage or bad ids — return safe defaults and let
 *    the UI show an honest state instead of hiding failures.
 */

/** What a track line is made of — also the desktop overlay payload shape. */
export type NowPlayingTrack = { title: string; artist: string }

export type RadioTrack = NowPlayingTrack & {
  /** Bundled file under `public/` — same-origin path, never a remote host. */
  src: string
}

export type RadioStation = {
  /** ASCII id — the persisted preference and the playlist key. */
  id: string
  /** User-facing Persian name. */
  title: string
  /** Persian mood/genre label. */
  genre: string
  /** Persian one-line description. */
  description: string
  /**
   * Station glyph. Typographic marks only — never pictographic emoji,
   * which the UI-invariant suite (rightly) reserves for content, not chrome.
   */
  mark: string
  /** Ordered playlist; playback wraps through it forever. */
  tracks: RadioTrack[]
}

/** One bundled file. Titles stay in their original English. */
const track = (file: string, title: string): RadioTrack => ({
  src: `/audio/music/${file}.mp3`,
  title,
  artist: 'Kevin MacLeod',
})

export const RADIO_STATIONS: RadioStation[] = [
  {
    id: 'relaxed',
    title: 'آرام',
    genre: 'ریلکس',
    mark: '≈',
    description: 'پیانوی برقی و گیتار سبک؛ موسیقی‌ای که حواست را پرت نمی‌کند.',
    tracks: [
      track('airport-lounge', 'Airport Lounge'),
      track('bossa-antigua', 'Bossa Antigua'),
      track('easy-lemon', 'Easy Lemon'),
    ],
  },
  {
    id: 'bright',
    title: 'شاد',
    genre: 'آپ‌بیت',
    mark: '✦',
    description: 'یوکلیلی، زنگوله و ملودی‌های بازیگوش برای روحیهٔ خوب.',
    tracks: [
      track('carefree', 'Carefree'),
      track('life-of-riley', 'Life of Riley'),
      track('sneaky-snitch', 'Sneaky Snitch'),
    ],
  },
  {
    id: 'night',
    title: 'شب',
    genre: 'الکترونیک',
    mark: '☾',
    description: 'سینث‌پاپ، دان‌تیمپو و پدهای تیره؛ برای شب‌های کدنویسی.',
    tracks: [
      track('electrodoodle', 'Electrodoodle'),
      track('rhinoceros', 'Rhinoceros'),
      track('severe-tire-damage', 'Severe Tire Damage'),
      track('blue-sizzle', 'Blue Sizzle'),
    ],
  },
  {
    id: 'dream',
    title: 'رؤیا',
    genre: 'رویایی',
    mark: '✧',
    description: 'پیانوی نرم و هارپِ رؤیایی؛ برای غرق شدن در کار.',
    tracks: [
      track('gymnopedie-no-2', 'Gymnopedie No. 2'),
      track('dreamy-flashback', 'Dreamy Flashback'),
      track('dream-culture', 'Dream Culture'),
    ],
  },
]

// Guard against a broken edit: the default must be one of the stations above.
export const RADIO_DEFAULT_STATION = 'relaxed'

export type RadioPrefs = {
  stationId: string
  /** 0..1 */
  volume: number
  muted: boolean
  /** The bottom bar is dismissible; the floating reopen control restores it. */
  hidden: boolean
}

export const RADIO_STORAGE_KEY = 'zentra_radio_v1'

export const RADIO_STORAGE_DEFAULTS: RadioPrefs = {
  stationId: RADIO_DEFAULT_STATION,
  volume: 0.7,
  muted: false,
  hidden: false,
}

export function stationById(id: string): RadioStation {
  return (
    RADIO_STATIONS.find((station) => station.id === id) ??
    RADIO_STATIONS.find((station) => station.id === RADIO_DEFAULT_STATION)!
  )
}

/**
 * The playlist entry at `index`, wrapped — a stale index (station switched
 * under a paused player, corrupt storage) must never render as "no track".
 */
export function trackAt(station: RadioStation, index: number): RadioTrack | null {
  const count = station.tracks.length
  if (count === 0) return null
  const wrapped = ((index % count) + count) % count
  return station.tracks[wrapped]
}

export function loadRadioPrefs(storage: Pick<Storage, 'getItem'> = window.localStorage): RadioPrefs {
  try {
    const raw = storage.getItem(RADIO_STORAGE_KEY)
    if (!raw) return { ...RADIO_STORAGE_DEFAULTS }
    const parsed = JSON.parse(raw) as Partial<RadioPrefs> | null
    const exists = (value: unknown): value is RadioStation['id'] =>
      typeof value === 'string' && RADIO_STATIONS.some((station) => station.id === value)
    return {
      stationId: exists(parsed?.stationId) ? parsed.stationId : RADIO_STORAGE_DEFAULTS.stationId,
      volume:
        typeof parsed?.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.min(1, Math.max(0, parsed.volume))
          : RADIO_STORAGE_DEFAULTS.volume,
      muted: typeof parsed?.muted === 'boolean' ? parsed.muted : RADIO_STORAGE_DEFAULTS.muted,
      hidden: typeof parsed?.hidden === 'boolean' ? parsed.hidden : RADIO_STORAGE_DEFAULTS.hidden,
    }
  } catch {
    return { ...RADIO_STORAGE_DEFAULTS }
  }
}

export function saveRadioPrefs(
  prefs: RadioPrefs,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  try {
    storage.setItem(RADIO_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    /* private mode / quota — preferences are a nicety, not a requirement */
  }
}

export function describeTrack(track: NowPlayingTrack | undefined): string | null {
  if (!track) return null
  const artist = track.artist.trim()
  const title = track.title.trim()
  if (!title) return null
  return artist ? `${artist} — ${title}` : title
}

/**
 * Cross-component bus: the Focus radio section and the shell player stay in
 * sync without prop-drilling through the route tree. DOM CustomEvents only —
 * works in tests with a jsdom window.
 */
export type RadioStateEventDetail = {
  stationId: string
  playing: boolean
  track: NowPlayingTrack | null
  loading: boolean
}

export const RADIO_STATE_EVENT = 'zentra:radio:state'
export const RADIO_COMMAND_EVENT = 'zentra:radio:command'

export type RadioCommand =
  | { type: 'toggle' }
  | { type: 'play'; stationId?: string }
  | { type: 'pause' }
  | { type: 'next' }
  /** Ask the player to re-broadcast its current state (for late subscribers). */
  | { type: 'status' }

export function emitRadioState(detail: RadioStateEventDetail, target: Window = window): void {
  target.dispatchEvent(new CustomEvent<RadioStateEventDetail>(RADIO_STATE_EVENT, { detail }))
}

export function emitRadioCommand(command: RadioCommand, target: Window = window): void {
  target.dispatchEvent(new CustomEvent<RadioCommand>(RADIO_COMMAND_EVENT, { detail: command }))
}
