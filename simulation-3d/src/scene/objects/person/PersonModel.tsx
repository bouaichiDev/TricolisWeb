/**
 * Personnage stylisé (≈ 1,75 m) : jambes et bras articulés aux hanches et
 * aux épaules, gilet haute visibilité à bandes réfléchissantes pour le
 * personnel terrain, casquette, scanner à la main.
 */
import { RoundedBox } from '@react-three/drei'
import type { Group } from 'three'
import { STYLE, type Outfit } from './outfits'

export interface Limbs { legL: Group | null; legR: Group | null; armL: Group | null; armR: Group | null }

function Limb({ y, x, len, w, color, setRef }: { y: number; x: number; len: number; w: number; color: string; setRef: (g: Group | null) => void }) {
  return (
    <group position={[x, y, 0]} ref={setRef}>
      <RoundedBox args={[w, len, w * 1.1]} radius={w * 0.4} smoothness={2} position={[0, -len / 2, 0]} castShadow>
        <meshStandardMaterial color={color} roughness={0.8} />
      </RoundedBox>
    </group>
  )
}

export function PersonModel({ outfit, onLimb, highlight }: { outfit: Outfit; onLimb: (k: keyof Limbs, g: Group | null) => void; highlight?: boolean }) {
  const s = STYLE[outfit]
  return (
    <group>
      <Limb x={-0.1} y={0.82} len={0.78} w={0.15} color={s.pants} setRef={(g) => onLimb('legL', g)} />
      <Limb x={0.1} y={0.82} len={0.78} w={0.15} color={s.pants} setRef={(g) => onLimb('legR', g)} />
      {[-0.1, 0.1].map((x) => (
        <mesh key={x} position={[x, 0.05, 0.05]} castShadow>
          <boxGeometry args={[0.15, 0.1, 0.27]} />
          <meshStandardMaterial color="#111827" />
        </mesh>
      ))}
      <RoundedBox args={[0.44, 0.62, 0.26]} radius={0.08} smoothness={2} position={[0, 1.13, 0]} castShadow>
        <meshStandardMaterial color={s.shirt} roughness={0.8} emissive={highlight ? '#60a5fa' : '#000000'} emissiveIntensity={highlight ? 0.4 : 0} />
      </RoundedBox>
      {s.vest && (
        <group>
          <RoundedBox args={[0.46, 0.46, 0.28]} radius={0.07} smoothness={2} position={[0, 1.08, 0]} castShadow>
            <meshStandardMaterial color={s.vest} roughness={0.6} />
          </RoundedBox>
          {[0.98, 1.14].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <boxGeometry args={[0.47, 0.035, 0.29]} />
              <meshStandardMaterial color="#e5e7eb" metalness={0.8} roughness={0.2} />
            </mesh>
          ))}
        </group>
      )}
      <Limb x={-0.28} y={1.4} len={0.6} w={0.11} color={s.shirt} setRef={(g) => onLimb('armL', g)} />
      <group position={[0.28, 1.4, 0]} ref={(g) => onLimb('armR', g)}>
        <RoundedBox args={[0.11, 0.6, 0.12]} radius={0.045} smoothness={2} position={[0, -0.3, 0]} castShadow>
          <meshStandardMaterial color={s.shirt} roughness={0.8} />
        </RoundedBox>
        {s.scanner && (
          <group position={[0, -0.6, 0.08]}>
            <mesh castShadow>
              <boxGeometry args={[0.08, 0.06, 0.2]} />
              <meshStandardMaterial color="#111827" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.035, -0.02]}>
              <boxGeometry args={[0.06, 0.01, 0.1]} />
              <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.8} />
            </mesh>
          </group>
        )}
      </group>
      <mesh position={[0, 1.5, 0]}>
        <cylinderGeometry args={[0.06, 0.07, 0.08, 10]} />
        <meshStandardMaterial color="#e0ac69" />
      </mesh>
      <mesh position={[0, 1.65, 0]} castShadow>
        <sphereGeometry args={[0.13, 18, 14]} />
        <meshStandardMaterial color="#e0ac69" roughness={0.7} />
      </mesh>
      {s.cap ? (
        <group position={[0, 1.71, 0]}>
          <mesh>
            <sphereGeometry args={[0.135, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={s.cap} />
          </mesh>
          <mesh position={[0, 0, 0.13]} rotation={[0.15, 0, 0]}>
            <boxGeometry args={[0.2, 0.02, 0.12]} />
            <meshStandardMaterial color={s.cap} />
          </mesh>
        </group>
      ) : (
        <mesh position={[0, 1.72, -0.01]}>
          <sphereGeometry args={[0.135, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.2]} />
          <meshStandardMaterial color={outfit === 'civilian' ? '#7c4a1e' : '#2b1d14'} />
        </mesh>
      )}
    </group>
  )
}
