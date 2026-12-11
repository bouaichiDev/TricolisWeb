/**
 * Chariot élévateur : il apparaît pendant le déplacement d'une palette, les
 * fourches sous la palette, le tablier monté à sa hauteur. Il fait face au
 * rayonnage quand il sort ou dépose une palette, sinon à son sens de marche.
 */
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group } from 'three'
import { RACK_LOCATIONS } from '@/sim/layout/places'
import type { Loc } from '@/sim/model/types'
import { useSim } from '../simContextValue'

const YELLOW = '#f2b200'
const REACH = 1.15

function rackOf(loc: Loc | undefined) {
  return loc?.kind === 'rack' ? RACK_LOCATIONS[loc.code] : null
}

function Forklift({ palletId }: { palletId: string }) {
  const { frame } = useSim()
  const group = useRef<Group>(null)
  const carriage = useRef<Group>(null)
  const yaw = useRef(0)

  useFrame(() => {
    const g = group.current
    if (!g) return
    const f = frame.current
    const p = f.placements.pallets[palletId]
    const task = f.plan.tasks.find((x) => x.kind === 'pallet' && x.id === palletId)
    g.visible = Boolean(p?.moving) && (!task || task.equipment === 'forklift')
    if (!g.visible || !p) return
    const racks = [rackOf(f.before.pallets[palletId]?.loc), rackOf(f.after.pallets[palletId]?.loc)]
    const near = racks.find((r) => r && Math.abs(p.pos[2] - r.position[2]) < 1.75 && Math.abs(p.pos[0] - r.position[0]) < 0.3)
    if (near) yaw.current = Math.atan2(near.facing, 0)
    else if (p.travel !== null) yaw.current = p.travel
    const y = yaw.current
    g.position.set(p.pos[0] - Math.cos(y) * REACH, 0, p.pos[2] + Math.sin(y) * REACH)
    g.rotation.y = y
    if (carriage.current) carriage.current.position.y = p.pos[1]
  })

  return (
    <group ref={group} visible={false} name={`forklift:${palletId}`}>
      <mesh position={[-0.15, 0.55, 0]} castShadow>
        <boxGeometry args={[1.3, 0.7, 1.05]} />
        <meshStandardMaterial color={YELLOW} roughness={0.5} />
      </mesh>
      <mesh position={[-0.82, 0.62, 0]} castShadow>
        <boxGeometry args={[0.32, 0.85, 1.05]} />
        <meshStandardMaterial color="#3f4650" roughness={0.6} />
      </mesh>
      {[[-0.6, -0.42], [-0.6, 0.42], [0.25, -0.42], [0.25, 0.42]].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 1.55, z]} castShadow>
          <boxGeometry args={[0.06, 1.3, 0.06]} />
          <meshStandardMaterial color="#1f2328" />
        </mesh>
      ))}
      <mesh position={[-0.18, 2.22, 0]} castShadow>
        <boxGeometry args={[1.0, 0.06, 0.95]} />
        <meshStandardMaterial color="#1f2328" />
      </mesh>
      <mesh position={[-0.35, 1.05, 0]}>
        <boxGeometry args={[0.45, 0.3, 0.5]} />
        <meshStandardMaterial color="#111827" />
      </mesh>
      <mesh position={[-0.3, 1.42, 0]} castShadow>
        <boxGeometry args={[0.28, 0.5, 0.36]} />
        <meshStandardMaterial color="#facc15" />
      </mesh>
      <mesh position={[-0.3, 1.82, 0]} castShadow>
        <sphereGeometry args={[0.13, 14, 12]} />
        <meshStandardMaterial color="#e0ac69" />
      </mesh>
      {[-0.32, 0.32].map((z) => (
        <mesh key={z} position={[0.55, 1.35, z]} castShadow>
          <boxGeometry args={[0.08, 2.7, 0.1]} />
          <meshStandardMaterial color="#4b5563" metalness={0.5} />
        </mesh>
      ))}
      <group ref={carriage}>
        <mesh position={[0.62, 0.3, 0]} castShadow>
          <boxGeometry args={[0.06, 0.6, 0.9]} />
          <meshStandardMaterial color="#374151" />
        </mesh>
        {[-0.25, 0.25].map((z) => (
          <mesh key={z} position={[1.1, 0.05, z]} castShadow>
            <boxGeometry args={[1.0, 0.05, 0.12]} />
            <meshStandardMaterial color="#9ca3af" metalness={0.7} roughness={0.3} />
          </mesh>
        ))}
      </group>
      {[[-0.55, -0.5], [-0.55, 0.5], [0.35, -0.5], [0.35, 0.5]].map(([x, z]) => (
        <mesh key={`w${x}${z}`} position={[x, 0.22, z]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.22, 0.2, 16]} />
          <meshStandardMaterial color="#111827" />
        </mesh>
      ))}
    </group>
  )
}

export function Forklifts({ ids }: { ids: string[] }) {
  return <group>{ids.map((id) => <Forklift key={id} palletId={id} />)}</group>
}
