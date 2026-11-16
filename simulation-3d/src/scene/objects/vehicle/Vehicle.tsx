/**
 * Véhicule piloté par la simulation : position et cap issus de la trajectoire
 * routière, roues qui tournent selon la distance parcourue (sens compris),
 * roues avant qui braquent dans les virages, léger tangage à l'accélération,
 * portes arrière animées. Modèle GLB, procédural pendant le chargement.
 */
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Suspense, useMemo, useRef } from 'react'
import type { Group } from 'three'
import { VEHICLES } from '@/sim/data/parties'
import { easeInOut } from '@/sim/engine/positions'
import { useSim } from '../../simContextValue'
import { GlbVehicle, type GlbRefs } from './GlbVehicle'
import { TruckModel, VanModel } from './Models'
import type { Wheel } from './rigVehicle'

export function Vehicle({ id }: { id: string }) {
  const { frame, selectedId, select, hoveredId, hover } = useSim()
  const def = VEHICLES[id]
  const group = useRef<Group>(null)
  const body = useRef<Group>(null)
  const legacyWheels = useRef<Array<Group | null>>([])
  const doors = useRef<Array<Group | null>>([])
  const glbWheels = useRef<Wheel[]>([])
  const opening = useRef<Group | null>(null)
  const last = useRef<{ x: number; z: number; speed: number; heading: number } | null>(null)
  const steer = useRef(0)

  const refs = useMemo<GlbRefs>(() => ({
    onWheels: (w) => { glbWheels.current = w },
    onDoor: (i, g) => { doors.current[i] = g },
    onOpening: (g) => { opening.current = g },
  }), [])

  useFrame((_, dt) => {
    const f = frame.current
    const pose = f.placements.vehicles[id]
    const g = group.current
    if (!g || !pose) return
    g.position.set(pose.x, 0, pose.z)
    g.rotation.y = pose.heading

    const prev = last.current ?? { x: pose.x, z: pose.z, speed: 0, heading: pose.heading }
    const dx = pose.x - prev.x
    const dz = pose.z - prev.z
    const forward = dx * Math.cos(pose.heading) - dz * Math.sin(pose.heading)
    const dist = Math.hypot(dx, dz) > 3 ? 0 : forward
    let turn = pose.heading - prev.heading
    if (turn > Math.PI) turn -= Math.PI * 2
    if (turn < -Math.PI) turn += Math.PI * 2
    const target = Math.abs(dist) > 1e-4 ? Math.max(-0.55, Math.min(0.55, (turn / dist) * 3.2 * Math.sign(dist))) : 0
    steer.current += (target - steer.current) * Math.min(1, dt * 6)
    for (const w of glbWheels.current) {
      w.spin.rotation.z -= dist / w.radius
      if (w.front) w.steer.rotation.y = steer.current
    }
    for (const w of legacyWheels.current) if (w) w.rotation.z -= dist / (def.kind === 'truck' ? 0.48 : 0.4)
    const speed = dt > 0 ? dist / dt : 0
    const accel = dt > 0 ? (speed - prev.speed) / dt : 0
    if (body.current) body.current.rotation.z += (Math.max(-0.02, Math.min(0.02, -accel * 0.003)) - body.current.rotation.z) * 0.15
    last.current = { x: pose.x, z: pose.z, speed, heading: pose.heading }

    const a = f.before.vehicles[id]?.cargoOpen ? 1 : 0
    const b = f.after.vehicles[id]?.cargoOpen ? 1 : 0
    const open = a + (b - a) * easeInOut(Math.min(f.t * 1.6, 1))
    doors.current.forEach((door, i) => {
      if (!door) return
      door.rotation.y = (i === 0 ? -1 : 1) * open * 1.85
      if (glbWheels.current.length) door.visible = open > 0.03
    })
    if (opening.current) opening.current.visible = open > 0.05
  })

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    select(id)
  }
  const color = selectedId === id ? '#1d4ed8' : hoveredId === id ? '#1e3a8a' : '#13254d'
  const Fallback = def.kind === 'truck' ? TruckModel : VanModel

  return (
    <group ref={group} name={`vehicle:${id}`}>
      <group ref={body}
        onClick={onClick}
        onPointerOver={(e) => { e.stopPropagation(); hover(id); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { hover(null); document.body.style.cursor = '' }}>
        <Suspense fallback={<Fallback color={color} refs={{ onWheel: (i, w) => { legacyWheels.current[i] = w }, onDoor: (i, d) => { doors.current[i] = d } }} label={`${id} · ${def.plate}`} />}>
          <GlbVehicle id={id} bind={refs} />
        </Suspense>
        {(selectedId === id || hoveredId === id) && (
          <mesh position={[-1, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[3.4, 3.6, 48]} />
            <meshBasicMaterial color={color === '#13254d' ? '#3b82f6' : color} transparent opacity={0.8} toneMapped={false} />
          </mesh>
        )}
      </group>
    </group>
  )
}
