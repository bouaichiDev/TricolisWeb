/**
 * Véhicule piloté par la simulation : position et cap issus de la trajectoire
 * routière, roues qui tournent selon la distance parcourue (sens compris),
 * léger tangage à l'accélération, portes arrière animées.
 */
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group } from 'three'
import { VEHICLES } from '@/sim/data/parties'
import { easeInOut } from '@/sim/engine/positions'
import { useSim } from '../../simContextValue'
import { TruckModel, VanModel } from './Models'

export function Vehicle({ id }: { id: string }) {
  const { frame, selectedId, select, hoveredId, hover } = useSim()
  const def = VEHICLES[id]
  const group = useRef<Group>(null)
  const body = useRef<Group>(null)
  const wheels = useRef<Array<Group | null>>([])
  const doors = useRef<Array<Group | null>>([])
  const last = useRef<{ x: number; z: number; speed: number } | null>(null)
  const r = def.kind === 'truck' ? 0.48 : 0.4

  useFrame((_, dt) => {
    const f = frame.current
    const pose = f.placements.vehicles[id]
    const g = group.current
    if (!g || !pose) return
    g.position.set(pose.x, 0, pose.z)
    g.rotation.y = pose.heading

    const prev = last.current ?? { x: pose.x, z: pose.z, speed: 0 }
    const dx = pose.x - prev.x
    const dz = pose.z - prev.z
    const forward = dx * Math.cos(pose.heading) - dz * Math.sin(pose.heading)
    const dist = Math.hypot(dx, dz) > 3 ? 0 : forward
    for (const w of wheels.current) if (w) w.rotation.z -= dist / r
    const speed = dt > 0 ? dist / dt : 0
    const accel = dt > 0 ? (speed - prev.speed) / dt : 0
    if (body.current) body.current.rotation.z += (Math.max(-0.025, Math.min(0.025, -accel * 0.004)) - body.current.rotation.z) * 0.15
    last.current = { x: pose.x, z: pose.z, speed }

    const a = f.before.vehicles[id]?.cargoOpen ? 1 : 0
    const b = f.after.vehicles[id]?.cargoOpen ? 1 : 0
    const open = a + (b - a) * easeInOut(Math.min(f.t * 1.6, 1))
    doors.current.forEach((door, i) => { if (door) door.rotation.y = (i === 0 ? -1 : 1) * open * 1.85 })
  })

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    select(id)
  }
  const color = selectedId === id ? '#1d4ed8' : hoveredId === id ? '#1e3a8a' : '#13254d'
  const Model = def.kind === 'truck' ? TruckModel : VanModel

  return (
    <group ref={group} name={`vehicle:${id}`}>
      <group ref={body}
        onClick={onClick}
        onPointerOver={(e) => { e.stopPropagation(); hover(id); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { hover(null); document.body.style.cursor = '' }}>
        <Model color={color} refs={{ onWheel: (i, g) => { wheels.current[i] = g }, onDoor: (i, g) => { doors.current[i] = g } }} label={`${id} · ${def.plate}`} />
      </group>
    </group>
  )
}
