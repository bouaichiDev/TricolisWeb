/**
 * Personnages pilotés par la simulation : marche articulée entre deux repères,
 * apparition/disparition à la montée ou descente d'un véhicule, et geste de
 * scan (bras levé, faisceau laser vers le colis lu).
 */
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Float32BufferAttribute, Group, LineBasicMaterial, LineSegments } from 'three'
import { ACTORS } from '@/sim/data/parties'
import { useSim } from '../simContextValue'
import { actorPlacement } from './actorPlacement'
import { OUTFITS } from './person/outfits'
import { PersonModel, type Limbs } from './person/PersonModel'
import { scanTarget } from './person/scanTarget'

function Actor({ id }: { id: string }) {
  const { frame } = useSim()
  const group = useRef<Group>(null)
  const limbs = useRef<Limbs>({ legL: null, legR: null, armL: null, armR: null })

  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    const f = frame.current
    const a = actorPlacement(f, id)
    g.visible = Boolean(a?.visible)
    if (!a) return
    const time = clock.elapsedTime
    const swing = a.walking ? Math.sin(time * 9) * 0.55 : 0
    const scan = scanTarget(f)
    const scanning = scan?.actor === id
    g.position.set(a.x, a.walking ? Math.abs(Math.sin(time * 9)) * 0.04 : 0, a.z)
    if (scanning) g.rotation.y = Math.atan2(scan.target[0] - a.x, scan.target[2] - a.z)
    else if (a.facing !== null) g.rotation.y = a.facing
    const l = limbs.current
    if (l.legL) l.legL.rotation.x = swing
    if (l.legR) l.legR.rotation.x = -swing
    if (l.armL) l.armL.rotation.x = -swing * 0.8
    if (l.armR) l.armR.rotation.x = scanning ? -1.25 : swing * 0.8
  })

  return (
    <group ref={group} name={`actor:${id}`}>
      <PersonModel outfit={OUTFITS[id] ?? 'civilian'} onLimb={(k, g) => { limbs.current[k] = g }} />
    </group>
  )
}

/** Faisceau du scanner : de la main du personnage au colis en cours de lecture. */
function ScanLaser() {
  const { frame } = useSim()
  const line = useRef<LineSegments>(null)

  useFrame(() => {
    const l = line.current
    if (!l) return
    const f = frame.current
    const scan = scanTarget(f)
    const actor = scan ? actorPlacement(f, scan.actor) : null
    l.visible = Boolean(scan && actor && scan.strength > 0.15)
    if (!scan || !actor) return
    const yaw = Math.atan2(scan.target[0] - actor.x, scan.target[2] - actor.z)
    const pos = l.geometry.getAttribute('position') as Float32BufferAttribute
    pos.setXYZ(0, actor.x + Math.cos(yaw) * 0.28 + Math.sin(yaw) * 0.55, 1.3, actor.z - Math.sin(yaw) * 0.28 + Math.cos(yaw) * 0.55)
    pos.setXYZ(1, ...scan.target)
    pos.needsUpdate = true
    ;(l.material as LineBasicMaterial).opacity = scan.strength
  })

  return (
    <lineSegments ref={line} visible={false} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[new Float32Array(6), 3]} />
      </bufferGeometry>
      <lineBasicMaterial color="#ff2d2d" transparent toneMapped={false} />
    </lineSegments>
  )
}

export function Actors() {
  return (
    <group>
      {Object.keys(ACTORS).map((id) => <Actor key={id} id={id} />)}
      <ScanLaser />
    </group>
  )
}
