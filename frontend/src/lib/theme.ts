import { prefersReducedMotion } from './viewTransition'

export type ThemeId =
  | 'midnight' | 'spotify' | 'duolingo' | 'ocean' | 'forest'
  | 'tokyo-night' | 'pixel' | 'pastel' | 'duolingo-dark'
  | 'rose-quartz' | 'nature' | 'love' | 'frost' | 'cosmic'
  | 'cyber-lab' | 'academia' | 'dark-rpg' | 'cyberpunk-2077' | 'manhunt'

export type ThemeMeta = {
  /**
   * Internal, stable key — never shown to a person. It is written to
   * localStorage, matched by the CSS `[data-theme='…']` selectors, the
   * UI-sound table and the boot script in index.html, so renaming an id would
   * silently orphan every saved choice. User-facing copy lives in label/hint.
   */
  id: ThemeId
  /** Persian name of the theme — no third-party product names. */
  label: string
  /** One honest sentence about what the palette actually does. */
  hint: string
  kind: 'dark' | 'light'
  /** The four tokens the gallery renders; they mirror themes.css exactly. */
  swatch: { bg: string; surface: string; accent: string; ink: string }
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'cyberpunk-2077', label: 'ولتاز', hint: 'زرد صنعتی روی مشکی، با پنل‌های خط‌دار', kind: 'dark',
    swatch: { bg: '#090c10', surface: '#15191f', accent: '#fcee0a', ink: '#edf7f8' },
  },
  {
    id: 'midnight', label: 'نیمه‌شب', hint: 'مشکی عمیق با سرخِ خودِ زنترا', kind: 'dark',
    // These four mirror the tokens in themes.css, not free choices: the swatch
    // is written as an inline style in the theme gallery, the quick-theme menu
    // and Settings, so it paints regardless of the cascade. Midnight showing
    // green here is the same bug as a green Midnight in CSS.
    swatch: { bg: '#0a0a0c', surface: '#131317', accent: '#c2413a', ink: '#ffffff' },
  },
  {
    id: 'spotify', label: 'ریتم', hint: 'تیره با سبزِ زنده؛ برای روزهای پرانرژی', kind: 'dark',
    swatch: { bg: '#121212', surface: '#181818', accent: '#1ed760', ink: '#f5f5f5' },
  },
  {
    id: 'duolingo', label: 'سیب سبز', hint: 'سبزِ شاداب؛ روشن، انگیزشی و خوانا', kind: 'light',
    swatch: { bg: '#f7fbf4', surface: '#ffffff', accent: '#58cc02', ink: '#23314d' },
  },
  {
    id: 'duolingo-dark', label: 'زیتون', hint: 'سبزِ تیره؛ آرام، متمرکز و کم‌حوصله‌بر', kind: 'dark',
    swatch: { bg: '#142018', surface: '#1d2d20', accent: '#78d63a', ink: '#f2ffe9' },
  },
  {
    id: 'ocean', label: 'اقیانوس', hint: 'آبیِ عمیق؛ سرد، آرام و شناور', kind: 'dark',
    swatch: { bg: '#0a1628', surface: '#10233f', accent: '#38bdf8', ink: '#e2ecf7' },
  },
  {
    id: 'forest', label: 'جنگل', hint: 'سبزِ جنگل؛ طبیعی و آرام‌بخش', kind: 'dark',
    swatch: { bg: '#0c1712', surface: '#12241b', accent: '#34d399', ink: '#e8f5ef' },
  },
  {
    id: 'tokyo-night', label: 'شب‌شهر', hint: 'آبی و بنفش؛ شهر بعد از نیمه‌شب', kind: 'dark',
    swatch: { bg: '#16161e', surface: '#1a1b26', accent: '#7aa2f7', ink: '#c0caf5' },
  },
  {
    id: 'pixel', label: 'پیکسل', hint: 'رترو و بازی‌وار، با دکمه‌های حجیم', kind: 'dark',
    swatch: { bg: '#171329', surface: '#241b3d', accent: '#ffcc4d', ink: '#fff4c2' },
  },
  {
    id: 'pastel', label: 'شکوفه', hint: 'پاستلیِ صورتی؛ لطیف و ملایم', kind: 'light',
    swatch: { bg: '#fff7fb', surface: '#ffffff', accent: '#ef82b7', ink: '#4a3045' },
  },
  {
    id: 'rose-quartz', label: 'یاس', hint: 'بنفشِ یاسی؛ روشن و لطیف', kind: 'light',
    swatch: { bg: '#fff4f8', surface: '#ffffff', accent: '#c77dff', ink: '#432d50' },
  },
  { id: 'nature', label: 'باغ', hint: 'سبز و کرم؛ طبیعی و آرام', kind: 'light', swatch: { bg: '#eef5e8', surface: '#fffdf5', accent: '#4e9560', ink: '#20352a' } },
  { id: 'love', label: 'مهربانی', hint: 'صورتی گرم؛ ملایم و صمیمی', kind: 'light', swatch: { bg: '#fff5f7', surface: '#fffefe', accent: '#d96b87', ink: '#4b2935' } },
  { id: 'frost', label: 'یخ‌زده', hint: 'آبیِ روشن؛ شیشه‌ای و خنک', kind: 'light', swatch: { bg: '#edf7ff', surface: '#ffffff', accent: '#4b9fd8', ink: '#183247' } },
  { id: 'cosmic', label: 'کهکشان', hint: 'سرمه‌ای با ستاره‌های بسیار ظریف', kind: 'dark', swatch: { bg: '#090d23', surface: '#12183a', accent: '#9c8cff', ink: '#eef0ff' } },
  { id: 'cyber-lab', label: 'آزمایشگاه', hint: 'نئونِ فیروزه‌ای؛ داده‌محور و دقیق', kind: 'dark', swatch: { bg: '#071014', surface: '#0d1d22', accent: '#20e3c2', ink: '#e4fffa' } },
  { id: 'academia', label: 'کتابخانه', hint: 'کاغذی و گرم؛ برای مطالعهٔ طولانی', kind: 'light', swatch: { bg: '#f2ecdf', surface: '#fffaf0', accent: '#8b4f32', ink: '#34261f' } },
  { id: 'dark-rpg', label: 'حماسه', hint: 'بنفشِ تیره؛ حماسی و ارتقامحور', kind: 'dark', swatch: { bg: '#100d1a', surface: '#1d1630', accent: '#c084fc', ink: '#f4edff' } },
  { id: 'manhunt', label: 'چشم شکار', hint: 'خاکستریِ مرده و خونِ خشک‌شده؛ چشمی که از تاریکی نگاهت می‌کند', kind: 'dark', swatch: { bg: '#0e100e', surface: '#161915', accent: '#b03a2f', ink: '#e6e8e1' } },
]

export type AppearanceMode = 'light' | 'dark' | 'system'

const THEME_KEY = 'zentra_theme_v3'
const APPEARANCE_MODE_KEY = 'zentra_appearance_mode_v1'
const MOTION_KEY = 'hf_reduce_motion'
export const THEME_CHANGE_EVENT = 'zentra:theme-change'

function readStorage(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

function writeStorage(key: string, value: string): void {
  try { localStorage.setItem(key, value) } catch { return }
}

const THEME_TRANSITION_MS = 240
const THEME_SWEEP_MS = 700
/** The very first paint must not ease in from the stylesheet defaults. */
let themeSeen = false

function transitionToTheme(theme: ThemeId, bloom = true): void {
  const root = document.documentElement
  const meta = THEMES.find((item) => item.id === theme)

  const apply = () => {
    root.dataset.theme = theme
    root.style.colorScheme = meta?.kind === 'light' ? 'light' : 'dark'
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
  }

  // Section 18: a theme change only recolours. No page cross-fade, no scale, no
  // flash — background, text, border and shadow ease over while everything else
  // holds still. The class is committed before the swap so the transition has a
  // previous computed style to animate from.
  if (!themeSeen || prefersReducedMotion()) {
    themeSeen = true
    apply()
    return
  }

  root.classList.add('theme-transition')
  void root.getBoundingClientRect()
  apply()
  window.setTimeout(() => root.classList.remove('theme-transition'), THEME_TRANSITION_MS)

  // One-shot accent bloom: the NEW theme's accent washes out from the centre
  // and dissolves, so a theme change always announces itself. Mounted after
  // apply() so var(--accent) is already the new colour; removal is timer-driven
  // (animationend does not fire in jsdom) and stacking sweeps are dropped.
  // Live preview skips the bloom: clicking through the gallery is not a
  // committed change yet, and a sweep per card would strobe.
  if (!bloom) return
  document.querySelectorAll('.theme-sweep').forEach((node) => node.remove())
  const sweep = document.createElement('div')
  sweep.className = 'theme-sweep'
  sweep.setAttribute('aria-hidden', 'true')
  document.body.appendChild(sweep)
  window.setTimeout(() => sweep.remove(), THEME_SWEEP_MS)
}

export function getStoredTheme(): ThemeId {
  const stored = readStorage(THEME_KEY)
  const migrated: Record<string, ThemeId> = { night: 'midnight', light: 'love', retro: 'academia', paper: 'academia' }
  const normalized = stored ? (migrated[stored] ?? stored) : null
  return normalized && THEMES.some((t) => t.id === normalized) ? normalized : 'midnight'
}

export function getStoredAppearanceMode(): AppearanceMode {
  const stored = readStorage(APPEARANCE_MODE_KEY)
  if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  return THEMES.find((theme) => theme.id === getStoredTheme())?.kind ?? 'dark'
}

export function getSystemTheme(): ThemeId {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'midnight' : 'duolingo'
}

export function resolveTheme(mode: AppearanceMode = getStoredAppearanceMode(), selected: ThemeId = getStoredTheme()): ThemeId {
  if (mode === 'system') return getSystemTheme()
  const selectedMeta = THEMES.find((theme) => theme.id === selected)
  if (selectedMeta?.kind === mode) return selected
  return mode === 'dark' ? 'midnight' : 'duolingo'
}

export function applyTheme(theme: ThemeId): void {
  const meta = THEMES.find((item) => item.id === theme)
  if (!meta) return
  transitionToTheme(theme)
  writeStorage(THEME_KEY, theme)
  writeStorage(APPEARANCE_MODE_KEY, meta.kind)
}

/**
 * Paint a theme without writing it to storage — live preview-before-apply.
 * The DOM recolours (and THEME_CHANGE_EVENT fires so artwork swaps), but the
 * saved choice stays put until applyTheme() commits it or the caller restores
 * the previous theme. Skips the announcement bloom (see transitionToTheme).
 */
export function previewTheme(theme: ThemeId): void {
  if (!THEMES.some((item) => item.id === theme)) return
  transitionToTheme(theme, false)
}

export function applyAppearanceMode(mode: AppearanceMode): void {
  writeStorage(APPEARANCE_MODE_KEY, mode)
  transitionToTheme(resolveTheme(mode))
}

export function applyReduceMotion(reduced: boolean): void {
  document.documentElement.dataset.motion = reduced ? 'reduced' : 'full'
  writeStorage(MOTION_KEY, reduced ? '1' : '0')
}

export function getReduceMotion(): boolean {
  return readStorage(MOTION_KEY) === '1'
}

export function initAppearance(): void {
  applyAppearanceMode(getStoredAppearanceMode())
  applyReduceMotion(getReduceMotion())
  if (typeof window === 'undefined' || !window.matchMedia) return
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const onSystemChange = () => {
    if (getStoredAppearanceMode() === 'system') applyAppearanceMode('system')
  }
  if (media.addEventListener) media.addEventListener('change', onSystemChange)
  else media.addListener(onSystemChange)
}
