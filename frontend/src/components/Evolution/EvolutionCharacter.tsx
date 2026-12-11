import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { ScenePulse } from './evolution.types'

/** Local, hashed by Vite at build time — never fetched from an external URL. */
const CHARACTER_URL = new URL('../../assets/models/soldier.glb', import.meta.url).href

/**
 * The rigged human at the centre of Home.
 *
 * - The GLB ships an `Idle` clip (breathing + weight shift); the mixer plays it
 *   on a loop and is the only thing that moves the bones.
 * - Under reduced motion the mixer is advanced exactly once — landing on the
 *   first idle frame — then frozen, so the character is never left in the bind
 *   pose with its arms out.
 * - A habit completing elsewhere in the state gives the character a small
 *   landing bounce; nothing else in this file reacts to progress.
 */
export function EvolutionCharacter({ reduced, pulse }: { reduced: boolean; pulse: ScenePulse }) {
  const gltf = useGLTF(CHARACTER_URL, false, true)
  const mixerRef = useRef<THREE.AnimationMixer | null>(null)
  const rootRef = useRef<THREE.Group>(null)
  const bounceT = useRef(-1)

  useEffect(() => {
    const mixer = new THREE.AnimationMixer(gltf.scene)
    const idle = gltf.animations.find((clip) => clip.name === 'Idle') ?? gltf.animations[0]
    if (idle) {
      mixer.clipAction(idle).play()
      mixer.update(0)
    }
    mixerRef.current = mixer
    return () => {
      mixer.stopAllAction()
      mixerRef.current = null
    }
  }, [gltf])

  useEffect(() => {
    if (pulse && !reduced) bounceT.current = 0
  }, [pulse, reduced])

  useFrame((_, delta) => {
    if (!reduced) mixerRef.current?.update(delta)
    const root = rootRef.current
    if (!root) return
    if (reduced) {
      root.position.y = 0
      return
    }
    if (bounceT.current >= 0 && bounceT.current < 0.6) {
      bounceT.current += delta
      root.position.y = Math.sin(Math.min(bounceT.current / 0.6, 1) * Math.PI) * 0.05
    } else {
      root.position.y = 0
    }
  })

  // The source model faces away from a +Z camera; one turn puts it front-on.
  return (
    <group ref={rootRef} rotation-y={Math.PI}>
      <primitive object={gltf.scene} />
    </group>
  )
}
