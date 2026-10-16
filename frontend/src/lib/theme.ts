import { prefersReducedMotion } from './viewTransition'

export type ThemeId =
  | 'midnight' | 'spotify' | 'duolingo' | 'ocean' | 'forest'
  | 'tokyo-night' | 'pixel' | 'pastel' | 'duolingo-dark'
  | 'rose-quartz' | 'nature' | 'love' | 'frost' | 'cosmic'
  | 'cyber-lab' | 'academia' | 'dark-rpg' | 'cyberpunk-2077'

export type ThemeMeta = {
  id: ThemeId
  label: string
  emoji: string
  hint: string
  kind: 'dark' | 'light'
  category: 'core' | 'premium'
  concept: string
  swatch: { bg: string; surface: string; accent: string; ink: string }
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'cyberpunk-2077', emoji: '', label: 'سایبرپانک 2077', hint: 'زرد الکتریکی، پنل‌های صنعتی و گلیچ دکمه‌ها', kind: 'dark',
    category: 'premium', concept: 'الهام‌گرفته از نایت‌سیتی', swatch: { bg: '#090c10', surface: '#15191f', accent: '#fcee0a', ink: '#edf7f8' },
  },
  {
    id: 'midnight', emoji: '🌑', label: 'نیمه‌شب', hint: 'تاریک حرفه‌ای و عمیق', kind: 'dark',
    // These four mirror the tokens in themes.css, not free choices: the swatch
    // is written as an inline style in the theme gallery, the quick-theme menu
    // and Settings, so it paints regardless of the cascade. Midnight showing
    // green here is the same bug as a green Midnight in CSS.
    category: 'core', concept: 'برند اصلی زنترا', swatch: { bg: '#0a0a0c', surface: '#131317', accent: '#c2413a', ink: '#ffffff' },
  },
  {
    id: 'spotify', emoji: '●', label: 'اسپاتیفای تاریک', hint: 'تیره، موسیقایی و پرانرژی', kind: 'dark',
    category: 'core', concept: 'موسیقی و انرژی', swatch: { bg: '#121212', surface: '#181818', accent: '#1ed760', ink: '#f5f5f5' },
  },
  {
    id: 'duolingo', emoji: '🟨', label: 'دولینگو', hint: 'زنده، انگیزشی، حرفه‌ای', kind: 'light',
    category: 'core', concept: 'انگیزشی و بازی‌وار', swatch: { bg: '#f7fbf4', surface: '#ffffff', accent: '#58cc02', ink: '#23314d' },
  },
  {
    id: 'duolingo-dark', emoji: '🌙', label: 'دولینگو تاریک', hint: 'انرژی دولینگو در شب', kind: 'dark',
    category: 'core', concept: 'انرژی در شب', swatch: { bg: '#142018', surface: '#1d2d20', accent: '#78d63a', ink: '#f2ffe9' },
  },
  {
    id: 'ocean', emoji: '🌊', label: 'اقیانوس', hint: 'عمق اقیانوس، آرام و آبی', kind: 'dark',
    category: 'core', concept: 'آرامش اقیانوس', swatch: { bg: '#0a1628', surface: '#10233f', accent: '#38bdf8', ink: '#e2ecf7' },
  },
  {
    id: 'forest', emoji: '🌲', label: 'جنگل', hint: 'سبزِ جنگل، طبیعی و آرام‌بخش', kind: 'dark',
    category: 'core', concept: 'طبیعی و آرام‌بخش', swatch: { bg: '#0c1712', surface: '#12241b', accent: '#34d399', ink: '#e8f5ef' },
  },
  {
    id: 'tokyo-night', emoji: '🌃', label: 'شب توکیو', hint: 'شب شهری، آبی و بنفش', kind: 'dark',
    category: 'core', concept: 'شب شهری', swatch: { bg: '#16161e', surface: '#1a1b26', accent: '#7aa2f7', ink: '#c0caf5' },
  },
  {
    id: 'pixel', emoji: '🕹️', label: 'پیکسل کوئست', hint: 'بازی‌وار، رترو و پرانرژی', kind: 'dark',
    category: 'core', concept: 'رترو و بازی‌وار', swatch: { bg: '#171329', surface: '#241b3d', accent: '#ffcc4d', ink: '#fff4c2' },
  },
  {
    id: 'pastel', emoji: '🌸', label: 'شکوفهٔ پاستلی', hint: 'پاستلی، لطیف و دخترانه', kind: 'light',
    category: 'core', concept: 'پاستلی و لطیف', swatch: { bg: '#fff7fb', surface: '#ffffff', accent: '#ef82b7', ink: '#4a3045' },
  },
  {
    id: 'rose-quartz', emoji: '🦋', label: 'رز کوارتز', hint: 'رز، یاسی و لطیف', kind: 'light',
    category: 'core', concept: 'رز و یاسی', swatch: { bg: '#fff4f8', surface: '#ffffff', accent: '#c77dff', ink: '#432d50' },
  },
  { id: 'nature', emoji: '🌿', label: 'طبیعت', hint: 'سبز، کرم و آرام', kind: 'light', category: 'core', concept: 'سبز و آرام', swatch: { bg: '#eef5e8', surface: '#fffdf5', accent: '#4e9560', ink: '#20352a' } },
  { id: 'love', emoji: '♡', label: 'عشق', hint: 'صورتی ظریف با جزئیات قلبی', kind: 'light', category: 'core', concept: 'صورتی ظریف', swatch: { bg: '#fff5f7', surface: '#fffefe', accent: '#d96b87', ink: '#4b2935' } },
  { id: 'frost', emoji: '🧊', label: 'یخ‌زده', hint: 'آبی، سفید و شیشه‌ای', kind: 'light', category: 'core', concept: 'یخ و شفافیت', swatch: { bg: '#edf7ff', surface: '#ffffff', accent: '#4b9fd8', ink: '#183247' } },
  { id: 'cosmic', emoji: '🌌', label: 'کهکشانی', hint: 'سرمه‌ای با ستاره‌های بسیار ظریف', kind: 'dark', category: 'core', concept: 'فضایی و آرام', swatch: { bg: '#090d23', surface: '#12183a', accent: '#9c8cff', ink: '#eef0ff' } },
  { id: 'cyber-lab', emoji: '⌁', label: 'آزمایشگاه سایبری', hint: 'داده‌محور، نئون و دقیق', kind: 'dark', category: 'premium', concept: 'آزمایشگاه آینده‌نگر', swatch: { bg: '#071014', surface: '#0d1d22', accent: '#20e3c2', ink: '#e4fffa' } },
  { id: 'academia', emoji: '✦', label: 'آکادمیا', hint: 'مطالعه‌محور، کاغذی و ماندگار', kind: 'light', category: 'premium', concept: 'کتابخانه و تمرکز عمیق', swatch: { bg: '#f2ecdf', surface: '#fffaf0', accent: '#8b4f32', ink: '#34261f' } },
  { id: 'dark-rpg', emoji: '⚔', label: 'نقش‌آفرینی تاریک', hint: 'تیره، حماسی و ارتقامحور', kind: 'dark', category: 'premium', concept: 'ماجراجویی و ارتقا', swatch: { bg: '#100d1a', surface: '#1d1630', accent: '#c084fc', ink: '#f4edff' } },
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
/** The very first paint must not ease in from the stylesheet defaults. */
let themeSeen = false

function transitionToTheme(theme: ThemeId): void {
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
