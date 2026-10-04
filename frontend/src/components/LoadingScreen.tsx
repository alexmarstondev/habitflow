import { useEffect, useRef } from 'react'
import { animateDotGrid } from '../lib/motion/anime'

/**
 * Post-login loading bridge (Section 9.16, Section 17).
 *
 * A short branded transition, not a splash: no shimmer track, no spinner, no
 * pulsing logo. The stage is the brand now — a 13×13 dot grid breathing out
 * from the centre (Anime.js, owned by lib/motion/anime) under the wordmark,
 * and the wordmark and label settle in well under 300ms. The bridge is
 * skipped entirely when the data arrives first — the real skeleton lives
 * with the screen it stands in for. Reduced motion shows the same grid,
 * still.
 */
export function LoadingScreen({ label = 'در حال آماده‌سازی…' }: { label?: string }) {
  const gridRef = useRef<HTMLDivElement>(null)
  useEffect(() => animateDotGrid(gridRef.current), [])
  return (
    <main className="loading-screen loading-screen--bridge" aria-busy="true" aria-live="polite">
      <div className="loading-stage">
        <div className="loading-grid" ref={gridRef} aria-hidden="true">
          {Array.from({ length: 169 }, (_, index) => (
            <span key={index} className="loading-dot" />
          ))}
        </div>
      </div>
      <div className="loading-wordmark"><b>Zentra</b></div>
      <span className="loading-label">{label}</span>
    </main>
  )
}
