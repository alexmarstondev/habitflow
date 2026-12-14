import { describe, expect, it } from 'vitest'

/**
 * Section 7 / Section 8 guardrails (Stage 2).
 *
 * Section 7 requires that every page be composed from one canonical primitive
 * set, that colour stay inside theme tokens, and that native browser controls
 * not reappear. Section 23 item 1 makes "no bespoke one-off buttons/cards" a
 * per-page QA gate. These tests turn those rules into something that fails a
 * build instead of relying on review, so the later page stages cannot drift.
 *
 * The hex budgets are a baseline, not a target: they freeze today's known
 * exceptions (theme definitions, brand SVGs, alpha masks, decorative palettes)
 * so any NEW hardcoded colour fails. Raising a number is a deliberate act that
 * shows up in review.
 */

const RAW = import.meta.glob('/src/**/*.{ts,tsx,css}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const FILES = Object.keys(RAW).map((file) => file.replace(/^\/src\//, ''))
const SOURCE = FILES.filter((file) => /\.(ts|tsx|css)$/.test(file) && !/\.test\./.test(file))

function read(file: string): string {
  return RAW[`/src/${file}`] ?? ''
}

function hexCount(text: string): number {
  let total = 0
  for (const match of text.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
    const index = match.index ?? 0
    const lineStart = text.lastIndexOf('\n', index) + 1
    if (!text.slice(lineStart, index).includes('var(--')) total += 1
  }
  return total
}

const CSS_HEX_BUDGET: Record<string, number> = {
  'App.css': 4,
  // 819 -> 823: the four metric hues (focus/habits/calories/checklist) and their
  // soft alpha tints, added so each domain's ring reads as its own metric rather
  // than four identical green circles. These are token definitions in the theme
  // layer, the same category as the accent they sit beside - not a page-level
  // hardcoded colour, which is what this budget exists to catch.
  // 823 -> 827: the «چشم شکار» (manhunt) theme block — same category, a new
  // theme's token definitions plus its shell/sidebar treatment.
  'themes.css': 827,
  // Per-theme atmospheric tints: one hue per theme so a wallpaper is scrimmed
  // in that theme's own colour rather than a neutral grey. This is a theme
  // definition, the same category as the accent it sits beside.
  'themes.atmosphere.css': 19,
  // Eight `#000` stops across four mask gradients on the Home welcome
  // artwork. These are alpha channels — they define where the illustration
  // fades out — and there is no token for an opaque mask stop. Same reasoning
  // as the old wallpaper.css entry.
  'views/Dashboard.css': 8,
  'ui.css': 5,
  'views/Profile.css': 2,
}

const TS_HEX_BUDGET: Record<string, number> = {
  'App.tsx': 2,
  'components/HabitWizard/HabitWizard.tsx': 8,
  'lib/habitCategories.ts': 6,
  'lib/habitIcons.ts': 12,
  'lib/telegram.ts': 1,
  'lib/theme.ts': 76,
  'views/ActivityPage.tsx': 5,
  'views/LoginView.tsx': 4,
}

// Section 7, "Primitives to standardize" — one canonical file each.
const SECTION7_PRIMITIVES: Record<string, string> = {
  Button: 'components/ui/Button.tsx',
  IconButton: 'components/ui/IconButton.tsx',
  Input: 'components/ui/Input.tsx',
  Select: 'components/ui/Select.tsx',
  Switch: 'components/ui/Switch.tsx',
  Tabs: 'components/ui/Tabs.tsx',
  SegmentedControl: 'components/ui/SegmentedControl.tsx',
  Modal: 'components/ui/Modal.tsx',
  Toast: 'components/ui/Toast.tsx',
  EmptyState: 'components/ui/EmptyState.tsx',
  Skeleton: 'components/ui/Skeleton.tsx',
  ProgressBar: 'components/ui/ProgressBar.tsx',
  ProgressRing: 'components/ui/ProgressRing.tsx',
  Avatar: 'components/ui/Avatar.tsx',
  Badge: 'components/ui/Badge.tsx',
  StatBlock: 'components/ui/StatBlock.tsx',
  ChartLine: 'components/ui/ChartLine.tsx',
  ListRow: 'components/ui/ListRow.tsx',
  SectionHeader: 'components/ui/SectionHeader.tsx',
  ErrorState: 'components/ui/ErrorState.tsx',
}

// Moved out of components/ root into components/ui/. Stage 2 relocated the
// first five; ErrorState was left behind and was completed in Milestone 2.
const RELOCATED = ['Avatar', 'EmptyState', 'ProgressRing', 'NumberStepper', 'MagneticButton', 'ErrorState']

function assertHexBudget(budget: Record<string, number>, scope: string): void {
  const offenders: string[] = []
  for (const file of SOURCE) {
    const isCss = file.endsWith('.css')
    if (isCss !== scope.endsWith('.css')) continue
    const count = hexCount(read(file))
    const allowed = budget[file]
    if (allowed === undefined) {
      if (count > 0) offenders.push(`${file}: ${count} hardcoded colour(s), file not in the budget`)
    } else if (count > allowed) {
      offenders.push(`${file}: ${count} > budget ${allowed}`)
    }
  }
  expect(offenders, 'new hardcoded colours — use theme tokens (Section 7)').toEqual([])
}

describe('Section 7 — design system', () => {
  it('every canonical primitive has exactly one shared implementation', () => {
    const missing = Object.entries(SECTION7_PRIMITIVES).filter(([, file]) => !FILES.includes(file))
    expect(missing, 'Section 7 primitives must exist in components/ui').toEqual([])
  })

  it('keeps the five relocated primitives in components/ui with no stale imports', () => {
    for (const name of RELOCATED) {
      expect(FILES).toContain(`components/ui/${name}.tsx`)
      const stale = SOURCE.filter((file) => {
        const text = read(file)
        return text.includes(`components/${name}'`) || text.includes(`components/${name}"`)
      })
      expect(stale, `nothing may import ${name} from its old location`).toEqual([])
    }
  })

  it('adds no hardcoded colour to stylesheets', () => {
    assertHexBudget(CSS_HEX_BUDGET, '.css')
  })

  it('adds no hardcoded colour to TypeScript', () => {
    assertHexBudget(TS_HEX_BUDGET, '.tsx')
  })

  it('never reverts Select to a native <select>', () => {
    const offenders = SOURCE.filter((file) => {
      if (!file.endsWith('.tsx')) return false
      return /<select[\s>]/.test(read(file).replace(/\/\*[\s\S]*?\*\//g, ''))
    })
    expect(offenders, 'Section 7 requires the custom Select, not a native control').toEqual([])
  })

  it('never reverts to native date or checkbox inputs', () => {
    const offenders = SOURCE.filter((file) => {
      if (!file.endsWith('.tsx')) return false
      return /<input\b[^>]*\btype="(date|checkbox)"/.test(read(file).replace(/\/\*[\s\S]*?\*\//g, ''))
    })
    expect(offenders, 'Section 7 forbids default date pickers and checkboxes').toEqual([])
  })
})

describe('honest empty states', () => {
  /**
   * A bare em dash sitting in a bold metric slot is indistinguishable from a
   * failed render — the user cannot tell "no data yet" from "this is broken".
   * Every place that renders a metric next to a large number must go through
   * <StatValue>, which turns a dash into a real Persian empty state.
   */
  it('never renders a bare dash as a stat value', async () => {
    const { isEmptyStat, NO_DATA } = await import('../components/ui/statValue.helpers')
    const { StatValue } = await import('../components/ui/StatValue')

    expect(isEmptyStat('—')).toBe(true)
    expect(isEmptyStat(null)).toBe(true)
    expect(isEmptyStat('123')).toBe(false)
    expect(NO_DATA.trim()).not.toBe('')

    // The component is the single place that decides how absence is shown.
    const { createElement } = await import('react')
    const { render } = await import('@testing-library/react')
    const el = (value: unknown) => createElement(StatValue as never, { value })
    expect(render(el('—')).container.textContent).toContain(NO_DATA)
    expect(render(el(12)).container.textContent).toContain('12')
  })

  it('keeps the dash out of bold value slots in the UI source', () => {
    const offenders = SOURCE.filter((file) => {
      if (!file.endsWith('.tsx')) return false
      const source = read(file).replace(/\/\*[\s\S]*?\*\//g, '')
      // <b> ... '—' ... </b> — a dash as the rendered value of a large number.
      return /<b\b[^>]*>[^<]*['"`](—|–)['"`]/.test(source)
    })
    expect(offenders, 'bold value slots must use StatValue, not a bare dash').toEqual([])
  })
})
