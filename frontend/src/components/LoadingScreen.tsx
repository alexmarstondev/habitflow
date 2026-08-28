import { BrandMark } from './Brand'

/**
 * Premium boot/loading experience — a cinematic, lightweight HabitFlow loader.
 *
 * - An aperture/iris of rotating blades opens around the logo (inspired by
 *   circular aperture loaders) while the real logo blurs into focus.
 * - A premium glass disc sits behind the logo for depth.
 * - A breathing progress line sits beneath the wordmark.
 * All motion is transform/opacity only and respects prefers-reduced-motion.
 */
export function LoadingScreen({ label = 'در حال آماده‌سازی…' }: { label?: string }) {
  return (
    <main className="loading-screen" aria-busy="true" aria-live="polite">
      <div className="loading-stage">
        <div className="loading-aura" aria-hidden="true" />
        <div className="loading-aperture" aria-hidden="true">
          <div className="aperture-blades" />
        </div>
        <div className="loading-glass" aria-hidden="true" />
        <div className="loading-logo">
          <BrandMark size={84} />
        </div>
      </div>
      <span className="loading-word"><b>Habit</b><b className="accent">Flow</b></span>
      <span className="loading-label">{label}</span>
      <div className="loading-track" aria-hidden="true">
        <div className="loading-progress" />
      </div>
    </main>
  )
}
