export type ThemeId =
  | 'midnight' | 'spotify' | 'duolingo' | 'ocean' | 'forest' | 'light'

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
    id: 'ocean', emoji: '🌊', label: 'Ocean', hint: 'عمق اقیانوس، آرام و آبی', kind: 'dark',
    swatch: { bg: '#0a1628', surface: '#10233f', accent: '#38bdf8', ink: '#e2ecf7' },
  },
  {
    id: 'forest', emoji: '🌲', label: 'Forest', hint: 'سبزِ جنگل، طبیعی و آرام‌بخش', kind: 'dark',
    swatch: { bg: '#0c1712', surface: '#12241b', accent: '#34d399', ink: '#e8f5ef' },
  },
]

const THEME_KEY = 'zentra_theme_v2'
const MOTION_KEY = 'hf_reduce_motion'

export function getStoredTheme(): ThemeId {
  const stored = localStorage.getItem(THEME_KEY) as ThemeId | null
  return stored && THEMES.some((t) => t.id === stored) ? stored : 'duolingo'
}

export function applyTheme(theme: ThemeId): void {
  // brief transition class so colours cross-fade instead of snapping
  const root = document.documentElement
  root.classList.add('theme-switching')
  window.setTimeout(() => root.classList.remove('theme-switching'), 320)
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
