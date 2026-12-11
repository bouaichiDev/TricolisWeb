/**
 * Personnage GLB à squelette (pack Quaternius, CC0 / CC-BY) : animations du
 * modèle (Idle, Walk, Run, Interact) en fondu enchaîné, cadence de marche
 * calée sur la vitesse réelle, puis gestes métier procéduraux par-dessus :
 * porter devant soi, se pencher pour prendre ou déposer, pousser le
 * transpalette, viser avec le scanner, présenter le terminal, signer.
 */
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { AnimationMixer, Color, LoopRepeat, Quaternion, Vector3, type AnimationAction, type Group, type Mesh, type MeshStandardMaterial } from 'three'
import type { Posture } from '@/sim/engine/choreo/actors'
import { CHARACTERS } from '@/scene/assets/catalog'
import { fitModel, ownMaterials } from '@/scene/assets/fit'
import { aimBone, bendBone, findRig } from './boneAim'
import { CAST } from './cast'

const HANDS: Partial<Record<Posture, { up: [number, number]; low: [number, number]; arms: 'both' | 'right' }>> = {
  carry: { up: [0.55, -0.83], low: [0.95, 0.3], arms: 'both' },
  push: { up: [0.75, -0.66], low: [0.98, -0.1], arms: 'both' },
  pick: { up: [0.45, -0.9], low: [0.55, -0.84], arms: 'both' },
  put: { up: [0.45, -0.9], low: [0.55, -0.84], arms: 'both' },
  scan: { up: [0.85, -0.45], low: [0.95, 0.25], arms: 'right' },
  present: { up: [0.7, -0.7], low: [0.97, 0.2], arms: 'right' },
  sign: { up: [0.4, -0.9], low: [0.9, 0.35], arms: 'both' },
}
const BEND: Partial<Record<Posture, number>> = { pick: 0.42, put: 0.42, sign: 0.1 }

const fwd = new Vector3()
const right = new Vector3()
const up = new Vector3(0, 1, 0)
const target = new Vector3()
const rootQ = new Quaternion()

function clipFor(posture: Posture, speed: number): string {
  if (speed > 3.3) return 'Run'
  if (speed > 0.18) return 'Walk'
  if (posture === 'scan' || posture === 'present' || posture === 'sign') return 'Interact'
  return 'Idle'
}

export function SkinnedCharacter({ id, state }: { id: string; state: RefObject<Group | null> }) {
  const cast = CAST[id]
  const gltf = useGLTF(CHARACTERS[cast.model], false)
  const rig = useMemo(() => {
    const { root } = fitModel(gltf.scene, { size: { axis: 'y', value: 1.76 } }, true)
    ownMaterials(root)
    root.traverse((o) => {
      const mesh = o as Mesh
      if (!mesh.isMesh) return
      mesh.frustumCulled = false
      for (const m of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshStandardMaterial[]) {
        if (cast.tint?.[m.name]) m.color = new Color(cast.tint[m.name])
        m.roughness = Math.max(m.roughness ?? 0.8, 0.65)
      }
    })
    const mixer = new AnimationMixer(root)
    const actions: Record<string, AnimationAction> = {}
    for (const clip of gltf.animations) actions[clip.name.split('|').pop()!] = mixer.clipAction(clip)
    return { root, mixer, actions, bones: findRig(root) }
  }, [gltf, cast])
  const current = useRef<AnimationAction | null>(null)
  const weights = useRef({ hands: 0, bend: 0, look: 0 })
  const live = useRef(rig)
  useEffect(() => {
    live.current = rig
    current.current = null
    return () => { rig.mixer.stopAllAction() }
  }, [rig])

  useFrame((_, dt) => {
    const g = state.current
    const rig = live.current
    if (!g) return
    const posture = (g.userData.posture ?? 'idle') as Posture
    const speed = (g.userData.speed ?? 0) as number
    const next = rig.actions[clipFor(posture, speed)] ?? rig.actions.Idle
    if (next && next !== current.current) {
      next.reset().setLoop(LoopRepeat, Infinity).fadeIn(0.25).play()
      current.current?.fadeOut(0.25)
      current.current = next
    }
    if (next === rig.actions.Walk) next.timeScale = Math.min(2.2, Math.max(0.6, speed / 1.5))
    if (next === rig.actions.Run) next.timeScale = Math.min(1.6, Math.max(0.8, speed / 4))
    rig.mixer.update(Math.min(dt, 0.1))

    const k = Math.min(1, dt * 8)
    const w = weights.current
    const hands = HANDS[posture]
    w.hands += ((hands ? 1 : 0) - w.hands) * k
    w.bend += ((BEND[posture] ?? 0) - w.bend) * k
    w.look += ((g.userData.target ? 1 : 0) - w.look) * k

    rig.root.updateWorldMatrix(true, true)
    rig.root.getWorldQuaternion(rootQ)
    fwd.set(0, 0, 1).applyQuaternion(rootQ)
    right.set(-1, 0, 0).applyQuaternion(rootQ)
    bendBone(rig.bones.abdomen, right, -w.bend * 0.5)
    bendBone(rig.bones.torso, right, -w.bend * 0.5)
    if (hands && w.hands > 0.01) {
      const aimArm = (upper: typeof rig.bones.upperArmL, lower: typeof rig.bones.lowerArmL, side: number) => {
        aimBone(upper, target.copy(fwd).multiplyScalar(hands.up[0]).addScaledVector(up, hands.up[1]).addScaledVector(right, side * 0.12).normalize(), w.hands)
        aimBone(lower, target.copy(fwd).multiplyScalar(hands.low[0]).addScaledVector(up, hands.low[1]).addScaledVector(right, -side * 0.18).normalize(), w.hands)
      }
      aimArm(rig.bones.upperArmR, rig.bones.lowerArmR, 1)
      if (hands.arms === 'both') aimArm(rig.bones.upperArmL, rig.bones.lowerArmL, -1)
    }
    const look = g.userData.target as [number, number, number] | undefined
    if (look && rig.bones.head && w.look > 0.01) {
      rig.bones.head.getWorldPosition(target)
      aimBone(rig.bones.head, target.set(look[0] - target.x, look[1] - target.y, look[2] - target.z).normalize().lerp(up, 0.6).normalize(), w.look * 0.6)
    }
  })

  return <primitive object={rig.root} />
}
