/**
 * Équipement du dépôt et de ses abords : postes avec imprimante ZPL,
 * potelets aux quais, protections de rayonnage, allée piétonne, extincteurs,
 * palettes vides, borne de charge, barrière d'accès au parking, véhicules
 * stationnés, signalisation et projecteurs de façade.
 */
import { Bollard, Extinguisher, PalletStack, RoadSign, Workstation } from './props'
import { TruckModel, VanModel } from '../objects/vehicle/Models'

const NOOP = { onWheel: () => {}, onDoor: () => {} }

function Walkway({ from, to, z }: { from: number; to: number; z: number }) {
  return (
    <group>
      <mesh position={[(from + to) / 2, 0.036, z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[to - from, 1.2]} />
        <meshStandardMaterial color="#16a34a" transparent opacity={0.22} />
      </mesh>
      {[-0.6, 0.6].map((dz) => (
        <mesh key={dz} position={[(from + to) / 2, 0.04, z + dz]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[to - from, 0.07]} />
          <meshBasicMaterial color="#16a34a" />
        </mesh>
      ))}
    </group>
  )
}

function ChargingStation({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.7, 0]} castShadow>
        <boxGeometry args={[0.6, 1.4, 0.35]} />
        <meshStandardMaterial color="#334155" roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.05, 0.18]}>
        <planeGeometry args={[0.36, 0.2]} />
        <meshStandardMaterial color="#22c55e" emissive="#16a34a" emissiveIntensity={0.9} toneMapped={false} />
      </mesh>
    </group>
  )
}

function Gate({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.2, 0]} castShadow>
        <boxGeometry args={[1.4, 2.4, 1.4]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.6, 0.71]}>
        <planeGeometry args={[1.0, 0.6]} />
        <meshStandardMaterial color="#1e3a8a" metalness={0.5} roughness={0.1} />
      </mesh>
      <mesh position={[-2.4, 1.05, 0.5]} castShadow>
        <boxGeometry args={[3.6, 0.1, 0.1]} />
        <meshStandardMaterial color="#ef4444" />
      </mesh>
      <mesh position={[-0.6, 0.55, 0.5]}>
        <boxGeometry args={[0.25, 1.1, 0.25]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
    </group>
  )
}

function Floodlight({ x, z }: { x: number; z: number }) {
  return (
    <mesh position={[x, 4.15, z]} rotation={[0.5, 0, 0]}>
      <boxGeometry args={[0.6, 0.12, 0.3]} />
      <meshStandardMaterial color="#e5e7eb" emissive="#fff7d6" emissiveIntensity={1.4} toneMapped={false} />
    </mesh>
  )
}

export function Equipment({ density = 1 }: { density?: number }) {
  return (
    <group>
      <Workstation position={[-9.4, 0, -10.6]} rotation={Math.PI / 2} label="Réception" />
      <Workstation position={[13.4, 0, -12.4]} rotation={-Math.PI / 2} label="Expédition" />
      <Workstation position={[22.6, 0, 14]} rotation={Math.PI / 2} label="Réception GRE" />
      {[-6, -2, 7.5, 11.5].map((x) => <Bollard key={x} position={[x, 0, -8.9]} />)}
      {[22, 26].map((x) => <Bollard key={x} position={[x, 0, 9.2]} />)}
      <Walkway from={-10.6} to={14.6} z={-16.4} />
      <Extinguisher position={[-10.8, 0, -14]} rotation={Math.PI / 2} />
      <Extinguisher position={[6, 0, -23.3]} />
      <PalletStack position={[-1.6, 0, -16.9]} />
      {density > 0.5 && <PalletStack position={[-0.2, 0, -17.2]} count={4} />}
      <ChargingStation x={-6.2} z={-22.9} />
      <Gate x={7.4} z={4.6} />
      <RoadSign position={[-12, 0, 3.4]} title="TRICOLIS" sub="Dépôt Lyon-Est · quais R1 / E1" />
      <RoadSign position={[30.5, 0, -3.2]} rotation={Math.PI} title="Rue des Tilleuls" sub="Bron · n° 2 à 24" />
      {[-7, -1, 6, 12].map((x) => <Floodlight key={x} x={x} z={-8.0} />)}
      {density > 0.3 && (
        <group position={[10.5, 0, 8.2]} rotation={[0, Math.PI / 2, 0]}>
          <TruckModel color="#475569" refs={NOOP} label="Navette · GA-118-PL" />
        </group>
      )}
      {density > 0.6 && (
        <group position={[14, 0, 8.2]} rotation={[0, Math.PI / 2, 0]}>
          <VanModel color="#334155" refs={NOOP} label="Fourgon · FH-930-LY" />
        </group>
      )}
    </group>
  )
}
