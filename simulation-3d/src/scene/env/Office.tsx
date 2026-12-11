/**
 * Bureau vitré de planification / back-office : cadre aluminium, cloisons
 * vitrées, bureaux avec écrans, fauteuils et plante.
 */
import { signBoard } from '../textures'

const W = 3.2
const D = 3.4
const H = 2.5

function Post({ x, z }: { x: number; z: number }) {
  return (
    <mesh position={[x, H / 2, z]} castShadow>
      <boxGeometry args={[0.08, H, 0.08]} />
      <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.3} />
    </mesh>
  )
}

function Desk({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.4, 0.05, 0.7]} />
        <meshStandardMaterial color="#e7d8c0" roughness={0.6} />
      </mesh>
      {[-0.6, 0.6].map((dx) => (
        <mesh key={dx} position={[dx, 0.37, 0]}>
          <boxGeometry args={[0.05, 0.74, 0.6]} />
          <meshStandardMaterial color="#475569" />
        </mesh>
      ))}
      {[-0.3, 0.3].map((dx) => (
        <group key={dx} position={[dx, 0.98, -0.2]}>
          <mesh>
            <boxGeometry args={[0.52, 0.32, 0.03]} />
            <meshStandardMaterial color="#111827" />
          </mesh>
          <mesh position={[0, 0, 0.017]}>
            <planeGeometry args={[0.48, 0.28]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.55} />
          </mesh>
        </group>
      ))}
      <group position={[0, 0, 0.6]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <boxGeometry args={[0.48, 0.08, 0.48]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        <mesh position={[0, 0.75, 0.22]} castShadow>
          <boxGeometry args={[0.46, 0.55, 0.06]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.03, 0.2, 0.44, 8]} />
          <meshStandardMaterial color="#6b7280" />
        </mesh>
      </group>
    </group>
  )
}

export function Office({ x, z }: { x: number; z: number }) {
  const corners: Array<[number, number]> = [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#cbd5e1" />
      </mesh>
      {corners.map(([cx, cz]) => <Post key={`${cx}${cz}`} x={cx} z={cz} />)}
      {[[0, D / 2, W, 0], [W / 2, 0, D, Math.PI / 2]].map(([px, pz, len, rot]) => (
        <group key={`${px}${pz}`}>
          <mesh position={[px, H / 2, pz]} rotation={[0, rot, 0]}>
            <boxGeometry args={[len, H, 0.03]} />
            <meshStandardMaterial color="#bfdbfe" transparent opacity={0.28} roughness={0.05} metalness={0.3} depthWrite={false} />
          </mesh>
          <mesh position={[px, H, pz]} rotation={[0, rot, 0]}>
            <boxGeometry args={[len, 0.08, 0.08]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.7} />
          </mesh>
          <mesh position={[px, 1.05, pz]} rotation={[0, rot, 0]}>
            <boxGeometry args={[len, 0.04, 0.05]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.7} />
          </mesh>
        </group>
      ))}
      <Desk x={-0.3} z={-0.9} />
      <Desk x={-0.3} z={0.7} />
      <group position={[1.15, 0, 1.25]}>
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.18, 0.14, 0.4, 10]} />
          <meshStandardMaterial color="#e2e8f0" />
        </mesh>
        <mesh position={[0, 0.65, 0]} castShadow>
          <icosahedronGeometry args={[0.32, 1]} />
          <meshStandardMaterial color="#3f7d20" flatShading />
        </mesh>
      </group>
      <mesh position={[0, H + 0.4, D / 2 + 0.05]}>
        <planeGeometry args={[2.8, 0.7]} />
        <meshBasicMaterial map={signBoard('Bureau', 'Planification · back-office')} toneMapped={false} />
      </mesh>
    </group>
  )
}
