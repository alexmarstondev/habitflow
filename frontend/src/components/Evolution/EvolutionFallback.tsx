import type { CSSProperties } from 'react'

/**
 * The 2D stage: what renders when WebGL is unavailable — old GPUs, locked-down
 * WebViews, jsdom tests. It mirrors the 3D scene's composition (world, ground,
 * humanoid silhouette, stage props) so the shared overlay — markers, panel,
 * stage indicator, action — is identical in both modes and Home never loses
 * its focal point. Purely decorative (`aria-hidden`); every interaction lives
 * on the overlay buttons.
 */

type Point = { x: number; y: number; s: number }

const SPROUTS: Point[] = [{ x: 24, y: 74, s: 1 }, { x: 76, y: 72, s: 0.8 }, { x: 33, y: 83, s: 0.7 }]
const STONES: Point[] = [{ x: 17, y: 66, s: 1 }, { x: 83, y: 64, s: 0.85 }]
const FLOWERS: Point[] = [{ x: 27, y: 60, s: 1 }, { x: 71, y: 80, s: 0.9 }, { x: 87, y: 52, s: 0.75 }]
const TREES: Point[] = [{ x: 11, y: 46, s: 1 }, { x: 89, y: 42, s: 0.85 }]

function at(point: Point): CSSProperties {
  return { left: `${point.x}%`, top: `${point.y}%`, transform: `translate(-50%, -50%) scale(${point.s})` }
}

export function EvolutionFallback({ stage, intensity }: { stage: number; intensity: number }) {
  return (
    <div
      className="evolution-fallback"
      data-stage={stage}
      style={{ '--ef-consistency': String(intensity) } as CSSProperties}
      aria-hidden="true"
    >
      <div className="ef-glow" />
      <div className="ef-ground" />
      <span className="ef-ring" />

      {/* Stage props appear exactly as the 3D world grows them: a level-up
          makes the next set sprout from the ground. */}
      {stage === 0 && <span className="ef-seed" style={{ left: '50%', top: '91%' }} />}
      {stage >= 1 && SPROUTS.map((point, index) => <span key={`s${index}`} className="ef-sprout" style={at(point)} />)}
      {stage >= 2 && STONES.map((point, index) => <span key={`t${index}`} className="ef-stone" style={at(point)} />)}
      {stage >= 3 && FLOWERS.map((point, index) => <span key={`f${index}`} className="ef-flower" style={at(point)} />)}
      {stage >= 4 && TREES.map((point, index) => <span key={`r${index}`} className="ef-tree" style={at(point)} />)}

      <div className="ef-figure">
        <span className="ef-head" />
        <span className="ef-torso" />
        <span className="ef-arm ef-arm-a" />
        <span className="ef-arm ef-arm-b" />
        <span className="ef-leg ef-leg-a" />
        <span className="ef-leg ef-leg-b" />
      </div>
    </div>
  )
}
