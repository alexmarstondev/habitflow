/**
 * Runtime English layer — the i18n seam.
 *
 * The source (and therefore every test) stays Persian; English is a lazy-loaded
 * dictionary applied to the DOM: exact match first, then `{n}`-pattern match
 * for strings React interpolated, then a whitespace-preserving trimmed lookup
 * (JSX collapses multi-line text, and single-line text keeps its spaces).
 * A MutationObserver re-applies the layer as React mutates the tree, and flips
 * the few hardcoded `dir="rtl"` shells to `ltr`.
 *
 * The language choice persists in `zentra_lang_v1`; the pre-paint boot script
 * in index.html mirrors `applyLangMeta` before React mounts so an English
 * session never flashes RTL. Switching languages reloads — Persian is the
 * source of truth in the DOM, so there is nothing to translate back.
 */

export type Lang = 'fa' | 'en'

const LANG_KEY = 'zentra_lang_v1'
const PERSIAN = /[\u0600-\u06FF]/
const SLOT = /\{\d+\}/
// Global twin for String.replace — a non-global SLOT would fill only the
// first slot and leave {1}, {2} … literal.
const SLOT_G = /\{\d+\}/g
const TRANSLATED_ATTRS = ['aria-label', 'placeholder', 'title', 'alt'] as const

type Dict = Record<string, string>
type Pattern = { re: RegExp; to: string }

let dict: Dict | null = null
let patterns: Pattern[] = []
let observer: MutationObserver | null = null

export function getLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'fa'
  } catch {
    return 'fa'
  }
}

export function setLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    /* private mode — the choice still applies for this session */
  }
}

/** `<html lang>` + direction; index.html's boot script does the same pre-paint. */
export function applyLangMeta(lang: Lang): void {
  const root = document.documentElement
  root.lang = lang
  root.dir = lang === 'en' ? 'ltr' : 'rtl'
}

/** Persist the choice and reload: fresh boot picks the language up pre-paint. */
export function switchLang(next: Lang): void {
  if (next === getLang()) return
  setLang(next)
  window.location.reload()
}

function patternToRegExp(key: string): RegExp {
  const parts = key.split(SLOT).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(`^${parts.join('(.+?)')}$`)
}

async function loadDict(): Promise<Dict> {
  if (!dict) {
    dict = (await import('./en')).default
    patterns = Object.entries(dict)
      .filter(([key]) => SLOT.test(key))
      .sort(([a], [b]) => b.length - a.length)
      .map(([key, to]) => ({ re: patternToRegExp(key), to }))
  }
  return dict
}

/** null = leave this string alone (it is already English, or not in the dict). */
function translate(text: string): string | null {
  if (!dict || !PERSIAN.test(text)) return null
  const direct = dict[text]
  if (direct !== undefined) return direct
  const trimmed = text.trim()
  const edge = trimmed && trimmed !== text ? text.indexOf(trimmed) : -1
  if (edge >= 0) {
    const hit = dict[trimmed]
    if (hit !== undefined) return text.slice(0, edge) + hit + text.slice(edge + trimmed.length)
  }
  const source = edge >= 0 ? trimmed : text
  for (const pattern of patterns) {
    const match = pattern.re.exec(source)
    if (match) {
      let index = 0
      const filled = pattern.to.replace(SLOT_G, () => match[++index] ?? '')
      return edge >= 0 ? text.slice(0, edge) + filled + text.slice(edge + trimmed.length) : filled
    }
  }
  return null
}

function translateText(node: Node): void {
  if (node.nodeType !== Node.TEXT_NODE) return
  const text = (node as Text).data
  const out = translate(text)
  if (out !== null && out !== text) (node as Text).data = out
}

function translateElement(el: Element): void {
  for (const attr of TRANSLATED_ATTRS) {
    const value = el.getAttribute(attr)
    if (value === null) continue
    const out = translate(value)
    if (out !== null && out !== value) el.setAttribute(attr, out)
  }
  // English flows left-to-right; a few shells hardcode dir="rtl".
  if (el.getAttribute('dir') === 'rtl') el.setAttribute('dir', 'ltr')
}

function translateTree(node: Node): void {
  if (node.nodeType === Node.TEXT_NODE) {
    translateText(node)
    return
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return
  translateElement(node as Element)
  for (const child of (node as Element).childNodes) translateTree(child)
}

function onMutations(mutations: MutationRecord[]): void {
  for (const mutation of mutations) {
    if (mutation.type === 'characterData') translateText(mutation.target)
    else if (mutation.type === 'attributes') translateElement(mutation.target as Element)
    else for (const added of mutation.addedNodes) translateTree(added)
  }
}

/**
 * Boot: set `<html>` metadata always; in English, observe the DOM *before*
 * the dictionary chunk resolves so nothing React commits in between is missed
 * (the full pass below picks up whatever landed while the import was in flight).
 */
export async function startI18n(): Promise<void> {
  const lang = getLang()
  applyLangMeta(lang)
  if (lang !== 'en' || observer) return
  observer = new MutationObserver(onMutations)
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...TRANSLATED_ATTRS, 'dir'],
  })
  await loadDict()
  translateTree(document.body)
  // The document <title> lives outside body — translate it too.
  const title = translate(document.title)
  if (title !== null) document.title = title
}
