export type ThemeId =
  | 'midnight' | 'spotify' | 'duolingo' | 'ocean' | 'forest' | 'light'
  | 'tokyo-night' | 'pixel' | 'pastel' | 'duolingo-dark'
  | 'rose-quartz'

export type ThemeMeta = {
  id: ThemeId
  label: string
  emoji: string
  hint: string
  kind: 'dark' | 'light'
  swatch: { bg: string; surface: string; accent: string; ink: string }
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'midnight', emoji: '🌑', label: 'Midnight', hint: 'تاریک حرفه‌ای و عمیق', kind: 'dark',
    swatch: { bg: '#0b0b0d', surface: '#161618', accent: '#c1494c', ink: '#f1eee8' },
  },
  {
    id: 'spotify', emoji: '●', label: 'Spotify Dark', hint: 'تیره، موسیقایی و پرانرژی', kind: 'dark',
    swatch: { bg: '#121212', surface: '#181818', accent: '#1ed760', ink: '#f5f5f5' },
  },
  {
    id: 'light', emoji: '☀️', label: 'Light', hint: 'روشن و کاملاً حرفه‌ای', kind: 'light',
    swatch: { bg: '#f4f5f7', surface: '#ffffff', accent: '#d23b50', ink: '#1b1d23' },
  },
  {
    id: 'duolingo', emoji: '🟨', label: 'Duolingo', hint: 'زنده، انگیزشی، حرفه‌ای', kind: 'light',
    swatch: { bg: '#f7fbf4', surface: '#ffffff', accent: '#58cc02', ink: '#23314d' },
  },
  {
    id: 'duolingo-dark', emoji: '🌙', label: 'Duolingo Dark', hint: 'انرژی دولینگو در شب', kind: 'dark',
    swatch: { bg: '#142018', surface: '#1d2d20', accent: '#78d63a', ink: '#f2ffe9' },
  },
  {
    id: 'ocean', emoji: '🌊', label: 'Ocean', hint: 'عمق اقیانوس، آرام و آبی', kind: 'dark',
    swatch: { bg: '#0a1628', surface: '#10233f', accent: '#38bdf8', ink: '#e2ecf7' },
  },
  {
    id: 'forest', emoji: '🌲', label: 'Forest', hint: 'سبزِ جنگل، طبیعی و آرام‌بخش', kind: 'dark',
    swatch: { bg: '#0c1712', surface: '#12241b', accent: '#34d399', ink: '#e8f5ef' },
  },
  {
    id: 'tokyo-night', emoji: '🌃', label: 'Tokyo Night', hint: 'شب شهری، آبی و بنفش', kind: 'dark',
    swatch: { bg: '#16161e', surface: '#1a1b26', accent: '#7aa2f7', ink: '#c0caf5' },
  },
  {
    id: 'pixel', emoji: '🕹️', label: 'Pixel Quest', hint: 'بازی‌وار، رترو و پرانرژی', kind: 'dark',
    swatch: { bg: '#171329', surface: '#241b3d', accent: '#ffcc4d', ink: '#fff4c2' },
  },
  {
    id: 'pastel', emoji: '🌸', label: 'Pastel Bloom', hint: 'پاستلی، لطیف و دخترانه', kind: 'light',
    swatch: { bg: '#fff7fb', surface: '#ffffff', accent: '#ef82b7', ink: '#4a3045' },
  },
  {
    id: 'rose-quartz', emoji: '🦋', label: 'Rose Quartz', hint: 'رز، یاسی و لطیف', kind: 'light',
    swatch: { bg: '#fff4f8', surface: '#ffffff', accent: '#c77dff', ink: '#432d50' },
  },
]

const THEME_KEY = 'zentra_theme_v3'
const MOTION_KEY = 'hf_reduce_motion'

export function getStoredTheme(): ThemeId {
  const stored = localStorage.getItem(THEME_KEY) as ThemeId | null
  return stored && THEMES.some((t) => t.id === stored) ? stored : 'midnight'
}

export function applyTheme(theme: ThemeId): void {
  // brief transition class so colours cross-fade instead of snapping
  const root = document.documentElement
  root.classList.add('theme-switching')
  window.setTimeout(() => root.classList.remove('theme-switching'), 720)
  root.dataset.theme = theme
  localStorage.setItem(THEME_KEY, theme)
}

export function applyReduceMotion(reduced: boolean): void {
  document.documentElement.dataset.motion = reduced ? 'reduced' : 'full'
  localStorage.setItem(MOTION_KEY, reduced ? '1' : '0')
}

export function getReduceMotion(): boolean {
  return localStorage.getItem(MOTION_KEY) === '1'
}

/** Restore persisted appearance before first paint of the app shell. */
export function initAppearance(): void {
  applyTheme(getStoredTheme())
  applyReduceMotion(getReduceMotion())
}
