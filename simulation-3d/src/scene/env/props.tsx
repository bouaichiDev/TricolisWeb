/**
 * Accessoires d'entrepôt réutilisables : poste informatique, imprimante
 * d'étiquettes ZPL, potelet, extincteur, pile de palettes vides, panneau.
 */
import { RoundedBox } from '@react-three/drei'
import { signBoard } from '../textures'

type V3 = [number, number, number]

export function Workstation({ position, rotation = 0, label }: { position: V3; rotation?: number; label: string }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.5, 0.05, 0.75]} />
        <meshStandardMaterial color="#d6dde4" roughness={0.6} metalness={0.2} />
      </mesh>
      {[[-0.68, -0.3], [0.68, -0.3], [-0.68, 0.3], [0.68, 0.3]].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 0.45, z]}>
          <boxGeometry args={[0.05, 0.9, 0.05]} />
          <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
      <group position={[-0.3, 0.93, -0.18]}>
        <mesh position={[0, 0.06, 0]}><boxGeometry args={[0.2, 0.02, 0.16]} /><meshStandardMaterial color="#1f2937" /></mesh>
        <mesh position={[0, 0.2, 0]}><boxGeometry args={[0.04, 0.26, 0.04]} /><meshStandardMaterial color="#1f2937" /></mesh>
        <mesh position={[0, 0.42, 0]} castShadow><boxGeometry args={[0.58, 0.36, 0.03]} /><meshStandardMaterial color="#0f172a" /></mesh>
        <mesh position={[0, 0.42, 0.017]}><planeGeometry args={[0.54, 0.32]} /><meshStandardMaterial color="#1e3a8a" emissive="#3b82f6" emissiveIntensity={0.6} /></mesh>
      </group>
      <mesh position={[-0.3, 0.935, 0.12]}><boxGeometry args={[0.45, 0.02, 0.15]} /><meshStandardMaterial color="#111827" /></mesh>
      <ZplPrinter position={[0.42, 0.925, -0.05]} />
      <mesh position={[0.15, 0.95, 0.2]} rotation={[0, 0.4, 0]}>
        <boxGeometry args={[0.07, 0.04, 0.17]} />
        <meshStandardMaterial color="#111827" />
      </mesh>
      <mesh position={[0, 1.55, -0.38]}>
        <planeGeometry args={[1.3, 0.32]} />
        <meshBasicMaterial map={signBoard(label, 'Poste de travail')} toneMapped={false} />
      </mesh>
    </group>
  )
}

/** Imprimante d'étiquettes thermique (ZPL) avec un rouleau d'étiquettes. */
export function ZplPrinter({ position }: { position: V3 }) {
  return (
    <group position={position}>
      <RoundedBox args={[0.26, 0.2, 0.32]} radius={0.03} smoothness={2} position={[0, 0.1, 0]} castShadow>
        <meshStandardMaterial color="#e5e7eb" roughness={0.5} />
      </RoundedBox>
      <mesh position={[0, 0.205, 0]}><boxGeometry args={[0.22, 0.02, 0.26]} /><meshStandardMaterial color="#374151" /></mesh>
      <mesh position={[0, 0.06, 0.17]} rotation={[0.2, 0, 0]}><planeGeometry args={[0.16, 0.12]} /><meshStandardMaterial color="#ffffff" /></mesh>
      <mesh position={[0.09, 0.16, 0.162]}><boxGeometry args={[0.03, 0.03, 0.01]} /><meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.2} toneMapped={false} /></mesh>
    </group>
  )
}

export function Bollard({ position }: { position: V3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.55, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.09, 1.1, 14]} />
        <meshStandardMaterial color="#facc15" roughness={0.45} />
      </mesh>
      {[0.75, 0.95].map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.093, 0.093, 0.07, 14]} />
          <meshStandardMaterial color="#111827" />
        </mesh>
      ))}
    </group>
  )
}

export function Extinguisher({ position, rotation = 0 }: { position: V3; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 1.55, 0]}><planeGeometry args={[0.3, 0.3]} /><meshStandardMaterial color="#dc2626" emissive="#7f1d1d" emissiveIntensity={0.3} /></mesh>
      <mesh position={[0, 0.85, 0.12]} castShadow>
        <cylinderGeometry args={[0.1, 0.1, 0.5, 14]} />
        <meshStandardMaterial color="#dc2626" roughness={0.35} metalness={0.2} />
      </mesh>
    </group>
  )
}

export function PalletStack({ position, count = 6 }: { position: V3; count?: number }) {
  return (
    <group position={position}>
      {Array.from({ length: count }, (_, i) => (
        <mesh key={i} position={[0, 0.075 + i * 0.15, 0]} rotation={[0, (i % 2) * 0.04, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.2, 0.14, 0.8]} />
          <meshStandardMaterial color={i % 2 ? '#b07d3d' : '#a16a2d'} roughness={0.9} />
        </mesh>
      ))}
    </group>
  )
}

export function RoadSign({ position, rotation = 0, title, sub }: { position: V3; rotation?: number; title: string; sub: string }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[-1.1, 1.1].map((x) => (
        <mesh key={x} position={[x, 1.2, 0]} castShadow>
          <cylinderGeometry args={[0.06, 0.06, 2.4, 8]} />
          <meshStandardMaterial color="#9ca3af" metalness={0.7} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 2.15, 0.04]} castShadow>
        <boxGeometry args={[2.8, 0.75, 0.06]} />
        <meshStandardMaterial color="#0f1d3a" />
      </mesh>
      <mesh position={[0, 2.15, 0.075]}>
        <planeGeometry args={[2.7, 0.66]} />
        <meshBasicMaterial map={signBoard(title, sub)} toneMapped={false} />
      </mesh>
    </group>
  )
}
