/**
 * "What's new" — release highlights shown once per version.
 *
 * The product ships a Windows installer and a web app that updates itself, so
 * a user can come back to a build they never chose. This module is the honest
 * half of that: a small, hand-written list of what a release actually
 * contains (no invented features, no roadmap promises dressed as shipped),
 * plus the seen-version bookkeeping that decides whether the dialog has
 * anything left to say.
 *
 * Rules that carry the honesty:
 *  - `WHATS_NEW` only describes features that already ship;
 *  - the version mirrors `desktop/package.json` (pinned in whatsNew.test.tsx),
 *    so the dialog can never announce a build the installer does not have;
 *  - one dismissal per version, in localStorage, storage failures ignored —
 *    a blocked store means "ask again", never a crash.
 */

/** Anything shaped like `window.localStorage`; injectable so tests stay pure. */
export type SeenStore = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Icon keys the dialog maps to lucide components (no JSX in this module). */
export type WhatsNewIcon = 'habit' | 'focus' | 'checklist' | 'progress' | 'themes' | 'nutrition'

export type WhatsNewItem = {
  icon: WhatsNewIcon
  title: string
  body: string
}

export type WhatsNewRelease = {
  version: string
  /** One-line label above the list — what this release is, in plain words. */
  label: string
  /** Honesty footnote: alpha caveats belong in every announcement. */
  note: string
  items: WhatsNewItem[]
}

/** The build the dialog currently speaks for (== desktop/package.json). */
export const CURRENT_WHATS_NEW_VERSION = '0.1.0-alpha.1'

export const SEEN_KEY = 'zentra:whats-new-seen'

/** Newest first. Every entry must describe shipped features only. */
export const WHATS_NEW: WhatsNewRelease[] = [
  {
    version: '0.1.0-alpha.1',
    label: 'اولین نسخهٔ عمومی زنترا',
    note: 'این نسخه هنوز در مرحلهٔ آلفاست و ممکن است تغییر کند.',
    items: [
      {
        icon: 'habit',
        title: 'عادت‌ها و استمرار',
        body: 'هر روز عادت‌ها را ثبت کن؛ نمودار استمرار و یادآوری روزانه کمک می‌کنند وسط راه نمانی.',
      },
      {
        icon: 'focus',
        title: 'تمرکز و پومودورو',
        body: 'تایمر تمرکز با هدف جلسه، استودیوی صدا با ۱۲ ایستگاه موسیقی و صداهای محیطی.',
      },
      {
        icon: 'checklist',
        title: 'چک‌لیست روزانه',
        body: 'کارهای امروز را تیک بزن و در پیشرفت همان روز ثبت کن.',
      },
      {
        icon: 'progress',
        title: 'پیشرفت و رقابت',
        body: 'XP و سطح‌ها، نقشهٔ ۵۳ هفته، دوستان و اتاق‌های تمرکز گروهی با تایمر مشترک.',
      },
      {
        icon: 'themes',
        title: '۱۹ تم و دو زبان',
        body: 'ظاهر را با پیش‌نمایش انتخاب کن؛ زنترا فارسی است و انگلیسی هم دارد.',
      },
      {
        icon: 'nutrition',
        title: 'تغذیه هنوز در بتا',
        body: 'بخش کالری‌شمار فعلاً پیش‌نمایش خواندنی دارد و برای همه باز نیست.',
      },
    ],
  },
]

/** Default: the page's own store; call sites may inject a fake one. */
const defaultStore = (): SeenStore | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null // storage blocked (privacy mode) — treat as "nothing seen"
  }
}

export function readSeenVersion(store: SeenStore | null = defaultStore()): string | null {
  if (!store) return null
  try {
    return store.getItem(SEEN_KEY)
  } catch {
    return null
  }
}

export function markWhatsNewSeen(
  version: string,
  store: SeenStore | null = defaultStore(),
): void {
  if (!store) return
  try {
    store.setItem(SEEN_KEY, version)
  } catch {
    /* storage refused: the dialog will simply show again next time */
  }
}

/**
 * The newest release this user has not dismissed yet, or null when the latest
 * one has been seen. Passing `seen` explicitly keeps the decision pure — the
 * caller reads storage once and can be tested without a DOM store. Only the
 * newest entry ever shows: a stale seen value must not drag an older
 * announcement back onto the screen.
 */
export function unseenWhatsNew(
  seen: string | null,
  releases: WhatsNewRelease[] = WHATS_NEW,
): WhatsNewRelease | null {
  const newest = releases[0]
  if (!newest || newest.version === seen) return null
  return newest
}

/** The release whose version matches the current build (for the manual entry). */
export function currentWhatsNew(releases: WhatsNewRelease[] = WHATS_NEW): WhatsNewRelease | null {
  return releases.find((release) => release.version === CURRENT_WHATS_NEW_VERSION) ?? null
}
