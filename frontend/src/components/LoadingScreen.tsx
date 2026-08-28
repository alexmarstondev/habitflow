import { BrandMark } from './Brand'

const BLADES = Array.from({ length: 12 }, (_, i) => i)

/**
 * Premium HabitFlow loader.
 *
 * A gooey SVG aperture (12 blades radiating from the centre) opens and breathes
 * around a glowing pupil, while the real logo blurs into focus over a glass
 * disc. A thin indeterminate progress line sits beneath the wordmark.
 * All motion is transform/opacity only and respects prefers-reduced-motion.
 */
export function LoadingScreen({ label = 'Building your growth system…' }: { label?: string }) {
  return (
    <main className="loading-screen" aria-busy="true" aria-live="polite">
      <div className="loading-stage">
        <div className="loading-aura" aria-hidden="true" />
        <span className="loading-particle p1" aria-hidden="true" />
        <span className="loading-particle p2" aria-hidden="true" />
        <span className="loading-particle p3" aria-hidden="true" />
        <svg className="aperture-svg" viewBox="0 0 220 220" role="img" aria-label="Loading">
          <defs>
            <filter id="hf-goo" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="5.5" result="blur" />
              <feColorMatrix in="blur" mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" result="goo" />
              <feBlend in="SourceGraphic" in2="goo" />
            </filter>
            <radialGradient id="hf-pupil" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--accent-bright)" />
              <stop offset="70%" stopColor="var(--accent)" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </radialGradient>
          </defs>
          <g className="aperture-rot">
            <g className="aperture-breathe" filter="url(#hf-goo)">
              {BLADES.map((i) => (
                <ellipse
                  key={i}
                  className="aperture-blade"
                  cx="110"
                  cy="56"
                  rx="13"
                  ry="40"
                  transform={`rotate(${i * 30} 110 110)`}
                />
              ))}
              <circle className="aperture-pupil" cx="110" cy="110" r="20" fill="url(#hf-pupil)" />
            </g>
          </g>
        </svg>
        <div className="loading-glass" aria-hidden="true" />
        <div className="loading-logo">
          <BrandMark size={78} />
        </div>
      </div>

      <div className="loading-wordmark"><b>Habit</b><b className="accent">Flow</b></div>
      <span className="loading-label">{label}</span>

      <div className="loading-track" aria-hidden="true">
        <div className="loading-progress" />
      </div>
    </main>
  )
}
