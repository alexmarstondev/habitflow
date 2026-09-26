import { BrandMark } from './Brand'

/**
 * Post-login loading bridge (Section 9.16).
 *
 * Deliberately minimal: a brand mark plus a short fade that resolves as soon as
 * the data is ready. It is a bridge, not a splash — no infinite aura, no
 * looping particles, and the whole thing is skipped when data loads fast.
 */
export function LoadingScreen({ label = 'در حال آماده‌سازی…' }: { label?: string }) {
  return (
    <main className="loading-screen loading-screen--bridge" aria-busy="true" aria-live="polite">
      <div className="loading-stage">
        <BrandMark size={56} className="loading-mark" />
      </div>
      <div className="loading-wordmark"><b>Zentra</b></div>
      <span className="loading-label">{label}</span>
      <div className="loading-track" aria-hidden="true"><div className="loading-progress" /></div>
    </main>
  )
}
