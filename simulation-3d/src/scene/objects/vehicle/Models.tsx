/**
 * Porteur 12 t et fourgon 20 m³ : cabines profilées (pare-brise incliné,
 * calandre, phares, rétroviseurs, déflecteur), châssis, ailes et roues.
 */
import { RoundedBox } from '@react-three/drei'
import type { Group } from 'three'
import { CargoBox } from './CargoBox'
import { TRUCK, VAN } from './dims'
import { Fender, Glass, Light, Mirror, Wheel } from './parts'

export interface ModelRefs {
  onWheel: (i: number, g: Group | null) => void
  onDoor: (i: number, g: Group | null) => void
}

const wheelRef = (refs: ModelRefs, i: number) => (el: Group | null) => refs.onWheel(i, el)


export function TruckModel({ color, refs, label }: { color: string; refs: ModelRefs; label: string }) {
  const W = TRUCK.cargo.width
  return (
    <group>
      <mesh position={[-1.3, 0.62, 0]} castShadow>
        <boxGeometry args={[6.1, 0.22, 1.1]} />
        <meshStandardMaterial color="#1f2328" />
      </mesh>
      <RoundedBox args={[1.55, 1.95, W]} radius={0.14} smoothness={3} position={[0.98, 1.66, 0]} castShadow>
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.2} />
      </RoundedBox>
      <mesh position={[0.62, 2.78, 0]} rotation={[0, 0, 0.25]} castShadow>
        <boxGeometry args={[0.9, 0.3, W - 0.2]} />
        <meshStandardMaterial color={color} roughness={0.35} />
      </mesh>
      <Glass position={[1.74, 2.05, 0]} size={[0.05, 0.85, W - 0.3]} rotation={[0, 0, 0.08]} />
      {[-1, 1].map((s) => <Glass key={s} position={[1.15, 2.05, s * (W / 2 + 0.005)]} size={[0.9, 0.6, 0.02]} />)}
      <mesh position={[1.77, 1.12, 0]}>
        <boxGeometry args={[0.04, 0.55, 1.4]} />
        <meshStandardMaterial color="#2b3038" metalness={0.5} roughness={0.4} />
      </mesh>
      {[0.98, 1.1, 1.22, 1.34].map((y) => (
        <mesh key={y} position={[1.795, y, 0]}>
          <boxGeometry args={[0.02, 0.04, 1.3]} />
          <meshStandardMaterial color="#9aa4ae" metalness={0.8} />
        </mesh>
      ))}
      {[-1, 1].map((s) => <Light key={s} position={[1.77, 0.98, s * 0.88]} color="#fff7d6" size={[0.06, 0.18, 0.36]} />)}
      <mesh position={[1.82, 0.66, 0]} castShadow>
        <boxGeometry args={[0.16, 0.26, W + 0.05]} />
        <meshStandardMaterial color="#2b3038" roughness={0.6} />
      </mesh>
      <mesh position={[1.76, 1.62, 0]}>
        <boxGeometry args={[0.03, 0.06, W - 0.1]} />
        <meshStandardMaterial color="#f59e0b" />
      </mesh>
      {[-1, 1].map((s) => <Mirror key={s} x={1.55} y={2.1} z={s * (W / 2 + 0.22)} />)}
      <CargoBox onDoor={refs.onDoor} d={TRUCK.cargo} label={label} />
      {TRUCK.axles.flatMap((x, a) => [-1, 1].map((s, j) => (
        <group key={`${a}${s}`}>
          <Wheel ref={wheelRef(refs, a * 2 + j)} x={x} z={s * (W / 2 - 0.12)} r={0.48} />
          {a === 0 && <Fender x={x} y={1.0} z={s * (W / 2 - 0.1)} w={1.1} />}
        </group>
      )))}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[-3.0, 1.0, s * (W / 2 - 0.1)]} castShadow>
          <boxGeometry args={[2.0, 0.08, 0.4]} />
          <meshStandardMaterial color="#1f2328" />
        </mesh>
      ))}
    </group>
  )
}

export function VanModel({ color, refs, label }: { color: string; refs: ModelRefs; label: string }) {
  const W = VAN.cargo.width
  return (
    <group>
      <mesh position={[-0.6, 0.55, 0]} castShadow>
        <boxGeometry args={[4.1, 0.2, 1.0]} />
        <meshStandardMaterial color="#1f2328" />
      </mesh>
      <RoundedBox args={[1.05, 1.0, W]} radius={0.12} smoothness={3} position={[1.0, 1.05, 0]} castShadow>
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.2} />
      </RoundedBox>
      <RoundedBox args={[0.75, 1.55, W]} radius={0.1} smoothness={3} position={[0.42, 1.6, 0]} castShadow>
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.2} />
      </RoundedBox>
      <Glass position={[0.86, 1.95, 0]} size={[0.05, 0.7, W - 0.24]} rotation={[0, 0, 0.5]} />
      {[-1, 1].map((s) => <Glass key={s} position={[0.45, 1.95, s * (W / 2 + 0.005)]} size={[0.55, 0.5, 0.02]} />)}
      <mesh position={[1.53, 0.98, 0]}>
        <boxGeometry args={[0.04, 0.32, 1.1]} />
        <meshStandardMaterial color="#2b3038" metalness={0.5} />
      </mesh>
      {[-1, 1].map((s) => <Light key={s} position={[1.52, 1.2, s * 0.72]} color="#fff7d6" size={[0.05, 0.14, 0.32]} />)}
      <mesh position={[1.56, 0.66, 0]} castShadow>
        <boxGeometry args={[0.12, 0.22, W + 0.04]} />
        <meshStandardMaterial color="#2b3038" />
      </mesh>
      {[-1, 1].map((s) => <Mirror key={s} x={0.75} y={1.85} z={s * (W / 2 + 0.18)} />)}
      <CargoBox onDoor={refs.onDoor} d={VAN.cargo} label={label} />
      {VAN.axles.flatMap((x, a) => [-1, 1].map((s, j) => (
        <group key={`${a}${s}`}>
          <Wheel ref={wheelRef(refs, a * 2 + j)} x={x} z={s * (W / 2 - 0.1)} r={0.4} />
          <Fender x={x} y={0.86} z={s * (W / 2 - 0.08)} w={0.95} />
        </group>
      )))}
    </group>
  )
}

