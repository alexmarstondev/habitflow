export type ThemeId =
  | 'midnight' | 'spotify' | 'duolingo' | 'ocean' | 'forest' | 'light'
  | 'tokyo-night' | 'pixel' | 'pastel' | 'duolingo-dark'
  | 'rose-quartz' | 'night' | 'nature' | 'love' | 'frost' | 'paper' | 'retro' | 'cosmic'
  | 'cyber-lab' | 'academia' | 'dark-rpg'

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
    id: 'midnight', emoji: '🌑', label: 'Midnight', hint: 'تاریک حرفه‌ای و عمیق', kind: 'dark',
    category: 'core', concept: 'برند اصلی زنترا', swatch: { bg: '#0b0b0d', surface: '#161618', accent: '#c1494c', ink: '#f1eee8' },
  },
  {
    id: 'spotify', emoji: '●', label: 'Spotify Dark', hint: 'تیره، موسیقایی و پرانرژی', kind: 'dark',
    category: 'core', concept: 'موسیقی و انرژی', swatch: { bg: '#121212', surface: '#181818', accent: '#1ed760', ink: '#f5f5f5' },
  },
  {
    id: 'light', emoji: '☀️', label: 'Light', hint: 'روشن و کاملاً حرفه‌ای', kind: 'light',
    category: 'core', concept: 'روشن و حرفه‌ای', swatch: { bg: '#f4f5f7', surface: '#ffffff', accent: '#d23b50', ink: '#1b1d23' },
  },
  {
    id: 'duolingo', emoji: '🟨', label: 'Duolingo', hint: 'زنده، انگیزشی، حرفه‌ای', kind: 'light',
    category: 'core', concept: 'انگیزشی و بازی‌وار', swatch: { bg: '#f7fbf4', surface: '#ffffff', accent: '#58cc02', ink: '#23314d' },
  },
  {
    id: 'duolingo-dark', emoji: '🌙', label: 'Duolingo Dark', hint: 'انرژی دولینگو در شب', kind: 'dark',
    category: 'core', concept: 'انرژی در شب', swatch: { bg: '#142018', surface: '#1d2d20', accent: '#78d63a', ink: '#f2ffe9' },
  },
  {
    id: 'ocean', emoji: '🌊', label: 'Ocean', hint: 'عمق اقیانوس، آرام و آبی', kind: 'dark',
    category: 'core', concept: 'آرامش اقیانوس', swatch: { bg: '#0a1628', surface: '#10233f', accent: '#38bdf8', ink: '#e2ecf7' },
  },
  {
    id: 'forest', emoji: '🌲', label: 'Forest', hint: 'سبزِ جنگل، طبیعی و آرام‌بخش', kind: 'dark',
    category: 'core', concept: 'طبیعی و آرام‌بخش', swatch: { bg: '#0c1712', surface: '#12241b', accent: '#34d399', ink: '#e8f5ef' },
  },
  {
    id: 'tokyo-night', emoji: '🌃', label: 'Tokyo Night', hint: 'شب شهری، آبی و بنفش', kind: 'dark',
    category: 'core', concept: 'شب شهری', swatch: { bg: '#16161e', surface: '#1a1b26', accent: '#7aa2f7', ink: '#c0caf5' },
  },
  {
    id: 'pixel', emoji: '🕹️', label: 'Pixel Quest', hint: 'بازی‌وار، رترو و پرانرژی', kind: 'dark',
    category: 'core', concept: 'رترو و بازی‌وار', swatch: { bg: '#171329', surface: '#241b3d', accent: '#ffcc4d', ink: '#fff4c2' },
  },
  {
    id: 'pastel', emoji: '🌸', label: 'Pastel Bloom', hint: 'پاستلی، لطیف و دخترانه', kind: 'light',
    category: 'core', concept: 'پاستلی و لطیف', swatch: { bg: '#fff7fb', surface: '#ffffff', accent: '#ef82b7', ink: '#4a3045' },
  },
  {
    id: 'rose-quartz', emoji: '🦋', label: 'Rose Quartz', hint: 'رز، یاسی و لطیف', kind: 'light',
    category: 'core', concept: 'رز و یاسی', swatch: { bg: '#fff4f8', surface: '#ffffff', accent: '#c77dff', ink: '#432d50' },
  },
  { id: 'night', emoji: '🌙', label: 'Night', hint: 'تیره، مینیمال و هماهنگ با برند', kind: 'dark', category: 'core', concept: 'مینیمال شبانه', swatch: { bg: '#090d18', surface: '#121a2d', accent: '#e0525a', ink: '#edf3ff' } },
  { id: 'nature', emoji: '🌿', label: 'Nature', hint: 'سبز، کرم و آرام', kind: 'light', category: 'core', concept: 'سبز و آرام', swatch: { bg: '#eef5e8', surface: '#fffdf5', accent: '#4e9560', ink: '#20352a' } },
  { id: 'love', emoji: '♡', label: 'Love', hint: 'صورتی ظریف با جزئیات قلبی', kind: 'light', category: 'core', concept: 'صورتی ظریف', swatch: { bg: '#fff5f7', surface: '#fffefe', accent: '#d96b87', ink: '#4b2935' } },
  { id: 'frost', emoji: '🧊', label: 'Frost', hint: 'آبی، سفید و شیشه‌ای', kind: 'light', category: 'core', concept: 'یخ و شفافیت', swatch: { bg: '#edf7ff', surface: '#ffffff', accent: '#4b9fd8', ink: '#183247' } },
  { id: 'paper', emoji: '📜', label: 'Paper', hint: 'دفتر برنامه‌ریزی واقعی', kind: 'light', category: 'core', concept: 'دفتر برنامه‌ریزی', swatch: { bg: '#f3ead8', surface: '#fffaf0', accent: '#9a6841', ink: '#3d3024' } },
  { id: 'retro', emoji: '🟨', label: 'Retro', hint: 'رابط قدیمی با اجرای مدرن', kind: 'light', category: 'core', concept: 'رترو مدرن', swatch: { bg: '#20242a', surface: '#303842', accent: '#f3c969', ink: '#f5f1df' } },
  { id: 'cosmic', emoji: '🌌', label: 'Cosmic', hint: 'سرمه‌ای با ستاره‌های بسیار ظریف', kind: 'dark', category: 'core', concept: 'فضایی و آرام', swatch: { bg: '#090d23', surface: '#12183a', accent: '#9c8cff', ink: '#eef0ff' } },
  { id: 'cyber-lab', emoji: '⌁', label: 'Cyber Lab', hint: 'داده‌محور، نئون و دقیق', kind: 'dark', category: 'premium', concept: 'آزمایشگاه آینده‌نگر', swatch: { bg: '#071014', surface: '#0d1d22', accent: '#20e3c2', ink: '#e4fffa' } },
  { id: 'academia', emoji: '✦', label: 'Academia', hint: 'مطالعه‌محور، کاغذی و ماندگار', kind: 'light', category: 'premium', concept: 'کتابخانه و تمرکز عمیق', swatch: { bg: '#f2ecdf', surface: '#fffaf0', accent: '#8b4f32', ink: '#34261f' } },
  { id: 'dark-rpg', emoji: '⚔', label: 'Dark RPG', hint: 'تیره، حماسی و progression محور', kind: 'dark', category: 'premium', concept: 'ماجراجویی و ارتقا', swatch: { bg: '#100d1a', surface: '#1d1630', accent: '#c084fc', ink: '#f4edff' } },
]

const THEME_KEY = 'zentra_theme_v3'
const MOTION_KEY = 'hf_reduce_motion'

export function getStoredTheme(): ThemeId {
  const stored = localStorage.getItem(THEME_KEY) as ThemeId | null
  return stored && THEMES.some((t) => t.id === stored) ? stored : 'midnight'
}

export function applyTheme(theme: ThemeId): void {
  const root = document.documentElement
  if (localStorage.getItem(MOTION_KEY) !== '1') {
    root.classList.add('theme-switching')
    window.setTimeout(() => root.classList.remove('theme-switching'), 720)
  }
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
