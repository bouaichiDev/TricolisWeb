/**
 * Personnage procédural de secours, affiché pendant le chargement du modèle
 * GLB : lit la posture et la vitesse (`state.userData`) et anime les membres.
 */
import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Posture } from '@/sim/engine/choreo/actors'
import { OUTFITS } from './outfits'
import { PersonModel, type Limbs } from './PersonModel'

/** Angles des épaules (rotation X, négatif = bras vers l'avant) par posture. */
const ARMS: Record<Posture, [left: number, right: number]> = {
  idle: [0, 0], walk: [0, 0], pick: [-0.9, -0.9], put: [-0.9, -0.9], carry: [-1.25, -1.25],
  scan: [-0.2, -1.35], push: [-1.0, -1.0], sign: [-0.85, -0.95], present: [-0.3, -1.15],
}
const BEND: Partial<Record<Posture, number>> = { pick: 0.38, put: 0.38 }

export function ProceduralCharacter({ id, state }: { id: string; state: RefObject<Group | null> }) {
  const limbs = useRef<Limbs>({ legL: null, legR: null, armL: null, armR: null })
  const body = useRef<Group>(null)
  const phase = useRef(0)

  useFrame((_, dt) => {
    const g = state.current
    const b = body.current
    if (!g || !b) return
    const posture = (g.userData.posture ?? 'idle') as Posture
    const speed = (g.userData.speed ?? 0) as number
    const moving = speed > 0.15
    phase.current += dt * Math.min(speed, 4) * 4.2
    const swing = moving ? Math.sin(phase.current) * Math.min(0.6, 0.18 + speed * 0.18) : 0
    const k = Math.min(1, dt * 12)
    const l = limbs.current
    const [armL, armR] = ARMS[posture]
    const free = posture === 'walk' || posture === 'idle'
    if (l.legL) l.legL.rotation.x += (swing - l.legL.rotation.x) * k
    if (l.legR) l.legR.rotation.x += (-swing - l.legR.rotation.x) * k
    if (l.armL) l.armL.rotation.x += ((free ? -swing * 0.8 : armL) - l.armL.rotation.x) * k
    if (l.armR) l.armR.rotation.x += ((free ? swing * 0.8 : armR) - l.armR.rotation.x) * k
    const bend = BEND[posture] ?? (posture === 'sign' ? 0.08 : 0)
    b.rotation.x += (bend - b.rotation.x) * k
    b.position.y = moving ? Math.abs(Math.sin(phase.current)) * 0.035 : 0
  })

  return (
    <group ref={body}>
      <PersonModel outfit={OUTFITS[id] ?? 'civilian'} onLimb={(key, el) => { limbs.current[key] = el }} />
    </group>
  )
}
