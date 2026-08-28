import { BrandMark } from './Brand'

/**
 * Premium boot/loading experience.
 *
 * The real HabitFlow logo is the visual focus: it enters with a soft
 * blur-to-focus, scales 0.96 -> 1.00, fades in and gains a gentle glow, while
 * a thin progress line breathes beneath it. All motion uses transform/opacity
 * only and respects prefers-reduced-motion (handled globally in motion.css).
 */
export function LoadingScreen({ label = 'در حال آماده‌سازی…' }: { label?: string }) {
  return (
    <main className="loading-screen" aria-busy="true" aria-live="polite">
      <div className="loading-stage">
        <div className="loading-aura" aria-hidden="true" />
        <div className="loading-logo">
          <BrandMark size={92} />
        </div>
        <div className="loading-word"><b>Habit</b><b className="accent">Flow</b></div>
      </div>
      <span className="loading-label">{label}</span>
      <div className="loading-track" aria-hidden="true">
        <div className="loading-progress" />
      </div>
    </main>
  )
}
