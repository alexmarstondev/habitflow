/**
 * i18n: the language switch and the runtime English layer.
 *
 * Persian is the source of truth in the DOM; English is applied on top by
 * i18n/runtime (exact match → whitespace-preserving trimmed match → {n}
 * pattern match) and re-applied by a MutationObserver as React mutates.
 * Default stays Persian, so every other test file runs untouched.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsPage from '../views/SettingsPage'
import { getLang, setLang, startI18n } from '../i18n/runtime'
import en from '../i18n/en'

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

describe('language choice', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('defaults to Persian and stamps fa/rtl on the document', async () => {
    expect(getLang()).toBe('fa')
    await startI18n()
    expect(document.documentElement.lang).toBe('fa')
    expect(document.documentElement.dir).toBe('rtl')
  })

  it('persists the choice', () => {
    setLang('en')
    expect(getLang()).toBe('en')
    setLang('fa')
    expect(getLang()).toBe('fa')
  })

  it('offers an English switch in Settings, off by default', () => {
    render(<SettingsPage collapsed={false} onCollapseChange={noop} />)
    const sw = screen.getByRole('switch', { name: 'زبان انگلیسی' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
  })

  it('persists a switch flip (the reload boots into it)', () => {
    render(<SettingsPage collapsed={false} onCollapseChange={noop} />)
    fireEvent.click(screen.getByRole('switch', { name: 'زبان انگلیسی' }))
    expect(getLang()).toBe('en')
    // jsdom cannot reload; put the default back for the rest of the file.
    setLang('fa')
  })
})

describe('english mode', () => {
  beforeEach(async () => {
    localStorage.setItem('zentra_lang_v1', 'en')
    // First call in this file activates the observer + dictionary (the Persian
    // tests above never start it); later calls only re-stamp <html>.
    await startI18n()
  })

  it('stamps ltr on the document', () => {
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
  })

  it('translates text, attributes, whitespace edges and hardcoded rtl', async () => {
    const fixture = document.createElement('div')
    fixture.innerHTML =
      '<span>ذخیره شد</span><span> ذخیره شد </span><div dir="rtl"><p title="امروز">x</p></div>'
    document.body.appendChild(fixture)
    await waitFor(() => {
      expect(fixture.querySelectorAll('span')[0].textContent).toBe('Saved')
      expect(fixture.querySelectorAll('span')[1].textContent).toBe(' Saved ')
      expect(fixture.querySelector('div')?.getAttribute('dir')).toBe('ltr')
      expect(fixture.querySelector('p')?.getAttribute('title')).toBe('Today')
    })
    fixture.remove()
  })

  it('translates nodes added after boot (MutationObserver)', async () => {
    const node = document.createElement('div')
    document.body.appendChild(node)
    node.textContent = 'چیزی پیدا نشد'
    await waitFor(() => expect(node.textContent).toBe('Nothing found'))
    node.remove()
  })

  it('fills {n} patterns from interpolated values', async () => {
    const node = document.createElement('div')
    node.textContent = 'پیشرفت امروز: 3 از 5'
    document.body.appendChild(node)
    await waitFor(() => expect(node.textContent).toBe("Today's progress: 3 of 5"))
    node.remove()
  })

  it('keeps contract copy verbatim in the dictionary', () => {
    // The footer dedication stays verbatim; the switch label is a fixed key.
    expect(en['تقدیم به M 💜']).toBe('تقدیم به M 💜')
    expect(en['زبان انگلیسی']).toBe('English language')
  })
})
