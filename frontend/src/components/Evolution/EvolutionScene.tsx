import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { EvolutionCharacter } from './EvolutionCharacter'
import { EvolutionEffects } from './EvolutionEffects'
import { EvolutionEnvironment } from './EvolutionEnvironment'
import type { ScenePulse, ZoneId } from './evolution.types'

export type EvolutionSceneProps = {
  stage: number
  /** Whole-body consistency (real streak), 0..1 — drives the ground ring. */
  intensity: number
  activeZone: ZoneId | null
  pulse: ScenePulse
  reduced: boolean
  onContextLost: () => void
}

/**
 * Camera rig: a fixed, framed shot of the character with a small
 * pointer-driven parallax (smoothed). Narrow viewports pull back so the whole
 * figure fits; reduced motion parks the camera dead centre.
 */
function Rig({ reduced }: { reduced: boolean }) {
  const camera = useThree((state) => state.camera)
  const pointer = useThree((state) => state.pointer)
  const size = useThree((state) => state.size)
  const target = useMemo(() => new THREE.Vector3(0, 1.32, 3.7), [])

  useFrame((_, delta) => {
    const baseZ = size.width / size.height < 0.85 ? 4.9 : 3.7
    target.set(
      reduced ? 0 : pointer.x * 0.4,
      1.32 + (reduced ? 0 : pointer.y * 0.16),
      baseZ,
    )
    camera.position.lerp(target, Math.min(delta * 3, 1))
    camera.lookAt(0, 1.02, 0)
  })
  return null
}

/**
 * The 3D scene chunk. Loaded lazily by `EvolutionStage` only after the WebGL
 * probe passes, so pages, machines and test runs without WebGL never download
 * three.js at all. Colours come from the live theme; the GLB is local.
 */
export default function EvolutionScene({
  stage, intensity, activeZone, pulse, reduced, onContextLost,
}: EvolutionSceneProps) {
  const onLost = useRef(onContextLost)
  useEffect(() => { onLost.current = onContextLost }, [onContextLost])

  return (
    <Canvas
      className="evolution-canvas"
      dpr={[1, 1.75]}
      frameloop={reduced ? 'demand' : 'always'}
      camera={{ position: [0, 1.32, 3.7], fov: 42, near: 0.1, far: 40 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (event) => {
          event.preventDefault()
          onLost.current()
        })
      }}
      fallback={<div className="evolution-canvas-fallback" />}
    >
      <Rig reduced={reduced} />
      <Suspense fallback={null}>
        <EvolutionCharacter reduced={reduced} pulse={pulse} />
      </Suspense>
      <EvolutionEnvironment stage={stage} intensity={intensity} reduced={reduced} />
      <EvolutionEffects activeZone={activeZone} pulse={pulse} reduced={reduced} />
    </Canvas>
  )
}
