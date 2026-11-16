/**
 * Personnages pilotés par la chorégraphie de l'étape (positions et postures
 * calculées par le moteur) : marche, prise, port, dépose, poussée du
 * transpalette, scan avec faisceau laser, signature.
 */
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Float32BufferAttribute, Group, LineBasicMaterial, LineSegments } from 'three'
import { ACTORS } from '@/sim/data/parties'
import { useSim } from '../simContextValue'
import { Character } from './person/Character'

function Actor({ id }: { id: string }) {
  const { frame, select } = useSim()
  const group = useRef<Group>(null)
  const last = useRef<{ x: number; z: number; speed: number } | null>(null)

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    const a = frame.current.placements.actors[id]
    g.visible = Boolean(a?.visible)
    if (!a) return
    const prev = last.current ?? { x: a.x, z: a.z, speed: 0 }
    const d = Math.hypot(a.x - prev.x, a.z - prev.z)
    const speed = dt > 0 && d < 3 ? d / dt : 0
    last.current = { x: a.x, z: a.z, speed: prev.speed + (speed - prev.speed) * Math.min(1, dt * 10) }
    g.position.set(a.x, 0, a.z)
    let delta = (a.facing - g.rotation.y) % (Math.PI * 2)
    if (delta > Math.PI) delta -= Math.PI * 2
    if (delta < -Math.PI) delta += Math.PI * 2
    g.rotation.y += Math.abs(delta) > 2.6 && d > 0.5 ? delta : delta * Math.min(1, dt * 10)
    g.userData.posture = a.posture
    g.userData.speed = last.current.speed
    g.userData.target = a.target ?? undefined
  })

  return (
    <group ref={group} name={`actor:${id}`} onClick={(e) => { e.stopPropagation(); select(id) }}>
      <Character id={id} state={group} />
    </group>
  )
}

/** Faisceau du scanner : de la main du personnage à l'objet visé. */
function ScanLasers() {
  const { frame } = useSim()
  const line = useRef<LineSegments>(null)

  useFrame(() => {
    const l = line.current
    if (!l) return
    const pos = l.geometry.getAttribute('position') as Float32BufferAttribute
    let n = 0
    for (const a of Object.values(frame.current.placements.actors)) {
      if (n >= 4 || !a.visible || a.posture !== 'scan' || !a.target) continue
      pos.setXYZ(n * 2, a.x + Math.sin(a.facing) * 0.5 + Math.cos(a.facing) * 0.24, 1.32, a.z + Math.cos(a.facing) * 0.5 - Math.sin(a.facing) * 0.24)
      pos.setXYZ(n * 2 + 1, ...a.target)
      n++
    }
    l.geometry.setDrawRange(0, n * 2)
    pos.needsUpdate = true
    l.visible = n > 0
    ;(l.material as LineBasicMaterial).opacity = 0.75 + Math.sin(performance.now() / 60) * 0.25
  })

  return (
    <lineSegments ref={line} visible={false} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[new Float32Array(24), 3]} />
      </bufferGeometry>
      <lineBasicMaterial color="#ff2d2d" transparent toneMapped={false} />
    </lineSegments>
  )
}

export function Actors() {
  return (
    <group>
      {Object.keys(ACTORS).map((id) => <Actor key={id} id={id} />)}
      <ScanLasers />
    </group>
  )
}
