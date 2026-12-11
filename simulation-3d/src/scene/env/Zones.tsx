/**
 * Marquages au sol des zones de travail (réception, contrôle, préparation…).
 */
import { PLACES, type PlaceDef } from '@/sim/layout/places'
import { TONE_COLORS } from '@/sim/model/phases'
import { floorText } from '../textures'

const TONE: Record<PlaceDef['tone'], string> = {
  neutral: '#64748b',
  info: TONE_COLORS.info,
  warning: TONE_COLORS.warning,
  danger: TONE_COLORS.danger,
  success: TONE_COLORS.success,
}

function Zone({ p }: { p: PlaceDef }) {
  const w = p.cols * p.spacing + 0.4
  const d = 2 * p.spacing + 0.3
  const [cx, , cz] = p.center
  const color = TONE[p.tone]
  const z = cz
  return (
    <group>
      <mesh position={[cx, 0.035, z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color={color} transparent opacity={0.14} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={`h${s}`} position={[cx, 0.04, z + (s * d) / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w, 0.08]} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`v${s}`} position={[cx + (s * w) / 2, 0.04, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.08, d]} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
      <mesh position={[cx, 0.045, z + d / 2 + 0.32]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[Math.max(w, 3.2), 0.4]} />
        <meshBasicMaterial map={floorText(p.label, color)} transparent toneMapped={false} />
      </mesh>
    </group>
  )
}

export function Zones() {
  return (
    <group>
      {Object.values(PLACES).map((p) => <Zone key={p.id} p={p} />)}
    </group>
  )
}
