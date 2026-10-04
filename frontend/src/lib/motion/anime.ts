/**
 * ZENTRA motion foundation — Anime.js ownership: micro-interactions only.
 *
 * Pages call THESE helpers; they never import `animejs` directly. The split
 * keeps one animation owner per element (see docs/references/animejs.md):
 * Anime = numbers, micro-feedback, SVG draws, small reveals.
 * lib/viewTransition = page/layout transitions. CSS = hover/focus.
 */
import { useEffect, useRef } from 'react'
import { animate, createTimeline, stagger, svg } from 'animejs'
import type { StaggerParams } from 'animejs'
import { prefersReducedMotion } from '../viewTransition'

/** ≈ cubic-bezier(.22, 1, .36, 1) — the house ease (same curve as pageEnter). */
const EASE = 'out(3)'

type NumberOptions = {
  duration?: number
  /** Persian (or any) formatter applied on every frame. */
  format?: (value: number) => string
  /** Also called once with the final value so state can settle. */
  onDone?: (value: number) => void
}

/**
 * Staggered fade/rise for a set of elements (list rows, stat cells).
 * No-op under reduced motion — final state is already painted.
 */
export function animatePageEnter(target: string | Element[], options: { delayStep?: number; duration?: number } = {}) {
  if (prefersReducedMotion()) return
  animate(target, {
    opacity: [0, 1],
    y: [10, 0],
    duration: options.duration ?? 380,
    delay: stagger(options.delayStep ?? 45),
    ease: EASE,
  })
}

/**
 * Count a number up inside an element (or drive a callback per frame).
 * Formats through `format` so Persian digits stay Persian.
 */
export function animateNumber(
  from: number,
  to: number,
  element: Element | null,
  options: NumberOptions = {},
) {
  const apply = options.format ?? ((value: number) => String(Math.round(value)))
  if (!element) {
    options.onDone?.(to)
    return
  }
  if (prefersReducedMotion()) {
    element.textContent = apply(to)
    options.onDone?.(to)
    return
  }
  const proxy = { value: from }
  animate(proxy, {
    value: to,
    duration: options.duration ?? 650,
    ease: EASE,
    onUpdate: () => { element.textContent = apply(proxy.value) },
    onComplete: () => { element.textContent = apply(to); options.onDone?.(to) },
  })
}

/**
 * Fill a bar element (0–1) with a soft settle by driving its inline width.
 * NOTE: the app's existing bars (Habits, Checklist, ProgressBar…) already
 * transition width in CSS — those stay CSS-owned; this helper is for
 * JS-driven surfaces that need an explicit programmatic fill.
 */
export function animateProgress(element: HTMLElement | null, value: number) {
  if (!element) return
  const clamped = Math.max(0, Math.min(1, value))
  const apply = (v: number) => { element.style.width = `${(v * 100).toFixed(2)}%` }
  if (prefersReducedMotion()) { apply(clamped); return }
  const from = (Number.parseFloat(element.style.width) || 0) / 100
  const proxy = { value: from }
  animate(proxy, {
    value: clamped,
    duration: 600,
    ease: EASE,
    onUpdate: () => apply(proxy.value),
    onComplete: () => apply(clamped),
  })
}

/** Mask reveal: the inner node rises from below its clipped parent. */
export function animateReveal(inner: Element | null, delay = 0) {
  if (!inner || prefersReducedMotion()) return
  animate(inner, {
    y: ['110%', '0%'],
    duration: 780,
    delay,
    ease: EASE,
  })
}

/** One-shot success pop (check mark, badge, saved chip) — scale only. */
export function animateSuccess(target: string | Element) {
  if (prefersReducedMotion()) return
  animate(target, {
    scale: [{ value: 1.2, duration: 180, ease: EASE }, { value: 1, duration: 320, ease: EASE }],
  })
}

/**
 * Count a value through inside `selector`'s element whenever it changes
 * (ChecklistPage's prevRef pattern, shared by every page that shows a
 * number). Skips the first render (data arrival paints, it never counts
 * from zero) and renders straight through when the value is null.
 */
export function useCountThrough(
  value: number | null,
  selector: string,
  format: (value: number) => string,
) {
  const prev = useRef<number | null>(null)
  useEffect(() => {
    const from = prev.current
    prev.current = value
    if (value === null || from === null || from === value) return
    animateNumber(from, value, document.querySelector<HTMLElement>(selector), { format })
  }, [value, selector, format])
}

/**
 * Draw an SVG path once (chart line, ring arc) using its real geometry —
 * `svg.createDrawable` measures the path so the sweep is never a guess.
 */
export function animateSvgPath(path: SVGElement | string, duration = 800, delay = 0) {
  if (prefersReducedMotion()) return
  const drawable = svg.createDrawable(path)
  animate(drawable, {
    draw: ['0 0', '0 1'],
    duration,
    delay,
    ease: EASE,
  })
}

/**
 * Post-login loading bridge: the 13×13 dot grid breathing out from the
 * centre — the reference snippet (scale stagger([1.1, .75]) across
 * grid [13, 13] from center, inOutQuad, 200ms per grid step) built as a
 * looping timeline: pulse out centre-first, retract edge-first, short rest.
 * Returns a cleanup for React effects; no-op under reduced motion (the
 * grid stays visible, still).
 */
export function animateDotGrid(grid: HTMLElement | null): () => void {
  const dots = grid?.querySelectorAll('.loading-dot')
  if (!dots || dots.length === 0 || prefersReducedMotion()) return () => {}
  const options: StaggerParams = { grid: [13, 13], from: 'center' }
  const timeline = createTimeline({ loop: true, loopDelay: 450 })
    .add(dots, {
      scale: stagger([1.1, 0.75], options),
      duration: 420,
      ease: 'inOutQuad',
    }, stagger(200, options))
    .add(dots, {
      scale: 1,
      duration: 420,
      ease: 'inOutQuad',
    }, stagger(200, { ...options, reversed: true }))
  return () => { timeline.revert() }
}
