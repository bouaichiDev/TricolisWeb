/**
 * Entrepôt du donneur d'ordre et adresse du destinataire final.
 */
import { signBoard } from '../textures'
import { Building } from './Building'
import { DockDoor } from './DockDoor'

function Shelf({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      {[0.6, 1.5, 2.4].map((y) => (
        <mesh key={y} position={[0, y, 0]} castShadow>
          <boxGeometry args={[3, 0.06, 0.9]} />
          <meshStandardMaterial color="#65a30d" />
        </mesh>
      ))}
      {[-0.9, 0, 0.9].flatMap((dx) => [0.6, 1.5].map((y) => (
        <mesh key={`${dx}${y}`} position={[dx, y + 0.3, 0]} castShadow>
          <boxGeometry args={[0.7, 0.5, 0.6]} />
          <meshStandardMaterial color="#d4b483" />
        </mesh>
      )))}
    </group>
  )
}

export function ShipperSite() {
  return (
    <group>
      <Building x0={-42} x1={-27} z0={-21} z1={-9.6} heights={{ n: 4.5, w: 4.5, s: 1, e: 1 }}
        openings={[{ side: 's', at: -34, width: 3.4 }]} floor="#e7e5e4" trim="#365314" />
      <DockDoor id="shipper-dock" x={-34} z={-9.6} label="Quai Q1" sub="Enlèvement" />
      <mesh position={[-34.5, 3.3, -20.8]}>
        <planeGeometry args={[8, 2]} />
        <meshBasicMaterial map={signBoard('MAISON LUMIÈRE', 'Donneur d’ordre · Décines', '#1a2e05', '#facc15')} toneMapped={false} />
      </mesh>
      <Shelf x={-39.5} z={-19.8} />
      <Shelf x={-30.5} z={-19.8} />
      <Shelf x={-30.5} z={-15.8} />
    </group>
  )
}

export function CustomerHouse() {
  return (
    <group>
      <mesh position={[34, 1.4, -14]} castShadow receiveShadow>
        <boxGeometry args={[8, 2.8, 6]} />
        <meshStandardMaterial color="#fef3c7" />
      </mesh>
      <mesh position={[34, 3.5, -14]} rotation={[0, Math.PI / 4, 0]} scale={[1, 0.55, 1]} castShadow>
        <coneGeometry args={[6.2, 3, 4]} />
        <meshStandardMaterial color="#b45309" />
      </mesh>
      <mesh position={[34, 1.05, -10.98]}>
        <boxGeometry args={[1.1, 2.1, 0.05]} />
        <meshStandardMaterial color="#7c2d12" />
      </mesh>
      {[-2.6, 2.6].map((dx) => (
        <mesh key={dx} position={[34 + dx, 1.6, -10.97]}>
          <boxGeometry args={[1.3, 0.9, 0.04]} />
          <meshStandardMaterial color="#93c5fd" emissive="#1e3a8a" emissiveIntensity={0.15} />
        </mesh>
      ))}
      <mesh position={[34, 0.02, -9.6]} receiveShadow>
        <boxGeometry args={[4, 0.04, 2.6]} />
        <meshStandardMaterial color="#d6d3d1" />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[34 + s * 3.6, 0.45, -8.2]}>
          <boxGeometry args={[3.2, 0.9, 0.08]} />
          <meshStandardMaterial color="#f5f5f4" />
        </mesh>
      ))}
      <mesh position={[38.4, 1.6, -8.4]}>
        <planeGeometry args={[3.2, 0.8]} />
        <meshBasicMaterial map={signBoard('12 rue des Tilleuls', 'Bron · destinataire', '#134e4a', '#2dd4bf')} toneMapped={false} />
      </mesh>
    </group>
  )
}
