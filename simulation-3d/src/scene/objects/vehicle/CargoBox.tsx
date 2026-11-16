/**
 * Caisse de transport : toit, face avant et bas de caisse pleins (livrée
 * Tricolis), flancs supérieurs vitrés « en coupe » pour voir les colis à bord,
 * montants, feux arrière et portes battantes animées.
 */
import type { Group } from 'three'
import { signBoard } from '../../textures'
import { Light } from './parts'

export interface CargoDims { length: number; height: number; width: number; floor: number }

const WHITE = '#f4f6f8'

/** `onDoor` reçoit les deux portes (gauche, droite) pour l'animation d'ouverture. */
export function CargoBox({ d, label, onDoor }: { d: CargoDims; label: string; onDoor: (i: number, g: Group | null) => void }) {
  const { length: L, height: H, width: W, floor: F } = d
  const skirt = H * 0.36
  const ribs = Math.max(2, Math.round(L / 1.05))
  const setDoor = (i: number) => (el: Group | null) => onDoor(i, el)
  return (
    <group>
      <mesh position={[-L / 2, F - 0.06, 0]} castShadow receiveShadow>
        <boxGeometry args={[L, 0.12, W]} />
        <meshStandardMaterial color="#3b4048" />
      </mesh>
      <mesh position={[-L / 2, F + H, 0]} castShadow>
        <boxGeometry args={[L + 0.04, 0.08, W + 0.04]} />
        <meshStandardMaterial color={WHITE} roughness={0.5} />
      </mesh>
      <mesh position={[-0.03, F + H / 2, 0]} castShadow>
        <boxGeometry args={[0.06, H, W]} />
        <meshStandardMaterial color={WHITE} roughness={0.5} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[-L / 2, F + skirt / 2, (s * W) / 2]} castShadow>
            <boxGeometry args={[L, skirt, 0.05]} />
            <meshStandardMaterial color={WHITE} roughness={0.5} />
          </mesh>
          <mesh position={[-L / 2, F + skirt / 2, s * (W / 2 + 0.03)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
            <planeGeometry args={[L * 0.92, skirt * 0.86]} />
            <meshBasicMaterial map={signBoard('TRICOLIS', label)} toneMapped={false} />
          </mesh>
          <mesh position={[-L / 2, F + skirt + (H - skirt) / 2, (s * W) / 2]}>
            <boxGeometry args={[L, H - skirt, 0.03]} />
            <meshStandardMaterial color="#dbeafe" transparent opacity={0.22} roughness={0.05} metalness={0.2} depthWrite={false} />
          </mesh>
          {Array.from({ length: ribs + 1 }, (_, i) => (
            <mesh key={i} position={[-(i * L) / ribs, F + H / 2, s * (W / 2 + 0.02)]}>
              <boxGeometry args={[0.07, H, 0.05]} />
              <meshStandardMaterial color="#cfd6de" metalness={0.4} roughness={0.4} />
            </mesh>
          ))}
          <mesh position={[-L / 2, F + skirt, s * (W / 2 + 0.035)]}>
            <boxGeometry args={[L, 0.08, 0.02]} />
            <meshStandardMaterial color="#f59e0b" />
          </mesh>
          <Light position={[-L - 0.02, F + 0.25, s * (W / 2 - 0.18)]} color="#ef4444" size={[0.05, 0.22, 0.16]} />
        </group>
      ))}
      {[-1, 1].map((s, i) => (
        <group key={`door${s}`} ref={setDoor(i)} position={[-L, F, (s * W) / 2]}>
          <mesh position={[-0.03, H / 2, (-s * W) / 4]} castShadow>
            <boxGeometry args={[0.05, H, W / 2 - 0.02]} />
            <meshStandardMaterial color={WHITE} roughness={0.5} />
          </mesh>
          <mesh position={[-0.06, H / 2, (-s * W) / 4]}>
            <boxGeometry args={[0.02, H * 0.9, 0.04]} />
            <meshStandardMaterial color="#9aa4ae" metalness={0.6} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
