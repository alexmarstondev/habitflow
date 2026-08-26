export type ThemeId =
  | 'midnight' | 'nord' | 'cyberpunk' | 'matrix' | 'ocean'
  | 'sunset' | 'sakura' | 'light' | 'duolingo' | 'vscode'

export type ThemeMeta = {
  id: ThemeId
  label: string
  emoji: string
  hint: string
  swatch: { bg: string; surface: string; accent: string; ink: string }
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'midnight', emoji: '🌑', label: 'Midnight', hint: 'تاریک حرفه‌ای و عمیق',
    swatch: { bg: '#0b0b0d', surface: '#1b1b1f', accent: '#c1494c', ink: '#f1eee8' },
  },
  {
    id: 'nord', emoji: '🌌', label: 'Nord', hint: 'فضای سرد و آرام قطبی',
    swatch: { bg: '#242933', surface: '#353c4a', accent: '#88c0d0', ink: '#eceff4' },
  },
  {
    id: 'cyberpunk', emoji: '🟣', label: 'Cyberpunk', hint: 'نئون کنترل‌شده روی تیره',
    swatch: { bg: '#0d0716', surface: '#1d1330', accent: '#d36bff', ink: '#f2ecff' },
  },
  {
    id: 'matrix', emoji: '💚', label: 'Matrix', hint: 'ترمینال و حال‌وهوای developer',
    swatch: { bg: '#050a06', surface: '#0f1b12', accent: '#2ee56f', ink: '#c9ffd4' },
  },
  {
    id: 'ocean', emoji: '🔵', label: 'Ocean', hint: 'آبی عمیق و مدرن',
    swatch: { bg: '#06121f', surface: '#0e2338', accent: '#4da3ff', ink: '#e2f0fa' },
  },
  {
    id: 'sunset', emoji: '🟠', label: 'Sunset', hint: 'گرم و انرژی‌بخش',
    swatch: { bg: '#160d09', surface: '#291a15', accent: '#ff8a3d', ink: '#fdf0e4' },
  },
  {
    id: 'sakura', emoji: '🌸', label: 'Sakura', hint: 'روشن، نرم و متفاوت',
    swatch: { bg: '#fdf7f8', surface: '#faf0f3', accent: '#e87a9c', ink: '#40313c' },
  },
  {
    id: 'light', emoji: '☀️', label: 'Light', hint: 'روشن و کاملاً حرفه‌ای',
    swatch: { bg: '#f6f7f9', surface: '#ffffff', accent: '#d64545', ink: '#1c2430' },
  },
  {
    id: 'duolingo', emoji: '🟨', label: 'Duolingo', hint: 'زنده، انگیزشالی، حرفه‌ای',
    swatch: { bg: '#f7f9f4', surface: '#eef5e8', accent: '#7ac70c', ink: '#2c3a1f' },
  },
  {
    id: 'vscode', emoji: '🧑‍💻', label: 'VS Code', hint: 'الهام از editorهای حرفه‌ای',
    swatch: { bg: '#181818', surface: '#252526', accent: '#3794ff', ink: '#e8e8e8' },
  },
]

const THEME_KEY = 'hf_theme'
const MOTION_KEY = 'hf_reduce_motion'

export function getStoredTheme(): ThemeId {
  const stored = localStorage.getItem(THEME_KEY) as ThemeId | null
  return stored && THEMES.some((t) => t.id === stored) ? stored : 'midnight'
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
