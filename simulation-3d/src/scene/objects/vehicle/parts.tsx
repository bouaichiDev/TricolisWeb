/**
 * Pièces communes des véhicules : roue (pneu, jante, moyeu), feux, rétroviseur.
 * Repère local : avant du véhicule = +X, gauche = -Z, droite = +Z.
 */
import { forwardRef } from 'react'
import type { Group } from 'three'

export const Wheel = forwardRef<Group, { x: number; z: number; r?: number }>(function Wheel({ x, z, r = 0.46 }, ref) {
  const side = Math.sign(z)
  return (
    <group position={[x, r, z]}>
      <group ref={ref}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[r, r, 0.34, 22]} />
          <meshStandardMaterial color="#16181b" roughness={0.9} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, side * 0.12]}>
          <cylinderGeometry args={[r * 0.6, r * 0.6, 0.12, 16]} />
          <meshStandardMaterial color="#b8c0c8" metalness={0.7} roughness={0.3} />
        </mesh>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} rotation={[0, 0, (i * Math.PI * 2) / 5]} position={[0, 0, side * 0.185]}>
            <boxGeometry args={[0.07, r * 1.05, 0.02]} />
            <meshStandardMaterial color="#6b7480" metalness={0.6} />
          </mesh>
        ))}
      </group>
    </group>
  )
})

export function Fender({ x, y, z, w = 1.15 }: { x: number; y: number; z: number; w?: number }) {
  return (
    <mesh position={[x, y, z]} castShadow>
      <boxGeometry args={[w, 0.08, 0.42]} />
      <meshStandardMaterial color="#1f2328" roughness={0.7} />
    </mesh>
  )
}

export function Light({ position, color, size = [0.06, 0.16, 0.34] }: { position: [number, number, number]; color: string; size?: [number, number, number] }) {
  return (
    <mesh position={position}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.9} toneMapped={false} />
    </mesh>
  )
}

export function Mirror({ x, y, z }: { x: number; y: number; z: number }) {
  const s = Math.sign(z)
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 0, -s * 0.12]}>
        <boxGeometry args={[0.05, 0.05, 0.25]} />
        <meshStandardMaterial color="#111827" />
      </mesh>
      <mesh position={[0, -0.05, 0.02 * s]} castShadow>
        <boxGeometry args={[0.08, 0.38, 0.16]} />
        <meshStandardMaterial color="#111827" roughness={0.4} />
      </mesh>
    </group>
  )
}

/** Vitre teintée légèrement réfléchissante. */
export function Glass({ position, size, rotation = [0, 0, 0] }: { position: [number, number, number]; size: [number, number, number]; rotation?: [number, number, number] }) {
  return (
    <mesh position={position} rotation={rotation}>
      <boxGeometry args={size} />
      <meshStandardMaterial color="#1f3b57" metalness={0.6} roughness={0.08} />
    </mesh>
  )
}
