import { describe, expect, it } from 'vitest'

/**
 * Shared-UI invariants (directive section 7).
 *
 * The previous cleanup passes fixed these classes of defect by hand, one
 * file at a time, and nothing stopped them from returning. These rules fail
 * the moment a view reintroduces a browser-default control, a hand-rolled
 * duplicate of a primitive, or a primitive that quietly becomes dead code.
 *
 * Sources are read through Vite's own glob API rather than fs, so the test
 * needs no Node types and the app's browser type environment stays intact.
 */

const RAW = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const isUiPrimitive = (path: string) => path.includes('/components/ui/')
// The scan must skip test files: this file contains the very patterns it hunts for.
const isTestFile = (path: string) => path.includes('/src/test/')

const entries = Object.entries(RAW).filter(([path]) => !isTestFile(path))
const productSources = entries.filter(([path]) => !isUiPrimitive(path))
const uiSources = entries.filter(([path]) => isUiPrimitive(path))

/** `file:line` for each non-comment line matching `pattern`. */
function matches(pattern: RegExp, sources: [string, string][]): string[] {
  const hits: string[] = []
  for (const [path, content] of sources) {
    content.split(/\r?\n/).forEach((line, index) => {
      const trimmed = line.trim()
      if (trimmed.startsWith('*') || trimmed.startsWith('//') || trimmed.startsWith('/*')) return
      if (pattern.test(line)) hits.push(`${path}:${index + 1}`)
    })
  }
  return hits
}

describe('shared UI invariants', () => {
  it('uses no native select: the custom Select listbox is the only one', () => {
    expect(matches(/<select[\s>]/, entries)).toEqual([])
  })

  it('uses no native checkbox or radio inputs', () => {
    expect(matches(/type="(checkbox|radio)"/, entries)).toEqual([])
  })

  it('declares role="progressbar" only inside the ProgressBar primitive', () => {
    const hits = matches(/role="progressbar"/, productSources)
      .filter((hit) => !hit.includes('/components/ui/ProgressBar'))
    expect(hits).toEqual([])
  })

  it('declares role="tablist" only inside SegmentedControl or Tabs', () => {
    const hits = matches(/role="tablist"/, productSources)
      .filter((hit) => !hit.includes('/components/ui/SegmentedControl') && !hit.includes('/components/ui/Tabs'))
    expect(hits).toEqual([])
  })

  it('never falls back to browser confirm/alert/prompt dialogs', () => {
    expect(matches(/window\.(confirm|alert|prompt)\(/, entries)).toEqual([])
  })

  it('gives every raw input/textarea an accessible name', () => {
    // A raw `<input` in product code must carry aria-label/aria-labelledby (the
    // attributes may sit on the following JSX lines, so a short window is
    // scanned). The labelled `Input`/`TextArea` primitives are excluded by
    // matching only lowercase tags. A browser sweep (Stage 1) found five
    // unlabeled inputs on checklist/focus/connections/settings — this keeps
    // that class of defect out.
    const offenders: string[] = []
    for (const [path, content] of productSources) {
      const lines = content.split(/\r?\n/)
      lines.forEach((line, index) => {
        if (!/<(input|textarea)\s/.test(line)) return
        const window = lines.slice(index, index + 9).join('\n')
        if (!/aria-(label|labelledby)=|<label/.test(window)) offenders.push(`${path}:${index + 1}`)
      })
    }
    expect(offenders).toEqual([])
  })

  it('defines no @keyframes name twice in the same file', () => {
    // A repeated name inside one file means one of the two bodies is dead: CSS
    // keeps only the last, so the earlier copy is pure confusion. (The same
    // name in two different files is fine - cascade order is meaningful.)
    const cssFiles = import.meta.glob('/src/**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    const offenders: string[] = []
    for (const [path, css] of Object.entries(cssFiles)) {
      const names = [...css.matchAll(/@keyframes\s+([A-Za-z0-9_-]+)/g)].map((match) => match[1])
      const repeated = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))]
      if (repeated.length) offenders.push(`${path}: ${repeated.join(', ')}`)
    }
    expect(offenders).toEqual([])
  })

  it('uses no emoji as UI icons', () => {
    // Only true pictographic emoji count. Typographic marks (check, star, heart)
    // are part of the product's text voice and stay allowed.
    //
    // Four deliberate exceptions, all content rather than chrome: theme
    // swatches (theme identity is frozen by the directive), the avatar-icon
    // picker (the emoji ARE the user's chosen content), and the
    // "تقدیم به M 💜" dedication the product requires verbatim — in the
    // sidebar, and on mobile (no sidebar exists there) in App.tsx.
    const allowed: Record<string, RegExp> = {
      '/src/lib/theme.ts': /emoji:/,
      '/src/shell/Sidebar.tsx': /تقدیم به M/,
      '/src/App.tsx': /تقدیم به M/,
      '/src/views/Profile.tsx': /AVATAR_ICON_CHOICES/,
      // The English dictionary carries the dedication verbatim (it is contract
      // copy, not an icon); that is the only in-range emoji it may contain.
      '/src/i18n/en.ts': /تقدیم به M/,
    }
    const emoji = /[\u{1F300}-\u{1FAFF}]/u
    const offenders: string[] = []
    for (const [path, content] of entries) {
      const exemption = allowed[path]
      content.split(/\r?\n/).forEach((line, index) => {
        if (!emoji.test(line)) return
        if (exemption?.test(line)) return
        offenders.push(`${path}:${index + 1}`)
      })
    }
    expect(offenders).toEqual([])
  })

  it('has no unused primitive in components/ui (dead-code guard)', () => {
    // Only exported components count as primitives; the directory also holds
    // lowercase internal helpers (chart parts, motion utils) that are imported
    // under a different name and would only produce false positives here.
    const primitives = uiSources
      .map(([path]) => path.split('/').pop()!.replace(/\.tsx?$/, ''))
      .filter((name) => /^[A-Z]/.test(name))
    const consumers = entries.map(([, content]) => content).join('\n')
    const unused = primitives.filter((name) => !new RegExp(`\\b${name}\\b`).test(consumers))
    expect(unused).toEqual([])
  })
})