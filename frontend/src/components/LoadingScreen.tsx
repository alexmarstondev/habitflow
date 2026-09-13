/**
 * Premium HabitFlow loader — Aperture-style animated SVG.
 *
 * Three arc sets counter-rotate on coprime periods with a pulsing core,
 * creating an infinite-variation silhouette. Pure vector/transform motion
 * (no flat PNG), centred, theme-aware colour, respects prefers-reduced-motion.
 * Fades out after ~2s.
 */
export function LoadingScreen({ label = 'Building your growth system…' }: { label?: string }) {
  return (
    <main className="loading-screen" aria-busy="true" aria-live="polite">
      <div className="loading-stage">
        <div className="loading-aura" aria-hidden="true" />
        <svg className="aperture-loader" viewBox="0 0 64 64" width="120" height="120" fill="none" role="img" aria-label="Loading">
          <style>{`
            .aperture-loader { color: var(--accent-bright, #e05b5e); }
            .ap-halo { stroke: currentColor; stroke-width: 0.8; opacity: 0.12; }
            .ap-r1, .ap-r2, .ap-r3 {
              stroke: currentColor;
              stroke-linecap: round;
              fill: none;
              transform-box: view-box;
              transform-origin: center;
              animation-iteration-count: infinite;
              animation-timing-function: linear;
            }
            .ap-r1 { stroke-width: 2.2; stroke-dasharray: 34 14 9 43; opacity: 0.92; animation-name: ap-cw; animation-duration: 2.8s; }
            .ap-r2 { stroke-width: 2.6; stroke-dasharray: 24 10 24 42; opacity: 0.68; animation-name: ap-ccw; animation-duration: 3.9s; }
            .ap-r3 { stroke-width: 3; stroke-dasharray: 16 12 16 56; opacity: 0.48; animation-name: ap-cw; animation-duration: 2.1s; }
            .ap-core {
              fill: currentColor;
              transform-box: view-box;
              transform-origin: center;
              animation: ap-core 2.1s ease-in-out infinite;
            }
            .ap-particles circle {
              fill: currentColor;
              opacity: 0;
              animation: ap-particle 3s ease-in-out infinite;
            }
            @keyframes ap-cw { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
            @keyframes ap-ccw { from { transform: rotate(0deg); } to { transform: rotate(-360deg); } }
            @keyframes ap-core {
              0%, 100% { transform: scale(0.5); opacity: 0.4; }
              50% { transform: scale(1); opacity: 1; }
            }
            @keyframes ap-particle {
              0% { opacity: 0; transform: translate(0, 0) scale(0.5); }
              20% { opacity: 0.7; }
              80% { opacity: 0.7; }
              100% { opacity: 0; transform: translate(var(--px), var(--py)) scale(1.5); }
            }
            @media (prefers-reduced-motion: reduce) {
              .ap-r1, .ap-r2, .ap-r3, .ap-core, .ap-particles circle { animation: none; }
              .ap-r1 { opacity: 0.85; }
              .ap-r2 { opacity: 0.55; transform: rotate(42deg); }
              .ap-r3 { opacity: 0.35; transform: rotate(-28deg); }
              .ap-core { transform: scale(1); opacity: 1; }
              .ap-particles circle { opacity: 0.3; }
            }
          `}</style>
          {/* Outer halo ring */}
          <circle className="ap-halo" cx="32" cy="32" r="30.5" />
          {/* Three counter-rotating arc sets */}
          <circle className="ap-r1" cx="32" cy="32" r="27" pathLength="100" />
          <circle className="ap-r2" cx="32" cy="32" r="20" pathLength="100" />
          <circle className="ap-r3" cx="32" cy="32" r="13" pathLength="100" />
          {/* Breathing core */}
          <circle className="ap-core" cx="32" cy="32" r="3" />
          {/* Subtle floating particles */}
          <g className="ap-particles">
            <circle cx="32" cy="5" r="1.2" style={{ '--px': '8px', '--py': '10px', animationDelay: '0s' } as React.CSSProperties} />
            <circle cx="58" cy="32" r="1" style={{ '--px': '-6px', '  --py': '8px', animationDelay: '0.8s' } as React.CSSProperties} />
            <circle cx="32" cy="59" r="1.1" style={{ '--px': '-5px', '--py': '-7px', animationDelay: '1.6s' } as React.CSSProperties} />
            <circle cx="6" cy="32" r="0.9" style={{ '--px': '7px', '--py': '-9px', animationDelay: '2.2s' } as React.CSSProperties} />
          </g>
        </svg>
      </div>

      <div className="loading-wordmark">
        <b>Habit</b><b className="accent">Flow</b>
      </div>
      <span className="loading-label">{label}</span>

      <div className="loading-track" aria-hidden="true">
        <div className="loading-progress" />
      </div>
    </main>
  )
}
