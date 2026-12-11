/**
 * Rayonnages à palettes : un module par emplacement, plaque de code
 * (A-01, R-02…) sur la lisse, et marchandises de décor dans les emplacements
 * que les scénarios n'utilisent pas.
 */
import { RACK_LOCATIONS } from '@/sim/layout/places'
import { locationSign } from '../textures'

const BAY_W = 2.4
const DEPTH = 1.25
const LEVEL = 1.75
/** Emplacements de décor : marchandises d'autres clients, non sélectionnables. */
const DECOR = new Set(['A-04', 'A-11', 'A-13', 'A-14', 'B-02', 'B-03'])

function Upright({ x, z }: { x: number; z: number }) {
  return (
    <mesh position={[x, 1.8, z]} castShadow>
      <boxGeometry args={[0.1, 3.6, 0.1]} />
      <meshStandardMaterial color="#1d4ed8" />
    </mesh>
  )
}

function Bay({ code }: { code: string }) {
  const r = RACK_LOCATIONS[code]
  const [x, y, z] = r.position
  const level = Math.round((y - 0.12) / LEVEL)
  const beamY = level * LEVEL
  return (
    <group>
      {level === 0 && [-1, 1].flatMap((sx) => [-1, 1].map((sz) => (
        <Upright key={`${sx}${sz}`} x={x + (sx * BAY_W) / 2} z={z + (sz * DEPTH) / 2} />
      )))}
      {[-1, 1].map((sz) => (
        <mesh key={sz} position={[x, beamY + 0.06, z + (sz * DEPTH) / 2]}>
          <boxGeometry args={[BAY_W, 0.12, 0.08]} />
          <meshStandardMaterial color="#f97316" />
        </mesh>
      ))}
      {level > 0 && (
        <mesh position={[x, beamY + 0.1, z]} receiveShadow>
          <boxGeometry args={[BAY_W - 0.1, 0.03, DEPTH]} />
          <meshStandardMaterial color="#94a3b8" />
        </mesh>
      )}
      <mesh position={[x, beamY + (level === 0 ? 0.3 : 0.05), z + DEPTH / 2 + 0.05]}>
        <planeGeometry args={[0.7, 0.35]} />
        <meshBasicMaterial map={locationSign(code, r.zone)} toneMapped={false} />
      </mesh>
      {DECOR.has(code) && (
        <group position={[x, y, z]}>
          <mesh position={[0, 0.07, 0]} castShadow>
            <boxGeometry args={[1.2, 0.14, 0.8]} />
            <meshStandardMaterial color="#a16207" />
          </mesh>
          <mesh position={[0, 0.72, 0]} castShadow>
            <boxGeometry args={[1.1, 1.15, 0.75]} />
            <meshStandardMaterial color="#cbd5e1" transparent opacity={0.85} roughness={0.3} />
          </mesh>
        </group>
      )}
    </group>
  )
}

export function Racks() {
  return (
    <group>
      {Object.keys(RACK_LOCATIONS).map((code) => <Bay key={code} code={code} />)}
    </group>
  )
}
