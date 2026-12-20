/**
 * "What's new" — release highlights shown once per version.
 *
 * Three things must never regress:
 *  1. the dialog announces the build the installer actually has (the version
 *     comes from desktop/package.json, so a bumped installer can never be
 *     announced with a stale number);
 *  2. dismissing a version is remembered, and a blocked store means "ask
 *     again" rather than a crash;
 *  3. the announcement describes shipped features only and carries an English
 *     translation for every string it renders.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsPage from '../views/SettingsPage'
import { WhatsNewDialog } from '../components/WhatsNewDialog'
import {
  CURRENT_WHATS_NEW_VERSION, SEEN_KEY, WHATS_NEW,
  currentWhatsNew, markWhatsNewSeen, readSeenVersion, unseenWhatsNew,
  type SeenStore, type WhatsNewRelease,
} from '../lib/whatsNew'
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

// desktop/package.json is the installer's own version (same pattern as
// sitePages.test.tsx; import.meta.glob keeps the browser typecheck happy).
const desktopModules = import.meta.glob<{ version: string }>(
  '../../../desktop/package.json', { eager: true, import: 'default' }
)
const desktopPkg = Object.values(desktopModules)[0]

function fakeStore(initial: Record<string, string> = {}): SeenStore & { data: Record<string, string> } {
  const data = { ...initial }
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = value },
  }
}

const noop = () => undefined

describe('what’s-new data', () => {
  it('announces exactly the version the installer ships', () => {
    expect(CURRENT_WHATS_NEW_VERSION).toBe(desktopPkg.version)
    expect(currentWhatsNew()?.version).toBe(desktopPkg.version)
  })

  it('is newest-first and the current build is the newest entry', () => {
    expect(WHATS_NEW[0]?.version).toBe(CURRENT_WHATS_NEW_VERSION)
    const versions = WHATS_NEW.map((release) => release.version)
    expect(new Set(versions).size).toBe(versions.length)
  })

  it('describes shipped features with the alpha caveat intact', () => {
    const release = WHATS_NEW[0] as WhatsNewRelease
    expect(release.note).toMatch(/آلفا/)
    expect(release.label.length).toBeGreaterThan(0)
    expect(release.items.length).toBeGreaterThanOrEqual(4)
    for (const item of release.items) {
      expect(item.title.length).toBeGreaterThan(0)
      expect(item.body.length).toBeGreaterThan(0)
    }
    const titles = release.items.map((item) => item.title)
    expect(new Set(titles).size).toBe(titles.length)
    // The nutrition entry must not promise a tracker that regular users lack.
    const nutrition = release.items.find((item) => item.icon === 'nutrition')
    expect(nutrition?.body).toMatch(/پیش‌نمایش خواندنی/)
  })

  it('has an English entry for every string it can render', () => {
    const rendered = [
      'چه خبر زنترا؟',
      'چه خبر در {0}؟',
      'متوجه شدم',
      ...(WHATS_NEW.flatMap((release) => [
        release.label,
        release.note,
        ...release.items.flatMap((item) => [item.title, item.body]),
      ])),
    ]
    // The dictionary is a literal object type; index it as a plain map.
    const dict = en as Record<string, string>
    for (const key of rendered) {
      expect(dict[key], `missing en entry for: ${key}`).toBeTruthy()
    }
  })
})

describe('seen bookkeeping', () => {
  beforeEach(() => localStorage.removeItem(SEEN_KEY))

  it('offers the newest release until it is dismissed', () => {
    const newest = WHATS_NEW[0] as WhatsNewRelease
    expect(unseenWhatsNew(null)).toBe(newest)
    expect(unseenWhatsNew(newest.version)).toBeNull()
    // A stale seen value must never drag an older announcement back up.
    expect(unseenWhatsNew('0.0.0-ancient')).toBe(newest)
    expect(unseenWhatsNew(null, [])).toBeNull()
  })

  it('round-trips through the store', () => {
    const store = fakeStore()
    expect(readSeenVersion(store)).toBeNull()
    markWhatsNewSeen(CURRENT_WHATS_NEW_VERSION, store)
    expect(store.data[SEEN_KEY]).toBe(CURRENT_WHATS_NEW_VERSION)
    expect(readSeenVersion(store)).toBe(CURRENT_WHATS_NEW_VERSION)
    expect(unseenWhatsNew(readSeenVersion(store))).toBeNull()
  })

  it('survives a blocked or missing store without throwing', () => {
    const broken: SeenStore = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
    }
    expect(readSeenVersion(broken)).toBeNull()
    expect(() => markWhatsNewSeen('1.2.3', broken)).not.toThrow()
    expect(readSeenVersion(null)).toBeNull()
    expect(() => markWhatsNewSeen('1.2.3', null)).not.toThrow()
    expect(unseenWhatsNew(readSeenVersion(broken))).toBe(WHATS_NEW[0])
  })
})

describe('WhatsNewDialog', () => {
  const release = WHATS_NEW[0] as WhatsNewRelease

  it('renders the release with its items, note and one clear action', () => {
    render(<WhatsNewDialog release={release} onDismiss={noop} />)
    expect(screen.getByRole('dialog', { name: /0\.1\.0-alpha\.1/ })).toBeTruthy()
    expect(screen.getByText(release.label)).toBeTruthy()
    for (const item of release.items) {
      expect(screen.getByText(item.title)).toBeTruthy()
      expect(screen.getByText(item.body)).toBeTruthy()
    }
    // Every row carries its lucide icon — no emoji-as-icons.
    expect(document.querySelectorAll('.whats-new__icon')).toHaveLength(release.items.length)
    expect(screen.getByText(release.note)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'متوجه شدم' })).toBeTruthy()
  })

  it('reports the dismissal from the action and from the close button', () => {
    const onDismiss = vi.fn()
    render(<WhatsNewDialog release={release} onDismiss={onDismiss} />)
    fireEvent.click(screen.getByRole('button', { name: 'متوجه شدم' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'بستن' }))
    expect(onDismiss).toHaveBeenCalledTimes(2)
  })

  it('escapes through the dialog contract (Escape closes)', () => {
    const onDismiss = vi.fn()
    render(<WhatsNewDialog release={release} onDismiss={onDismiss} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onDismiss).toHaveBeenCalled()
  })
})

describe('settings entry point', () => {
  beforeEach(() => localStorage.removeItem(SEEN_KEY))

  it('offers «چه خبر زنترا؟» in درباره and announces it through the zentra:whats-new event', () => {
    const listener = vi.fn()
    window.addEventListener('zentra:whats-new', listener)
    render(<SettingsPage collapsed={false} onCollapseChange={noop} />)
    const button = screen.getByRole('button', { name: /چه خبر زنترا؟/ })
    fireEvent.click(button)
    expect(listener).toHaveBeenCalledTimes(1)
    window.removeEventListener('zentra:whats-new', listener)
  })
})
