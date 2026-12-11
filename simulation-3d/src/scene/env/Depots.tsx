/**
 * Dépôts Tricolis : Lyon-Est (A, au nord de la route) et Grenoble (B, au sud).
 */
import { signBoard } from '../textures'
import { Building } from './Building'
import { DockDoor } from './DockDoor'
import { Office } from './Office'

function Sign({ position, rotationY = 0, title, sub, w = 8 }: { position: [number, number, number]; rotationY?: number; title: string; sub: string; w?: number }) {
  return (
    <mesh position={position} rotation={[0, rotationY, 0]}>
      <planeGeometry args={[w, w / 4]} />
      <meshBasicMaterial map={signBoard(title, sub)} toneMapped={false} />
    </mesh>
  )
}

function Counter() {
  return (
    <group position={[12.6, 0, -19.6]}>
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[2.8, 1.1, 0.6]} />
        <meshStandardMaterial color="#0f1d3a" />
      </mesh>
      <mesh position={[0, 1.12, 0]}>
        <boxGeometry args={[2.9, 0.05, 0.7]} />
        <meshStandardMaterial color="#f59e0b" />
      </mesh>
    </group>
  )
}

export function DepotA() {
  return (
    <group>
      <Building x0={-11} x1={15} z0={-23.5} z1={-8.3} heights={{ n: 4.5, w: 4.5, s: 1, e: 1 }}
        openings={[{ side: 's', at: -4, width: 3.4 }, { side: 's', at: 9.5, width: 3.4 }, { side: 'e', at: -16.6, width: 2.4 }]} />
      <DockDoor id="depotA-in" x={-4} z={-8.3} label="Quai R1" sub="Réception" />
      <DockDoor id="depotA-out" x={9.5} z={-8.3} label="Quai E1" sub="Expédition" />
      <Sign position={[2, 3.3, -23.3]} title="TRICOLIS" sub="Dépôt Lyon-Est · DEP-LYS" />
      <Sign position={[15.2, 1.6, -13.5]} rotationY={Math.PI / 2} title="Retrait" sub="Comptoir clients" w={3} />
      <Office x={-9.3} z={-21.6} />
      <Counter />
    </group>
  )
}

export function DepotB() {
  return (
    <group>
      <Building x0={18} x1={30} z0={8.6} z1={21.5} heights={{ n: 1, w: 4.5, s: 4.5, e: 1 }} openings={[{ side: 'n', at: 24, width: 3.4 }]} />
      <DockDoor id="depotB-in" x={24} z={8.6} label="Quai R1" sub="Grenoble" flip />
      <Sign position={[24, 3.3, 21.3]} rotationY={Math.PI} title="TRICOLIS" sub="Dépôt Grenoble · DEP-GRE" w={7} />
    </group>
  )
}
