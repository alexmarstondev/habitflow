import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { useSceneColors } from './themeTokens'

/** Deterministic scatter, so the world looks identical on every render. */
function seeded(seed: number): () => number {
  let t = seed
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

type Scatter = { x: number; z: number; scale: number; spin: number }

function scatter(count: number, minRadius: number, maxRadius: number, seed: number): Scatter[] {
  const random = seeded(seed)
  const points: Scatter[] = []
  for (let index = 0; index < count; index += 1) {
    const angle = random() * Math.PI * 2
    const radius = minRadius + random() * (maxRadius - minRadius)
    points.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      scale: 0.7 + random() * 0.6,
      spin: random() * Math.PI * 2,
    })
  }
  return points
}

/**
 * A prop group that grows in when its stage unlocks — this IS the level-up
 * evolution animation: crossing a stage makes sprouts/stones/flowers/trees
 * scale up from the ground over the next moment. Reduced motion snaps them.
 */
function GrowGroup({ show, reduced, children }: { show: boolean; reduced: boolean; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null)
  useFrame((_, delta) => {
    const group = ref.current
    if (!group) return
    if (reduced) {
      group.scale.setScalar(show ? 1 : 0)
      return
    }
    const next = THREE.MathUtils.lerp(group.scale.x, show ? 1 : 0, Math.min(delta * 3, 1))
    group.scale.setScalar(next < 0.004 ? 0 : next)
  })
  return <group ref={ref} scale={0}>{children}</group>
}

function Motes({ reduced, color }: { reduced: boolean; color: THREE.Color }) {
  const ref = useRef<THREE.Group>(null)
  const motes = useMemo(() => scatter(10, 1.3, 4.2, 99), [])
  useFrame((state) => {
    if (reduced || !ref.current) return
    const time = state.clock.elapsedTime
    ref.current.children.forEach((child, index) => {
      child.position.y = 0.7 + (index % 4) * 0.4 + Math.sin(time * 0.5 + index) * 0.2
      child.rotation.y = time * 0.3 + index
    })
  })
  return (
    <group ref={ref}>
      {motes.map((mote, index) => (
        <mesh key={index} position={[mote.x, 1, mote.z]} scale={mote.scale}>
          <sphereGeometry args={[0.02, 6, 6]} />
          <meshBasicMaterial color={color} transparent opacity={0.55} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

/**
 * The world around the character: ground, fog, lights and stage props
 * (sprouts → stones → flowers → trees), plus the streak ring at the feet —
 * the one place consistency shows, growing with the real check-in streak.
 * All colours come from the active theme's tokens.
 */
export function EvolutionEnvironment({
  stage, intensity, reduced,
}: { stage: number; intensity: number; reduced: boolean }) {
  const colors = useSceneColors()
  const sprouts = useMemo(() => scatter(9, 1.6, 3.1, 11), [])
  const stones = useMemo(() => scatter(7, 1.5, 3.4, 23), [])
  const flowers = useMemo(() => scatter(8, 1.9, 3.8, 37), [])
  const trees = useMemo(() => scatter(5, 3.4, 5.6, 51), [])

  return (
    <group>
      <fog attach="fog" args={[colors.fog.getHex(), 9, 26]} />
      <ambientLight intensity={0.65} />
      <directionalLight position={[4, 7, 3]} intensity={0.9} color={colors.accentBright} />
      <pointLight position={[0, 1.7, 1.4]} intensity={stage >= 3 ? 1.6 : 0.8} distance={7} color={colors.accent} />

      <mesh rotation-x={-Math.PI / 2}>
        <circleGeometry args={[8, 56]} />
        <meshStandardMaterial color={colors.ground} roughness={1} metalness={0} />
      </mesh>

      {/* Consistency ring: streak 0 → invisible, streak 30 → fully lit. */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.012}>
        <ringGeometry args={[1.02, 1.14, 64]} />
        <meshBasicMaterial
          color={colors.accent}
          transparent
          opacity={0.12 + intensity * 0.5}
          depthWrite={false}
        />
      </mesh>

      <GrowGroup show={stage >= 1} reduced={reduced}>
        {sprouts.map((point, index) => (
          <mesh key={index} position={[point.x, 0.11 * point.scale, point.z]} scale={point.scale} rotation-y={point.spin}>
            <coneGeometry args={[0.05, 0.22, 6]} />
            <meshStandardMaterial color={colors.accent} roughness={0.9} />
          </mesh>
        ))}
      </GrowGroup>

      <GrowGroup show={stage >= 2} reduced={reduced}>
        {stones.map((point, index) => (
          <mesh key={index} position={[point.x, 0.06 * point.scale, point.z]} scale={[point.scale, point.scale * 0.7, point.scale]} rotation-y={point.spin}>
            <icosahedronGeometry args={[0.14, 0]} />
            <meshStandardMaterial color={colors.stone} roughness={1} />
          </mesh>
        ))}
      </GrowGroup>

      <GrowGroup show={stage >= 3} reduced={reduced}>
        {flowers.map((point, index) => (
          <group key={index} position={[point.x, 0, point.z]} scale={point.scale}>
            <mesh position={[0, 0.14, 0]}>
              <cylinderGeometry args={[0.008, 0.012, 0.28, 5]} />
              <meshStandardMaterial color={colors.accent} roughness={1} />
            </mesh>
            <mesh position={[0, 0.3, 0]}>
              <sphereGeometry args={[0.045, 8, 8]} />
              <meshStandardMaterial color={colors.accentBright} emissive={colors.accent} emissiveIntensity={0.55} />
            </mesh>
          </group>
        ))}
      </GrowGroup>

      <GrowGroup show={stage >= 4} reduced={reduced}>
        {trees.map((point, index) => (
          <group key={index} position={[point.x, 0, point.z]} scale={point.scale} rotation-y={point.spin}>
            <mesh position={[0, 0.3, 0]}>
              <cylinderGeometry args={[0.05, 0.07, 0.6, 6]} />
              <meshStandardMaterial color={colors.stone} roughness={1} />
            </mesh>
            <mesh position={[0, 0.78, 0]}>
              <icosahedronGeometry args={[0.34, 0]} />
              <meshStandardMaterial color={colors.accent} roughness={0.9} />
            </mesh>
          </group>
        ))}
      </GrowGroup>

      <Motes reduced={reduced} color={colors.accentBright} />
    </group>
  )
}
