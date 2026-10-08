import { describe, expect, it } from 'vitest'

/**
 * Profile's audit finding was "XP restated in two places" — the hero subtitle
 * carried the streak while the stat tiles below carried it again, so one number
 * appeared twice on a single screen. This guard keeps the hero subtitle to XP
 * only, leaving the streak its own surface.
 */
const RAW = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const SRC = RAW['/src/views/Profile.tsx'] ?? ''

function heroSub() {
  const at = SRC.indexOf('className="profile-hero__sub"')
  expect(at, 'profile hero subtitle must exist').toBeGreaterThan(-1)
  return SRC.slice(at, SRC.indexOf('</p>', at))
}

describe('Profile hero does not duplicate the streak', () => {
  it('keeps the streak out of the hero subtitle', () => {
    const sub = heroSub()
    expect(sub).not.toContain('checkin_streak')
    expect(sub).not.toContain('روز استریک')
    // XP and the distance to the next level stay: that is what the hero is for.
    expect(sub).toContain('level.xp_total')
    expect(sub).toContain('level.xp_for_next')
  })

  it('still gives the streak a dedicated surface in the stat tiles', () => {
    // The number must not vanish, only stop being said twice.
    expect(SRC).toMatch(/stat-tile[^]*?checkin_streak\.current/)
  })
})

/**
 * "Who am I?" is Profile's question. The stat tiles answer "how much", so the
 * page now also states the record — tenure, perfect days, best streak,
 * achievements unlocked — in one sentence. Each clause is gated on a real
 * number, so a new account gets silence rather than a flattering invention.
 */
describe('Profile identity line', () => {
  function memo() {
    const at = SRC.indexOf('const identity = useMemo')
    expect(at, 'identity must be derived from state').toBeGreaterThan(-1)
    return SRC.slice(at, SRC.indexOf('}, [profile.joined_at', at))
  }

  it('builds only from real server numbers', () => {
    const fn = memo()
    for (const source of ['profile.joined_at', 'perfect_days.total', 'checkin_streak.best', 'achievements']) {
      expect(fn, `identity must not invent ${source}`).toContain(source)
    }
  })

  it('says nothing when the record is empty', () => {
    expect(memo()).toContain("if (parts.length === 0) return ''")
  })

  it('renders only when there is a line to show', () => {
    expect(SRC).toMatch(/\{identity && /)
    // Above the XP bar: the record is why the level matters.
    expect(SRC.indexOf('profile-identity')).toBeLessThan(SRC.indexOf('className="progress-line"'))
  })
})