/**
 * Porte de quai sectionnelle : s'ouvre ou se ferme selon l'état `doors`
 * de la simulation, interpolé pendant l'étape.
 */
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Mesh } from 'three'
import { easeInOut } from '@/sim/engine/positions'
import { signBoard } from '../textures'
import { useSim } from '../simContextValue'

const H = 3.4

export function DockDoor({ id, x, z, width = 3.2, label, sub, flip = false }: { id: string; x: number; z: number; width?: number; label: string; sub: string; flip?: boolean }) {
  const { frame } = useSim()
  const panel = useRef<Mesh>(null)

  useFrame(() => {
    const f = frame.current
    const a = f.before.doors[id] ? 1 : 0
    const b = f.after.doors[id] ? 1 : 0
    const open = a + (b - a) * easeInOut(f.t)
    const height = H * (1 - open * 0.9)
    if (panel.current) {
      panel.current.scale.y = height / H
      panel.current.position.y = H - height / 2
    }
  })

  return (
    <group position={[x, 0, z]} rotation={[0, flip ? Math.PI : 0, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[(s * (width + 0.3)) / 2, (H + 0.3) / 2, 0]} castShadow>
          <boxGeometry args={[0.3, H + 0.3, 0.4]} />
          <meshStandardMaterial color="#1e3a8a" />
        </mesh>
      ))}
      <mesh position={[0, H + 0.2, 0]} castShadow>
        <boxGeometry args={[width + 0.6, 0.3, 0.4]} />
        <meshStandardMaterial color="#1e3a8a" />
      </mesh>
      <mesh ref={panel} position={[0, H / 2, 0]} castShadow>
        <boxGeometry args={[width, H, 0.12]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.3} roughness={0.5} />
      </mesh>
      <mesh position={[0, H + 0.75, 0.22]}>
        <planeGeometry args={[2.4, 0.6]} />
        <meshBasicMaterial map={signBoard(label, sub)} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.02, 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, 0.25]} />
        <meshBasicMaterial color="#facc15" />
      </mesh>
    </group>
  )
}
