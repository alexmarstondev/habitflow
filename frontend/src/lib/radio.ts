/**
 * ZENTRA Radio — bundled stations, no third-party streams.
 *
 * Every track ships with the app (`public/audio/music/`, provenance in that
 * folder's README and in docs/THIRD_PARTY_ASSETS.md): Kevin MacLeod's
 * Incompetech catalogue under CC BY 4.0, trimmed to short excerpts. The old
 * design proxied SomaFM through our backend — their TOS now forbids exactly
 * that (research + decision in docs/RADIO_RESEARCH.md) — so the proxy is gone
 * and playback is a plain <audio> element cycling each station's playlist.
 * Lofi Girl is not licensed for in-app use either (same research file), so
 * the Lo-fi stations below are curated from the licensed catalogue instead.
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

/** The six listening categories the Audio Studio navigates by. */
export type RadioCategoryId = 'lofi' | 'focus' | 'ambient' | 'electronic' | 'jazz' | 'relax'

export type RadioCategory = {
  id: RadioCategoryId
  /** User-facing Persian category name. */
  title: string
}

export const RADIO_CATEGORIES: RadioCategory[] = [
  { id: 'lofi', title: 'لو-فای' },
  { id: 'focus', title: 'تمرکز عمیق' },
  { id: 'ambient', title: 'امبینت' },
  { id: 'electronic', title: 'الکترونیک' },
  { id: 'jazz', title: 'جاز' },
  { id: 'relax', title: 'آرامش' },
]

export type RadioStation = {
  /** ASCII id — the persisted preference and the playlist key. */
  id: string
  /** Listening category — grouping for the Audio Studio navigation. */
  category: RadioCategoryId
  /**
   * Artwork scene key (see components/radio/StationArt.tsx). Kept separate
   * from `id` so the card, the Now Playing row and the bottom bar all draw the
   * same identity without importing the station module there.
   */
  art: string
  /** User-facing Persian name. */
  title: string
  /** Persian mood/genre label. */
  genre: string
  /** Persian one-line description. */
  description: string
  /**
   * Typographic fallback mark — never pictographic emoji, which the
   * UI-invariant suite (rightly) reserves for content, not chrome.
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

/**
 * Twelve curated stations, two per category. Every station is built from
 * tracks whose actual feel/instrumentation (Incompetech catalogue metadata)
 * matches the label — no station is padded to inflate the count.
 */
export const RADIO_STATIONS: RadioStation[] = [
  {
    id: 'lofistudy',
    category: 'lofi',
    art: 'lofi-study',
    title: 'لو-فای مطالعه',
    genre: 'لو-فای · ۱۰۰ بیت',
    mark: '◐',
    description: 'بیت‌های گرم و آرام برای خواندن، نوشتن و مرور.',
    tracks: [
      track('chill-wave', 'Chill Wave'),
      track('late-night-radio', 'Late Night Radio'),
      track('dream-catcher', 'Dream Catcher'),
    ],
  },
  {
    id: 'lofinight',
    category: 'lofi',
    art: 'lofi-night',
    title: 'شب‌های لو-فای',
    genre: 'چیل‌اوت شبانه',
    mark: '☾',
    description: 'سینث‌های خواب‌آلود و ریتم کند برای شب‌های دیروقت.',
    tracks: [
      track('soporific', 'Soporific'),
      track('limit-70', 'Limit 70'),
      track('hypnothis', 'Hypnothis'),
    ],
  },
  {
    id: 'deepfocus',
    category: 'focus',
    art: 'deep-focus',
    title: 'تمرکز عمیق',
    genre: 'الکترونیک بی‌کلام',
    mark: '◎',
    description: 'پدهای آرام و ریتم ثابت؛ حواس‌پرتی را خاموش می‌کند.',
    tracks: [
      track('deliberate-thought', 'Deliberate Thought'),
      track('immersed', 'Immersed'),
      track('floating-cities', 'Floating Cities'),
    ],
  },
  {
    id: 'studypiano',
    category: 'focus',
    art: 'study-piano',
    title: 'پیانوی مطالعه',
    genre: 'پیانوی تنها',
    mark: '♩',
    description: 'پیانوی بی‌شتاب برای ساعت‌های طولانی مطالعه.',
    tracks: [
      track('meditation-impromptu-01', 'Meditation Impromptu 01'),
      track('gymnopedie-no-2', 'Gymnopedie No. 2'),
      track('gymnopedie-no-1', 'Gymnopedie No. 1'),
    ],
  },
  {
    id: 'ambientdrift',
    category: 'ambient',
    art: 'ambient-drift',
    title: 'شناوری در فضا',
    genre: 'امبینت فضایی',
    mark: '≋',
    description: 'پدهای کشیده و بی‌وزن؛ مثل شناور بودن در مدار.',
    tracks: [
      track('jellyfish-in-space', 'Jellyfish in Space'),
      track('soaring', 'Soaring'),
      track('infinite-perspective', 'Infinite Perspective'),
    ],
  },
  {
    id: 'ambientdream',
    category: 'ambient',
    art: 'ambient-dream',
    title: 'رؤیای امبینت',
    genre: 'امبینت رؤیایی',
    mark: '✧',
    description: 'لایه‌های نرم و هارپ برای غرق شدن در رؤیا.',
    tracks: [
      track('dreamy-flashback', 'Dreamy Flashback'),
      track('silver-blue-light', 'Silver Blue Light'),
      track('numinous-shine', 'Numinous Shine'),
    ],
  },
  {
    id: 'electroenergy',
    category: 'electronic',
    art: 'electro-energy',
    title: 'الکترونیک پرانرژی',
    genre: 'سینث‌پاپ · پرانرژی',
    mark: '⌁',
    description: 'سینث‌های تند و ریتم‌های پرانرژی برای کدنویسی شبانه.',
    tracks: [
      track('electrodoodle', 'Electrodoodle'),
      track('neon-laser-horizon', 'Neon Laser Horizon'),
      track('digital-lemonade', 'Digital Lemonade'),
      track('laser-groove', 'Laser Groove'),
    ],
  },
  {
    id: 'synthnight',
    category: 'electronic',
    art: 'synth-night',
    title: 'سینت‌ویو شب',
    genre: 'سایبر و سینت‌ویو',
    mark: '▲',
    description: 'باس‌لاین‌های تیره و پدهای نئونی با حال‌وهوای دههٔ هشتاد.',
    tracks: [
      track('rhinoceros', 'Rhinoceros'),
      track('severe-tire-damage', 'Severe Tire Damage'),
      track('blue-sizzle', 'Blue Sizzle'),
    ],
  },
  {
    id: 'jazzlounge',
    category: 'jazz',
    art: 'jazz-lounge',
    title: 'لانژ جاز',
    genre: 'جاز نرم · کافه',
    mark: '✦',
    description: 'پیانوی لانژ، ویبرافون و بوسانووا؛ موسیقی‌ای که حواست را پرت نمی‌کند.',
    tracks: [
      track('airport-lounge', 'Airport Lounge'),
      track('bossa-antigua', 'Bossa Antigua'),
      track('easy-lemon', 'Easy Lemon'),
    ],
  },
  {
    id: 'jazzafterhours',
    category: 'jazz',
    art: 'jazz-after-hours',
    title: 'جاز بعد از کار',
    genre: 'جاز شبانه',
    mark: '♫',
    description: 'ساکسوفون و پیانوی بارِ دیروقت برای شب‌های آرام.',
    tracks: [
      track('night-in-venice', 'Night in Venice'),
      track('jazz-brunch', 'Jazz Brunch'),
      track('cool-vibes', 'Cool Vibes'),
    ],
  },
  {
    id: 'relaxmorning',
    category: 'relax',
    art: 'relax-morning',
    title: 'صبح روشن',
    genre: 'آکوستیک · شاد',
    mark: '☀',
    description: 'گیتار، یوکلیلی و ملودی‌های بازیگوش برای شروع سرحال روز.',
    tracks: [
      track('carefree', 'Carefree'),
      track('life-of-riley', 'Life of Riley'),
      track('sneaky-snitch', 'Sneaky Snitch'),
    ],
  },
  {
    id: 'relaxevening',
    category: 'relax',
    art: 'relax-evening',
    title: 'غروب آرام',
    genre: 'پیانو و امواج',
    mark: '☽',
    description: 'ملودی‌های نرم پایان روز برای رها کردن ذهن.',
    tracks: [
      track('dream-culture', 'Dream Culture'),
      track('sincerely', 'Sincerely'),
      track('enchanted-journey', 'Enchanted Journey'),
    ],
  },
]

// Guard against a broken edit: the default must be one of the stations above.
export const RADIO_DEFAULT_STATION = 'lofistudy'

/** Stations inside a category, in registry order. */
export function stationsInCategory(category: RadioCategoryId): RadioStation[] {
  return RADIO_STATIONS.filter((station) => station.category === category)
}

/** The category label for an id (falls back to the raw id). */
export function categoryTitle(category: RadioCategoryId): string {
  return RADIO_CATEGORIES.find((item) => item.id === category)?.title ?? category
}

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
  /** Radio's own volume (0..1) — independent from the ambience volume. */
  volume?: number
  muted?: boolean
  /** Playback failure message, when the bar has one to show. */
  error?: string | null
  /** Position inside the station's playlist (wrapped, 0-based). */
  trackIndex?: number
  /** Seconds into the current track and the track's full length. */
  time?: number
  duration?: number
}

export const RADIO_STATE_EVENT = 'zentra:radio:state'
export const RADIO_COMMAND_EVENT = 'zentra:radio:command'

export type RadioCommand =
  | { type: 'toggle' }
  | { type: 'play'; stationId?: string }
  | { type: 'pause' }
  /** Move to the next station (bottom bar / overlay). */
  | { type: 'next' }
  /** Move to the previous station. */
  | { type: 'prev' }
  /** Advance inside the current station's playlist. */
  | { type: 'skip-track'; step: 1 | -1 }
  /** Jump to a specific track in a station's playlist. */
  | { type: 'play-track'; stationId?: string; index: number }
  /** Radio volume only — never touches the ambience soundscape. */
  | { type: 'volume'; volume: number }
  | { type: 'mute' }
  /** Ask the player to re-broadcast its current state (for late subscribers). */
  | { type: 'status' }

export function emitRadioState(detail: RadioStateEventDetail, target: Window = window): void {
  target.dispatchEvent(new CustomEvent<RadioStateEventDetail>(RADIO_STATE_EVENT, { detail }))
}

export function emitRadioCommand(command: RadioCommand, target: Window = window): void {
  target.dispatchEvent(new CustomEvent<RadioCommand>(RADIO_COMMAND_EVENT, { detail: command }))
}
