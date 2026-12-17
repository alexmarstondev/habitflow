import { describe, expect, it } from 'vitest'

/**
 * Token-coverage guardrail (global animation system, HANDOFF 25).
 *
 * Two CSS defects shipped because nothing checked them: `--sp-9` was
 * referenced with no fallback and no definition anywhere, so the wizard's
 * rhythm chips computed `padding` to its initial value (0px — flat text on a
 * border), and the landing cards used a made-up `--motion-med` that only
 * worked via its `.3s` fallback, drifting off the motion scale. Both classes
 * of bug fail this file instead of relying on review.
 *
 * Rules:
 *  1. Every `var(--x)` in CSS with NO fallback must be defined in some CSS
 *     file or set from TS/TSX inline styles (`style={{ '--x': … }}` /
 *     `setProperty('--x', …)`). With a fallback, an undefined token is a
 *     deliberate progressive enhancement (e.g. `--preview-color`).
 *  2. Every `var(--motion-…)` / `var(--ease-…)` reference must name a token
 *     that is actually defined — motion is the single source of truth, so a
 *     made-up name (even with a fallback) fails.
 */

const RAW = import.meta.glob('/src/**/*.{ts,tsx,css}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const FILES = Object.keys(RAW)
const CSS_FILES = FILES.filter((file) => file.endsWith('.css'))
const SCRIPT_FILES = FILES.filter((file) => /\.(ts|tsx)$/.test(file) && !/\.test\./.test(file))

function read(file: string): string {
  return RAW[file] ?? ''
}

/** Custom-property definitions: `--name:` at the start of a declaration. */
function definedTokens(): Set<string> {
  const defined = new Set<string>()
  for (const file of CSS_FILES) {
    for (const match of read(file).matchAll(/(--[a-z0-9-]+)\s*:/g)) defined.add(match[1])
  }
  return defined
}

/** Tokens set at runtime from TS/TSX: `{'--x': …}` or `setProperty('--x', …)`. */
function runtimeTokens(): Set<string> {
  const set = new Set<string>()
  for (const file of SCRIPT_FILES) {
    const text = read(file)
    for (const match of text.matchAll(/'(--[a-z0-9-]+)'\s*:/g)) set.add(match[1])
    for (const match of text.matchAll(/"(--[a-z0-9-]+)"\s*:/g)) set.add(match[1])
    for (const match of text.matchAll(/setProperty\(\s*['"](--[a-z0-9-]+)['"]/g)) set.add(match[1])
  }
  return set
}

function cssVarRefs(): Array<{ file: string; line: number; token: string; hasFallback: boolean }> {
  const refs: Array<{ file: string; line: number; token: string; hasFallback: boolean }> = []
  for (const file of CSS_FILES) {
    const lines = read(file).split('\n')
    lines.forEach((line, index) => {
      for (const match of line.matchAll(/var\(\s*(--[a-z0-9-]+)\s*(,|\))/g)) {
        refs.push({ file, line: index + 1, token: match[1], hasFallback: match[2] === ',' })
      }
    })
  }
  return refs
}

describe('token coverage', () => {
  it('every fallback-less var() in CSS is defined or set from TS/TSX', () => {
    const defined = definedTokens()
    const runtime = runtimeTokens()
    const broken = cssVarRefs()
      .filter((ref) => !ref.hasFallback && !defined.has(ref.token) && !runtime.has(ref.token))
      .map((ref) => `${ref.file}:${ref.line} ${ref.token}`)
    expect(broken).toEqual([])
  })

  it('motion/ease var() references only use tokens the system defines', () => {
    const defined = definedTokens()
    const bad = cssVarRefs()
      .filter((ref) => /^--(motion|ease)-/.test(ref.token) && !defined.has(ref.token))
      .map((ref) => `${ref.file}:${ref.line} ${ref.token}`)
    expect(bad).toEqual([])
  })
})
