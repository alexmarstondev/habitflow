import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ScenePulse, ZoneId } from './evolution.types'
import { tokenColor, useThemeTokens } from './themeTokens'

/** World-space anchors for each region, matching the DOM marker overlay. */
const ZONE_ANCHORS: Record<ZoneId, [number, number, number]> = {
  head: [0, 1.66, 0],
  chest: [0, 1.28, 0.16],
  arms: [0.44, 1.02, 0.12],
  legs: [0, 0.5, 0.18],
  whole: [0, 0.03, 0],
}

function isBodyZone(zone: ZoneId): boolean {
  return zone !== 'whole'
}

/** Soft glow on the hovered/selected region — the3D half of hover/selection. */
function Halo({ zone, reduced }: { zone: ZoneId | null; reduced: boolean }) {
  const bodyRef = useRef<THREE.Mesh>(null)
  const ringRef = useRef<THREE.Mesh>(null)
  const tokens = useThemeTokens()
  const color = useMemo(() => tokenColor(tokens['--accent-bright']), [tokens])

  useEffect(() => {
    const mesh = bodyRef.current
    if (mesh && zone && isBodyZone(zone)) mesh.position.set(...ZONE_ANCHORS[zone])
  }, [zone])

  useFrame((state, delta) => {
    const k = reduced ? 1 : Math.min(delta * 7, 1)
    const bodyTarget = zone && isBodyZone(zone) ? 1 : 0
    const ringTarget = zone === 'whole' ? 1 : 0
    const body = bodyRef.current
    const ring = ringRef.current
    if (body) {
      const next = THREE.MathUtils.lerp(body.scale.x, bodyTarget, k)
      body.scale.setScalar(next)
      body.visible = next > 0.02
      const material = body.material as THREE.MeshBasicMaterial
      material.opacity = 0.4 + (reduced ? 0.15 : Math.sin(state.clock.elapsedTime * 3.2) * 0.15)
    }
    if (ring) {
      const next = THREE.MathUtils.lerp(ring.scale.x, ringTarget, k)
      ring.scale.setScalar(next)
      ring.visible = next > 0.02
    }
  })

  return (
    <group>
      <mesh ref={bodyRef} visible={false}>
        <sphereGeometry args={[0.1, 16, 16]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <mesh ref={ringRef} rotation-x={-Math.PI / 2} position-y={0.02} visible={false}>
        <ringGeometry args={[0.9, 1.0, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0.55} depthWrite={false} />
      </mesh>
    </group>
  )
}

/** Expanding shockwave at the zone where a habit just completed. */
function Burst({ pulse, reduced }: { pulse: ScenePulse; reduced: boolean }) {
  const meshRef = useRef<THREE.Mesh>(null)
  const elapsed = useRef(1)
  const tokens = useThemeTokens()
  const color = useMemo(() => tokenColor(tokens['--accent-bright']), [tokens])

  useEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    if (pulse && !reduced) {
      mesh.position.set(...ZONE_ANCHORS[pulse.zone])
      mesh.visible = true
      elapsed.current = 0
    } else {
      mesh.visible = false
    }
  }, [pulse, reduced])

  useFrame((_, delta) => {
    const mesh = meshRef.current
    if (!mesh || !mesh.visible) return
    elapsed.current += delta
    const progress = elapsed.current / 0.75
    if (progress >= 1) {
      mesh.visible = false
      return
    }
    mesh.scale.setScalar(0.3 + progress * 2.4)
    ;(mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.8
  })

  return (
    <mesh ref={meshRef} visible={false}>
      <sphereGeometry args={[0.1, 16, 16]} />
      <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}

/**
 * Scene reactions: hover/selection halo + habit-complete shockwave. Streak
 * milestones and stage-ups are answered on the DOM side (HUD line, world
 * growth) so this file stays the purely visual half.
 */
export function EvolutionEffects({
  activeZone, pulse, reduced,
}: {
  activeZone: ZoneId | null
  pulse: ScenePulse
  reduced: boolean
}) {
  if (reduced && !activeZone) return null
  return (
    <group>
      <Halo zone={activeZone} reduced={reduced} />
      {!reduced && <Burst pulse={pulse} reduced={reduced} />}
    </group>
  )
}
