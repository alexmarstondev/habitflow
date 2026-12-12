import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SiteRoute from '../pages/Landing/SitePages'

/**
 * The public site's inner pages. Two things must never regress:
 * 1. The Download page's version is the installer's own version — a stale
 *    number there would send people to the wrong build.
 * 2. The Feedback form does nothing until there is something to send, and
 *    then it hands the visitor a real pre-filled GitHub issue — no dead
 *    button, no silent submission.
 */

// The desktop package.json is the source of truth for the installer's
// version. Read through import.meta.glob so the app's typecheck (browser
// types only, no node typings) still covers this file.
const desktopModules = import.meta.glob<{ version: string }>(
  '../../../desktop/package.json', { eager: true, import: 'default' }
)
const desktopPkg = Object.values(desktopModules)[0]

describe('public site pages', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['features', /هر چه لازم داری/],
    ['download', /دانلود زنترا برای ویندوز/],
    ['about', /دفتر روزانه‌ای که با تو روراست است/],
    ['feedback', /چیزی دیدی/],
  ] as const)('renders the %s page with its own heading', (view, heading) => {
    render(<SiteRoute view={view} />)
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeTruthy()
    // Every page carries the shared chrome: the footer's four site links.
    for (const label of ['امکانات', 'دانلود', 'درباره', 'بازخورد']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0)
    }
  })

  it('advertises the exact version of the desktop installer', () => {
    expect(desktopPkg?.version, 'desktop/package.json must be reachable').toMatch(/^\d+\.\d+\.\d+/)
    render(<SiteRoute view="download" />)
    expect(screen.getByText(desktopPkg!.version)).toBeTruthy()
  })

  it('hands the visitor the installer file itself, not the releases page', () => {
    render(<SiteRoute view="download" />)
    const cta = screen.getByRole('link', { name: /دانلود نسخهٔ آلفا/ })
    const href = cta.getAttribute('href') ?? ''
    // One click must start a download: /releases/download/v<tag>/<file> is
    // answered by GitHub's CDN with an attachment — no releases page, no
    // second click. A bare /releases link is exactly what must not come back.
    expect(href).toMatch(/\/releases\/download\/v[^/]+\/Zentra-Setup-[^/]+\.exe$/)
    // The tag and the file name carry the installer's own version, so the
    // link can never point at an older build than the page advertises.
    expect(href).toContain(`/v${desktopPkg!.version}/`)
    expect(href).toContain(`Zentra-Setup-${desktopPkg!.version}.exe`)
    // Same-tab: the download starts without a blank tab appearing.
    expect(cta.getAttribute('target')).toBeNull()
  })

  it('keeps the feedback submit disabled until there is text, then opens a pre-filled issue', () => {
    const open = vi.fn()
    vi.stubGlobal('open', open)
    render(<SiteRoute view="feedback" />)

    const submit = screen.getByRole('button', { name: 'باز کردن در گیت‌هاب' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('توضیح'), { target: { value: 'صفحهٔ خانه روی موبایل می‌لغزد.' } })
    expect((submit as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(submit)
    expect(open).toHaveBeenCalledTimes(1)
    const url = String(open.mock.calls[0][0])
    expect(url).toContain('/issues/new?')
    expect(url).toContain(encodeURIComponent('صفحهٔ خانه روی موبایل می‌لغزد.'))
  })
})
