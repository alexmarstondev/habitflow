/**
 * Theme gallery: palette-true artwork + preview-before-apply.
 *
 * The gallery used to apply a theme on the first click with a flat skeleton
 * preview. Now every card paints a hand-authored inline-SVG scene from the
 * card's own tokens, and a click only paints the theme live — storage is
 * untouched until «اعمال این تم», and «انصراف» (or Escape, or leaving the
 * page) restores the saved theme.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsPage from '../views/SettingsPage'
import { ThemeArtwork } from '../components/ThemeArtwork'
import {
  THEMES,
  THEME_CHANGE_EVENT,
  applyTheme,
  getStoredTheme,
  previewTheme,
} from '../lib/theme'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getMe: vi.fn().mockResolvedValue({ display_name: 'کاربر تست', user_id: '1' }),
    getLinkStatus: vi.fn().mockResolvedValue(null),
    getTwoFactorStatus: vi.fn().mockResolvedValue(null),
  }
})

const noop = () => undefined

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  document.documentElement.style.colorScheme = ''
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('previewTheme (no persistence until apply)', () => {
  it('paints the theme live and fires THEME_CHANGE_EVENT without writing storage', () => {
    localStorage.setItem('zentra_theme_v3', 'midnight')
    const onChange = vi.fn()
    window.addEventListener(THEME_CHANGE_EVENT, onChange)
    try {
      previewTheme('ocean')
      expect(document.documentElement.dataset.theme).toBe('ocean')
      expect(document.documentElement.style.colorScheme).toBe('dark')
      expect(onChange).toHaveBeenCalled()
      expect(localStorage.getItem('zentra_theme_v3')).toBe('midnight')
      expect(localStorage.getItem('zentra_appearance_mode_v1')).toBeNull()
      expect(getStoredTheme()).toBe('midnight')
    } finally {
      window.removeEventListener(THEME_CHANGE_EVENT, onChange)
    }
  })

  it('only applyTheme commits the choice to storage', () => {
    localStorage.setItem('zentra_theme_v3', 'midnight')
    previewTheme('ocean')
    expect(getStoredTheme()).toBe('midnight')
    applyTheme('ocean')
    expect(getStoredTheme()).toBe('ocean')
    expect(localStorage.getItem('zentra_appearance_mode_v1')).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('ocean')
  })

  it('ignores unknown ids', () => {
    previewTheme('midnight')
    previewTheme('not-a-theme' as never)
    expect(document.documentElement.dataset.theme).toBe('midnight')
  })
})

describe('ThemeArtwork', () => {
  it('renders a token-painted inline SVG for every theme, never a raster image', () => {
    for (const theme of THEMES) {
      const { container, unmount } = render(<ThemeArtwork themeId={theme.id} />)
      const svg = container.querySelector('svg.theme-art')
      expect(svg, theme.id).toBeTruthy()
      expect(svg?.getAttribute('aria-hidden')).toBe('true')
      const html = container.innerHTML
      expect(html, `${theme.id} must not carry a hex colour`).not.toMatch(/#[0-9a-f]{3,8}/i)
      expect(html, `${theme.id} must not reference an external image`).not.toMatch(/<image|url\(/i)
      unmount()
    }
  })
})

describe('appearance gallery preview-before-apply', () => {
  it('shows the preview bar and marks the previewed card without a committed check', () => {
    const onPreview = vi.fn()
    const onApply = vi.fn()
    const onCancel = vi.fn()
    render(
      <SettingsPage
        collapsed={false}
        onCollapseChange={noop}
        section="appearance"
        theme="midnight"
        previewThemeId="ocean"
        onThemePreview={onPreview}
        onThemePreviewApply={onApply}
        onThemePreviewCancel={onCancel}
      />,
    )
    const ocean = document.querySelector('.theme-card[data-theme-preview="ocean"]') as HTMLElement
    const midnight = document.querySelector('.theme-card[data-theme-preview="midnight"]') as HTMLElement
    expect(ocean.getAttribute('aria-checked')).toBe('true')
    expect(midnight.getAttribute('aria-checked')).toBe('false')
    expect(ocean.classList.contains('is-preview')).toBe(true)
    expect(ocean.classList.contains('active')).toBe(false)
    expect(ocean.querySelector('.theme-preview-mark')).toBeTruthy()
    expect(ocean.querySelector('.theme-check')).toBeNull()
    expect(midnight.classList.contains('active')).toBe(true)
    expect(midnight.querySelector('.theme-check')).toBeTruthy()

    expect(screen.getByRole('status').textContent).toContain('اقیانوس')
    expect(screen.getByRole('status').textContent).toContain('هنوز اعمال نشده')
    fireEvent.click(screen.getByRole('button', { name: 'اعمال این تم' }))
    expect(onApply).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'انصراف' }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    const forest = document.querySelector('.theme-card[data-theme-preview="forest"]') as HTMLElement
    fireEvent.click(forest)
    expect(onPreview).toHaveBeenCalledWith('forest')
  })

  it('hides the bar when nothing is pending', () => {
    render(
      <SettingsPage
        collapsed={false}
        onCollapseChange={noop}
        section="appearance"
        theme="midnight"
      />,
    )
    expect(document.querySelector('.theme-preview-bar')).toBeNull()
    const midnight = document.querySelector('.theme-card[data-theme-preview="midnight"]') as HTMLElement
    expect(midnight.getAttribute('aria-checked')).toBe('true')
    expect(midnight.classList.contains('is-preview')).toBe(false)
  })
})
