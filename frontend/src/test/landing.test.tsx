import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import LandingPage from '../pages/Landing/LandingPage'

/**
 * The public homepage is the first thing a visitor sees, so its promises are
 * locked here: value + a working download in the hero, every section the
 * brief asks for, real captures of the app (not a drawn mockup), the alpha
 * announcement's version kept equal to the installer, and a clearly labelled
 * beta-only nutrition section that never advertises itself as a working
 * public feature.
 */

const desktopModules = import.meta.glob<{ version: string }>(
  '../../../desktop/package.json', { eager: true, import: 'default' }
)
const desktopPkg = Object.values(desktopModules)[0]

const SHOT_SRCS = [
  '/images/zentra/screens/home.webp',
  '/images/zentra/screens/focus.webp',
  '/images/zentra/screens/habits.webp',
  '/images/zentra/screens/progress.webp',
  '/images/zentra/screens/appearance.webp',
]

describe('public homepage', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('opens with the value proposition and an obvious Windows download', () => {
    render(<LandingPage />)
    const heroTitle = screen.getByRole('heading', { level: 1 })
    expect(heroTitle.textContent).toContain('عادت بساز، تمرکز کن')
    expect(heroTitle.textContent).toContain('پیشرفتت را ببین')

    const cta = screen.getByRole('link', { name: /دانلود زنترا برای ویندوز/ })
    const href = cta.getAttribute('href') ?? ''
    expect(href).toMatch(/\/releases\/download\/v[^/]+\/Zentra-Setup-[^/]+\.exe$/)
    expect(href).toContain(`/v${desktopPkg!.version}/`)
    expect(href).toContain(`Zentra-Setup-${desktopPkg!.version}.exe`)
    expect(cta.getAttribute('target')).toBeNull()

    // The trial-in-browser action only moves to the existing sign-in flow.
    const browserCta = screen.getAllByRole('button', { name: /امتحان در مرورگر/ })[0]
    fireEvent.click(browserCta)
    expect(window.location.hash).toBe('#login')
  })

  it('carries every required section, in a sensible public order', () => {
    const { container } = render(<LandingPage />)
    for (const id of ['screens', 'features', 'how', 'why', 'alpha', 'faq']) {
      expect(container.querySelector(`#${id}`), `section #${id}`).toBeTruthy()
    }
    const mainSections = [...container.querySelectorAll('main > section')].map((s) => s.id)
    expect(mainSections).toEqual(['', 'screens', 'features', 'how', 'why', 'alpha', 'faq'])

    // Footer: navigation and the relevant project links.
    const footer = container.querySelector('footer')!
    expect(footer).toBeTruthy()
    for (const label of ['امکانات', 'دانلود', 'درباره', 'بازخورد']) {
      expect(within(footer).getAllByRole('link', { name: label }).length).toBe(1)
    }
    expect(within(footer).getByRole('link', { name: 'انتشارها' }).getAttribute('href')).toMatch(/\/releases$/)
    expect(within(footer).getByRole('link', { name: 'گیت‌هاب' }).getAttribute('href')).toContain('github.com/alexmarstondev/habitflow')
    expect(within(footer).getByRole('link', { name: 'گزارش خطا' }).getAttribute('href')).toMatch(/\/issues$/)
  })

  it('shows real application captures in window frames and switches them from the gallery', () => {
    const { container } = render(<LandingPage />)
    const shotImgs = [...container.querySelectorAll('img')].filter((img) =>
      (img.getAttribute('src') ?? '').startsWith('/images/zentra/screens/'))
    // Each of the five screens appears at least once (thumb + main/hero).
    for (const src of SHOT_SRCS) {
      expect(shotImgs.some((img) => img.getAttribute('src') === src), src).toBe(true)
    }
    // The hero and showcase screenshots are not placeholders or data URIs.
    for (const img of shotImgs) {
      expect(img.getAttribute('src')).toMatch(/^\/images\/zentra\/screens\/[a-z]+\.webp$/)
    }
    const main = container.querySelector('.lh-showcase__stage .lh-window__shot')!
    expect(main.getAttribute('src')).toBe(SHOT_SRCS[0])
    expect(main.getAttribute('alt')?.length).toBeGreaterThan(10)

    const thumbs = within(screen.getByRole('group', { name: 'انتخاب نمای برنامه' })).getAllByRole('button')
    expect(thumbs).toHaveLength(5)
    expect(container.querySelectorAll('[role="tablist"]')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'تمرکز' }))
    const swapped = container.querySelector('.lh-showcase__stage .lh-window__shot')
    expect(swapped?.getAttribute('src')).toBe(SHOT_SRCS[1])
    expect(swapped?.getAttribute('alt')?.length).toBeGreaterThan(10)
    expect(screen.getByRole('button', { name: 'تمرکز' })).toHaveAttribute('aria-pressed', 'true')
    expect(container.querySelector('.lh-showcase__caption')?.textContent).toContain('تایمر پومودورو')
  })

  it('announces only what the alpha ships and keeps nutrition clearly in beta', () => {
    const { container } = render(<LandingPage />)
    const alpha = container.querySelector('#alpha')!
    expect(alpha.textContent).toContain(desktopPkg!.version)
    // Every download link on the page points at the installer itself.
    for (const link of screen.getAllByRole('link', { name: /دانلود/ })) {
      const href = link.getAttribute('href') ?? ''
      if (href.includes('/download/v')) {
        expect(href).toContain(`/v${desktopPkg!.version}/Zentra-Setup-${desktopPkg!.version}.exe`)
      }
    }
    // The alpha's "not finished" list is honest about signing and beta status.
    expect(alpha.textContent).toContain('SmartScreen')
    expect(alpha.textContent).toContain('کالری‌شمار و تغذیه هنوز در مرحلهٔ بتاست')
    // The feature overview never claims a finished calorie logger.
    expect(container.querySelector('#features')?.textContent).toContain('کالری‌شمار و تغذیه هنوز در بتاست')
    // FAQ ships real answers, closed by default.
    const faq = container.querySelector('#faq')!
    expect(faq.querySelectorAll('details')).toHaveLength(7)
    expect(faq.querySelector('details')?.open).toBe(false)
    expect(faq.textContent).toContain('کالری‌شمار چه وضعی دارد؟')
  })
})
