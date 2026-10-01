import { BrandMark } from './Brand'

/**
 * Post-login loading bridge (Section 9.16, Section 17).
 *
 * A short branded transition, not a splash: no shimmer track, no spinner, no
 * pulsing logo. The mark and label settle in well under 300ms and the bridge is
 * skipped entirely when the data arrives first — the real skeleton lives with
 * the screen it stands in for.
 */
export function LoadingScreen({ label = 'در حال آماده‌سازی…' }: { label?: string }) {
  return (
    <main className="loading-screen loading-screen--bridge" aria-busy="true" aria-live="polite">
      <div className="loading-stage">
        <BrandMark size={48} className="loading-mark" />
      </div>
      <div className="loading-wordmark"><b>Zentra</b></div>
      <span className="loading-label">{label}</span>
    </main>
  )
}
