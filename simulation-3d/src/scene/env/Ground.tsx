/**
 * Sol, routes et marquages. La géométrie suit `sim/layout/roads.ts`.
 */
import { useMemo } from 'react'
import { ROAD_EDGES, ROAD_NODES } from '@/sim/layout/roads'

const ROAD_W = 3.6
const SPUR_W = 3.2

function Segment({ a, b, width, color }: { a: string; b: string; width: number; color: string }) {
  const na = ROAD_NODES[a]
  const nb = ROAD_NODES[b]
  const dx = nb.x - na.x
  const dz = nb.z - na.z
  const len = Math.hypot(dx, dz)
  return (
    <mesh position={[(na.x + nb.x) / 2, 0.012, (na.z + nb.z) / 2]} rotation={[-Math.PI / 2, 0, -Math.atan2(dz, dx)]} receiveShadow>
      <planeGeometry args={[len + width, width]} />
      <meshStandardMaterial color={color} roughness={0.95} />
    </mesh>
  )
}

function Dashes() {
  const dashes = useMemo(() => {
    const out: number[] = []
    for (let x = -45; x <= 45; x += 3) out.push(x)
    return out
  }, [])
  return (
    <group>
      {dashes.map((x) => (
        <mesh key={x} position={[x, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.4, 0.14]} />
          <meshBasicMaterial color="#f8fafc" />
        </mesh>
      ))}
    </group>
  )
}

function ParkingBays() {
  return (
    <group>
      {[-2.5, 1.5, 5.5, 8.6, 12.2, 15.8].map((x) => (
        <mesh key={x} position={[x, 0.022, 7.6]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.12, 7]} />
          <meshBasicMaterial color="#e2e8f0" />
        </mesh>
      ))}
      <mesh position={[6.6, 0.014, 7.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[19.2, 7.4]} />
        <meshStandardMaterial color="#4b5563" roughness={1} />
      </mesh>
    </group>
  )
}

export function Ground() {
  const spurs = ROAD_EDGES.filter(([a, b]) => ROAD_NODES[a].z !== 0 || ROAD_NODES[b].z !== 0)
  const main = ROAD_EDGES.filter(([a, b]) => ROAD_NODES[a].z === 0 && ROAD_NODES[b].z === 0)
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[140, 90]} />
        <meshStandardMaterial color="#b7c9a8" roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} receiveShadow>
        <planeGeometry args={[96, 7]} />
        <meshStandardMaterial color="#d6d3d1" roughness={1} />
      </mesh>
      {main.map(([a, b]) => <Segment key={`${a}-${b}`} a={a} b={b} width={ROAD_W} color="#3f4652" />)}
      {spurs.map(([a, b]) => <Segment key={`${a}-${b}`} a={a} b={b} width={SPUR_W} color="#59606b" />)}
      <Dashes />
      <ParkingBays />
    </group>
  )
}
