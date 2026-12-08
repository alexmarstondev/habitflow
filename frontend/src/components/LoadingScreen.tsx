import { BrandMark } from './Brand'

/**
 * Boot / loading bridge (Section 9.16, Section 17).
 *
 * The mark itself is the animation: it rises in once, then floats over a
 * breathing accent aura while a single highlight orbits it — pure CSS, so the
 * first paint never waits on a JS animation bundle. No shimmer track, no
 * spinner, no dot grid: the brand is the stage. The wordmark and label settle
 * in well under 300ms, the bridge is skipped entirely when data arrives first,
 * and reduced motion shows the same mark, still.
 */
export function LoadingScreen({ label = 'در حال آماده‌سازی…' }: { label?: string }) {
  return (
    <main className="loading-screen loading-screen--bridge" aria-busy="true" aria-live="polite">
      <div className="loading-stage">
        <span className="loading-aura" aria-hidden="true" />
        <span className="loading-orbit" aria-hidden="true"><i /></span>
        <BrandMark size={116} className="loading-mark" />
      </div>
      <div className="loading-wordmark"><b>Zentra</b></div>
      <span className="loading-label">{label}</span>
    </main>
  )
}
