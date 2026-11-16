/**
 * Effet de scan : un trait laser balaie l'objet et un anneau vert s'élargit
 * quand la lecture est validée. Piloté par l'avancement de l'étape.
 */
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Mesh, MeshBasicMaterial } from 'three'
import { useSim } from '../simContextValue'

export function ScanRing({ size, height }: { size: number; height: number }) {
  const { frame } = useSim()
  const beam = useRef<Mesh>(null)
  const ring = useRef<Mesh>(null)

  useFrame(() => {
    const t = frame.current.t
    const sweep = Math.min(Math.max((t - 0.15) / 0.5, 0), 1)
    if (beam.current) {
      beam.current.visible = sweep > 0 && sweep < 1
      beam.current.position.y = height / 2 - sweep * height
    }
    if (ring.current) {
      const k = Math.min(Math.max((t - 0.6) / 0.4, 0), 1)
      ring.current.visible = k > 0 && k < 1
      ring.current.scale.setScalar(1 + k * 1.4)
      ;(ring.current.material as MeshBasicMaterial).opacity = 1 - k
    }
  })

  return (
    <group>
      <mesh ref={beam}>
        <boxGeometry args={[size + 0.18, 0.025, size + 0.18]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.85} toneMapped={false} />
      </mesh>
      <mesh ref={ring} position={[0, -height / 2 + 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[size * 0.75, size * 0.9, 32]} />
        <meshBasicMaterial color="#22c55e" transparent toneMapped={false} />
      </mesh>
    </group>
  )
}
