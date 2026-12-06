import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import SiteRoute from '../pages/Landing/SitePages'

/**
 * The public site's inner pages. Two things must never regress:
 * 1. The Download page's version is the installer's own version — a stale
 *    number there would send people to the wrong build.
 * 2. The Feedback form does nothing until there is something to send, and
 *    then it hands the visitor a real pre-filled GitHub issue — no dead
 *    button, no silent submission.
 */

const desktopPkg = JSON.parse(
  readFileSync(resolve(__dirname, '../../../desktop/package.json'), 'utf8')
) as { version: string }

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
    render(<SiteRoute view="download" />)
    expect(screen.getByText(desktopPkg.version)).toBeTruthy()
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
