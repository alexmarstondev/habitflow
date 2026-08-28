export type ThemeId =
  | 'midnight' | 'dracula' | 'onedark' | 'github-dark' | 'monokai'
  | 'nord' | 'tokyo-night' | 'catppuccin' | 'solarized' | 'light'
  | 'github-light' | 'duolingo' | 'vscode'
  | 'ocean' | 'forest' | 'aurora' | 'minimal'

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
    id: 'dracula', emoji: '🧛', label: 'Dracula', hint: 'بنفش تاریک و دلنشین', kind: 'dark',
    swatch: { bg: '#1e1f29', surface: '#282a36', accent: '#bd93f9', ink: '#f8f8f2' },
  },
  {
    id: 'onedark', emoji: '🔷', label: 'One Dark', hint: 'الهام از editor محبوب', kind: 'dark',
    swatch: { bg: '#14161b', surface: '#1c1f26', accent: '#61afef', ink: '#e6e6e6' },
  },
  {
    id: 'github-dark', emoji: '🐙', label: 'GitHub Dark', hint: 'دقیقاً مثل GitHub', kind: 'dark',
    swatch: { bg: '#0d1117', surface: '#161b22', accent: '#2f81f7', ink: '#e6edf3' },
  },
  {
    id: 'monokai', emoji: '🔧', label: 'Monokai', hint: 'پررنگ و developer-friendly', kind: 'dark',
    swatch: { bg: '#1e1f1c', surface: '#272822', accent: '#f92672', ink: '#f8f8f2' },
  },
  {
    id: 'nord', emoji: '🌌', label: 'Nord', hint: 'فضای سرد و آرام قطبی', kind: 'dark',
    swatch: { bg: '#1b1f2a', surface: '#242933', accent: '#88c0d0', ink: '#eceff4' },
  },
  {
    id: 'tokyo-night', emoji: '🌃', label: 'Tokyo Night', hint: 'شبِ ایندیگویی توکیو', kind: 'dark',
    swatch: { bg: '#16161e', surface: '#1a1b26', accent: '#7aa2f7', ink: '#c0caf5' },
  },
  {
    id: 'catppuccin', emoji: '🍮', label: 'Catppuccin', hint: 'موکا نرم و شیک', kind: 'dark',
    swatch: { bg: '#1e1e2e', surface: '#24273a', accent: '#cba6f7', ink: '#cad3f5' },
  },
  {
    id: 'solarized', emoji: '🌞', label: 'Solarized', hint: 'روشن ملایم و خستگی‌ناپذیر', kind: 'light',
    swatch: { bg: '#fdf6e3', surface: '#eee8d5', accent: '#cb4b16', ink: '#073642' },
  },
  {
    id: 'light', emoji: '☀️', label: 'Light', hint: 'روشن و کاملاً حرفه‌ای', kind: 'light',
    swatch: { bg: '#f4f5f7', surface: '#ffffff', accent: '#d23b50', ink: '#1b1d23' },
  },
  {
    id: 'github-light', emoji: '📄', label: 'GitHub Light', hint: 'تمیز مثل GitHub', kind: 'light',
    swatch: { bg: '#ffffff', surface: '#f6f8fa', accent: '#0969da', ink: '#1f2328' },
  },
  {
    id: 'duolingo', emoji: '🟨', label: 'Duolingo', hint: 'زنده، انگیزشی، حرفه‌ای', kind: 'light',
    swatch: { bg: '#f7fbf4', surface: '#ffffff', accent: '#58cc02', ink: '#23314d' },
  },
  {
    id: 'vscode', emoji: '🧑‍💻', label: 'VS Code', hint: 'الهام از ادیتور حرفه‌ای', kind: 'dark',
    swatch: { bg: '#1e1e1e', surface: '#252526', accent: '#0e639c', ink: '#cccccc' },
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
    id: 'aurora', emoji: '🌌', label: 'Aurora', hint: 'بنفش‌های شمالی با درخشش', kind: 'dark',
    swatch: { bg: '#0d0a1e', surface: '#1a1330', accent: '#a78bfa', ink: '#e9e3ff' },
  },
  {
    id: 'minimal', emoji: '⬛', label: 'Minimal', hint: 'حداقلی، خنثی و بی‌زرق', kind: 'light',
    swatch: { bg: '#fafafa', surface: '#ffffff', accent: '#111827', ink: '#111827' },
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
