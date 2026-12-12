import { Flame } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { toFaDigits } from '../../lib/format'
import { prefersReducedMotion } from '../../lib/viewTransition'
import { Button } from '../ui/Button'
import { Skeleton } from '../ui/Skeleton'
import { EvolutionFallback } from './EvolutionFallback'
import { EvolutionPanel, EvolutionZones } from './EvolutionZones'
import type { EvolutionState, ScenePulse, ZoneId } from './evolution.types'
import { canRenderWebGL } from './webgl'
import './Evolution.css'

// The 3D engine lives in its own chunk and is only requested when the WebGL
// probe above it passes — unrelated pages never load three.js.
const EvolutionScene = lazy(() => import('./EvolutionScene'))

const STREAK_MILESTONES = [7, 14, 30, 60, 100]

export type EvolutionStageProps = {
  state: EvolutionState
  /** The Home CTA's real message/label — exactly one primary action. */
  action: { message: string; cta: string }
  onRun: () => void
  busy: boolean
  onToggleHabit: (id: string) => void
}

function SceneSkeleton() {
  return (
    <div className="evolution-scene-skel" role="status" aria-label="در حال بارگذاری صحنه">
      <Skeleton width="46%" height="72%" radius="var(--radius-md)" />
    </div>
  )
}

/**
 * Home's focal point: the evolving character + world, and the overlay that
 * makes it interactive — body-region markers, the revealed zone panel, the
 * discreet stage/streak HUD and the single contextual action. State transitions
 * (habit complete → burst, level → world growth + stage-up flash, streak →
 * milestone line) are detected from the real `EvolutionState` diff, so callers
 * only ever pass data.
 */
export default function EvolutionStage({
  state, action, onRun, busy, onToggleHabit,
}: EvolutionStageProps) {
  // Probed once: without WebGL the 3D chunk is never even requested.
  const webgl = useMemo(() => canRenderWebGL(), [])
  const [contextLost, setContextLost] = useState(false)
  const reduced = prefersReducedMotion()

  const [selected, setSelected] = useState<ZoneId | null>(null)
  const [hovered, setHovered] = useState<ZoneId | null>(null)
  const [pulse, setPulse] = useState<ScenePulse>(null)
  const [pulseZone, setPulseZone] = useState<ZoneId | null>(null)
  const [milestone, setMilestone] = useState<number | null>(null)
  const [stageUp, setStageUp] = useState(false)

  const pulseTimer = useRef(0)
  const milestoneTimer = useRef(0)
  const stageTimer = useRef(0)
  useEffect(() => () => {
    window.clearTimeout(pulseTimer.current)
    window.clearTimeout(milestoneTimer.current)
    window.clearTimeout(stageTimer.current)
  }, [])

  // — habit completed: this zone's real "done" count went up → burst there.
  const prevDones = useRef<Record<string, number> | null>(null)
  useEffect(() => {
    const dones: Record<string, number> = {}
    let raised: ZoneId | null = null
    for (const zone of state.zones) {
      dones[zone.id] = zone.done
      const before = prevDones.current?.[zone.id]
      if (before !== undefined && zone.done > before) raised = zone.id
    }
    const first = prevDones.current === null
    prevDones.current = dones
    if (first || !raised) return
    setPulse({ zone: raised, at: Date.now() })
    setPulseZone(raised)
    window.clearTimeout(pulseTimer.current)
    pulseTimer.current = window.setTimeout(() => {
      setPulse(null)
      setPulseZone(null)
    }, 900)
  }, [state.zones])

  // — streak milestone crossed (7/14/30/60/100): one honest line, then gone.
  const prevStreak = useRef<number | null>(null)
  useEffect(() => {
    const before = prevStreak.current
    prevStreak.current = state.streak
    if (before === null) return
    const crossed = STREAK_MILESTONES.find((mark) => before < mark && state.streak >= mark)
    if (!crossed) return
    setMilestone(crossed)
    window.clearTimeout(milestoneTimer.current)
    milestoneTimer.current = window.setTimeout(() => setMilestone(null), 4000)
  }, [state.streak])

  // — level-up: the stage band moved forward → flash the HUD; the scene's own
  //    GrowGroups answer by growing the newly unlocked world.
  const prevStage = useRef(state.stage.index)
  useEffect(() => {
    if (state.stage.index > prevStage.current) {
      setStageUp(true)
      window.clearTimeout(stageTimer.current)
      stageTimer.current = window.setTimeout(() => setStageUp(false), 1800)
    }
    prevStage.current = state.stage.index
  }, [state.stage.index])

  const zone = selected ? state.zones.find((item) => item.id === selected) ?? null : null
  const whole = state.zones.find((item) => item.id === 'whole')
  const renderScene = webgl && !contextLost

  return (
    <section className="evolution-stage" aria-label="جهان تکامل">
      <div className={`evolution-viewport${stageUp ? ' is-stage-up' : ''}`}>
        {renderScene ? (
          <Suspense fallback={<SceneSkeleton />}>
            <EvolutionScene
              stage={state.stage.index}
              intensity={whole?.intensity ?? 0}
              activeZone={hovered ?? selected}
              pulse={pulse}
              reduced={reduced}
              onContextLost={() => setContextLost(true)}
            />
          </Suspense>
        ) : (
          <EvolutionFallback stage={state.stage.index} intensity={whole?.intensity ?? 0} />
        )}

        <div className="evolution-hud">
          <span className={`eh-stage${stageUp ? ' is-up' : ''}`}>مرحلهٔ {state.stage.label}</span>
          {state.streak > 0 && (
            <span className="eh-streak">
              <Flame size={13} aria-hidden="true" />
              <bdi dir="ltr">{toFaDigits(String(state.streak))}</bdi> روز
            </span>
          )}
          {milestone !== null && (
            <span className="eh-milestone" role="status">
              <bdi dir="ltr">{toFaDigits(String(milestone))}</bdi> روز استمرار!
            </span>
          )}
        </div>

        <EvolutionZones
          zones={state.zones}
          selected={selected}
          pulseZone={pulseZone}
          onSelect={(id) => setSelected((current) => (current === id ? null : id))}
          onHover={setHovered}
        />
      </div>

      <div className="evolution-action">
        <p className="ea-message">{action.message}</p>
        <Button variant="primary" className="ea-cta" onClick={onRun} disabled={busy}>
          {action.cta}
        </Button>
      </div>

      {/* Last in DOM on purpose: while the stage is wide enough the panel is
          overlaid on the world (see Evolution.css), and where it falls back to
          normal flow the single CTA must stay glued under the stage instead of
          being pushed below the reveal. */}
      {zone && (
        <EvolutionPanel zone={zone} onToggle={onToggleHabit} onClose={() => setSelected(null)} />
      )}
    </section>
  )
}
