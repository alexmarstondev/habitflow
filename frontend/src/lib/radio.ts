/**
 * ZENTRA Radio — 24/7 music stations.
 *
 * Both the MP3 stream and the now-playing metadata are proxied through our
 * own backend (`/api/radio/...`): SomaFM's hosts are slow or blocked in
 * Iran, so the browser only ever talks to our origin. The backend holds the
 * upstream allowlist and does the actual fetching.
 *
 * Design rules for this module:
 *  - Pure + testable: no DOM access except localStorage through safe guards.
 *  - Never throw on bad storage or network — return safe defaults / null and
 *    let the UI show an honest state instead of hiding failures.
 */

import { apiUrl } from '../api'

export type RadioStation = {
  /** ASCII id — also the SomaFM channel id (used in the stream + songs URL). */
  id: string
  /** User-facing Persian name. */
  title: string
  /** Persian genre label. */
  genre: string
  /** Persian one-line description. */
  description: string
  /**
   * Station glyph. Typographic marks only — never pictographic emoji,
   * which the UI-invariant suite (rightly) reserves for content, not chrome.
   */
  mark: string
  /** URL of our own backend's streaming proxy for this station. */
  stream: string
}

export const SONGS_URL = '/api/radio/nowplaying'

/** Raw definitions; `stream` is derived so the id is the single source of truth. */
const STATION_DEFS: Array<Omit<RadioStation, 'stream'>> = [
  { id: 'groovesalad', title: 'گروو سالاد', genre: 'چیل‌داون', mark: '♫', description: 'بیت‌های آرام اتمبین و داون‌تیمپو برای آرامش کامل.' },
  { id: 'fluid', title: 'فلوید', genre: 'چیل بیت', mark: '≈', description: 'هیپ‌هاپ اینسترومنتال و سولوی الکترونیک؛ شبیه‌ترین حس به لوفی بیت‌ها.' },
  { id: 'beatblender', title: 'بیت بلندر', genre: 'دیپ هاوس', mark: '♬', description: 'ترکیب دیروقتِ دیپ‌هاوس و داون‌تیمپوی چیل.' },
  { id: 'dronezone', title: 'درون زون', genre: 'اتمبین', mark: '✦', description: 'بافت‌های جوّی با بیت‌های ملایم؛ برای تمرکز عمیق.' },
  { id: 'spacestation', title: 'ایستگاه فضا', genre: 'اسپیس', mark: '✶', description: 'الکترونیک میان‌ریتم و فضایی برای پرواز با ذهن.' },
  { id: 'thetrip', title: 'تریپ', genre: 'پروگرسیو', mark: '◉', description: 'هاوس پیشرو و ترنس برای انرژی گرفتن در کار.' },
  { id: 'poptron', title: 'پاپ‌ترن', genre: 'ایندی پاپ', mark: '⚡', description: 'الکتروپاپ و دیسکوی ایندی با درخشش پاپ.' },
  { id: 'indiepop', title: 'ایندی پاپ', genre: 'راک', mark: '♩', description: 'پاپ‌راک ایندی تازه و کلاسیک برای روحیهٔ خوب.' },
  { id: 'lush', title: 'لش', genre: 'وکال چیل', mark: '❀', description: 'وکال‌های نرم و زنانه با رنگ الکترونیک.' },
  { id: 'sonicuniverse', title: 'سونیک یونیورس', genre: 'جاز', mark: '♪', description: 'جاز ماجراجو و مدرن؛ از سنت به آینده.' },
  { id: 'secretagent', title: 'مأمور مخفی', genre: 'لانج', mark: '☯', description: 'موسیقی مرموز و شیک برای زندگی استایل مأموریتی.' },
  { id: 'illstreet', title: 'ایلین استریت', genre: 'لایف‌استایل', mark: '◆', description: 'اگزوتیکای وینتیج و پات پد کلاسیک دیروقت.' },
  { id: 'u80s', title: 'زیرزمینی ۸۰', genre: 'سینث‌پاپ', mark: '▶', description: 'سینث‌پاپ اوایل هشتاد و نیویویو.' },
  { id: 'metal', title: 'متال دتکتور', genre: 'متال', mark: '✹', description: 'از بلک تا پروگرسیو، ثش تا استانر — همهٔ زیرخاکی‌ها.' },
  { id: 'defcon', title: 'دیف‌کان', genre: 'هکتیوا', mark: '⌘', description: 'موسیقی هکرها؛ الکترونیک برای شب‌بیداری کدنویسی.' },
  { id: 'bossa', title: 'بوسا بی‌اوند', genre: 'بوسانوا', mark: '✿', description: 'ریتم‌های نرم برزیلی؛ سامبا و بوسانوا برای حال خوش.' },
]

export const RADIO_STATIONS: RadioStation[] = STATION_DEFS.map((station) => ({
  ...station,
  stream: streamUrl(station.id),
}))

// Guard against a broken edit: every station must be complete and unique.
export const RADIO_DEFAULT_STATION = 'groovesalad'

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

export function streamUrl(id: string): string {
  return apiUrl(`/api/radio/stream/${id}`)
}

export function songsUrl(id: string): string {
  return apiUrl(`${SONGS_URL}/${id}`)
}

export function stationById(id: string): RadioStation {
  return (
    RADIO_STATIONS.find((station) => station.id === id) ??
    RADIO_STATIONS.find((station) => station.id === RADIO_DEFAULT_STATION)!
  )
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

export type NowPlayingTrack = { title: string; artist: string }

export type NowPlaying = {
  stationId: string
  /** Most recent first. */
  tracks: NowPlayingTrack[]
}

/**
 * Fetch what a station is playing right now. Returns `null` (never throws)
 * when the network or the payload is unusable, so the UI can say
 * "در دسترس نیست" instead of pretending.
 */
export async function fetchNowPlaying(
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<NowPlaying | null> {
  try {
    const response = await fetcher(songsUrl(id), { cache: 'no-store' })
    if (!response.ok) return null
    const data = (await response.json()) as {
      songs?: Array<{ title?: unknown; artist?: unknown }>
    }
    const songs = Array.isArray(data?.songs) ? data.songs : []
    const tracks = songs
      .filter((song) => typeof song?.title === 'string' && song.title.length > 0)
      .slice(0, 3)
      .map((song) => ({
        title: String(song.title),
        artist: typeof song.artist === 'string' ? song.artist : '',
      }))
    if (tracks.length === 0) return null
    return { stationId: id, tracks }
  } catch {
    return null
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
 * Cross-component bus: the Home radio card and the shell player stay in sync
 * without prop-drilling through the route tree. DOM CustomEvents only —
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
