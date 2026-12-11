/**
 * Décor (arbres feuillus et conifères, haies, lampadaires) : purement
 * visuel, instancié pour rester léger.
 */
import { Instance, Instances } from '@react-three/drei'

type P = [x: number, z: number, s: number]

const BROADLEAF: P[] = [
  [-46, -14, 1.1], [-24, 9, 1], [-20, -16, 1.2], [-16, -27, 1], [18, -12, 1], [20, -21, 1.2],
  [41, -18, 1.3], [44, -6, 1], [34, 18, 1.1], [12, 14, 1], [-8, 16, 1.1], [44, 24, 1.2],
]
const CONIFER: P[] = [[-44, 8, 1.2], [-26, 14, 1.1], [26, -25, 1.3], [42, 10, 1.1], [8, 20, 1.2], [-14, 24, 1], [-48, -24, 1.3], [48, -24, 1.2]]
const HEDGES: Array<[x: number, z: number, length: number, rotY: number]> = [
  [28.6, -12, 6, Math.PI / 2], [39.4, -12, 6, Math.PI / 2], [-44, -15, 10, Math.PI / 2], [-6, 4.4, 6, 0],
]
const LAMPS = [-40, -26, -12, 16, 30, 42]

function Broadleaf({ trees }: { trees: P[] }) {
  return (
    <group>
      <Instances limit={trees.length} castShadow>
        <cylinderGeometry args={[0.16, 0.24, 1.8, 7]} />
        <meshStandardMaterial color="#6b4423" roughness={0.9} />
        {trees.map(([x, z, s]) => <Instance key={`${x}${z}`} position={[x, 0.9 * s, z]} scale={s} />)}
      </Instances>
      {[[0, 2.5, 0, 1.25, '#3f7d20'], [0.55, 2.2, 0.3, 0.85, '#4d8f2a'], [-0.5, 2.25, -0.25, 0.9, '#356b1b'], [0.1, 3.05, -0.1, 0.8, '#5a9e33']].map(([dx, dy, dz, r, color], i) => (
        <Instances key={i} limit={trees.length} castShadow>
          <icosahedronGeometry args={[r as number, 1]} />
          <meshStandardMaterial color={color as string} flatShading roughness={0.85} />
          {trees.map(([x, z, s]) => <Instance key={`${x}${z}`} position={[x + (dx as number) * s, (dy as number) * s, z + (dz as number) * s]} scale={s} />)}
        </Instances>
      ))}
    </group>
  )
}

function Conifers({ trees }: { trees: P[] }) {
  return (
    <group>
      <Instances limit={trees.length} castShadow>
        <cylinderGeometry args={[0.14, 0.2, 1, 6]} />
        <meshStandardMaterial color="#5b3a1e" />
        {trees.map(([x, z, s]) => <Instance key={`${x}${z}`} position={[x, 0.5 * s, z]} scale={s} />)}
      </Instances>
      {[[1.3, 1.6, 1.5], [1.0, 1.4, 2.4], [0.65, 1.1, 3.2]].map(([r, h, y], i) => (
        <Instances key={i} limit={trees.length} castShadow>
          <coneGeometry args={[r, h, 8]} />
          <meshStandardMaterial color={['#1f5130', '#24603a', '#2b6e42'][i]} flatShading />
          {trees.map(([x, z, s]) => <Instance key={`${x}${z}`} position={[x, y * s, z]} scale={s} />)}
        </Instances>
      ))}
    </group>
  )
}

function Lamps() {
  return (
    <group>
      <Instances limit={LAMPS.length} castShadow>
        <cylinderGeometry args={[0.07, 0.1, 5, 8]} />
        <meshStandardMaterial color="#4b5563" metalness={0.5} roughness={0.4} />
        {LAMPS.map((x) => <Instance key={x} position={[x, 2.5, -2.7]} />)}
      </Instances>
      <Instances limit={LAMPS.length}>
        <boxGeometry args={[0.08, 0.08, 1.2]} />
        <meshStandardMaterial color="#4b5563" metalness={0.5} />
        {LAMPS.map((x) => <Instance key={x} position={[x, 4.95, -2.15]} />)}
      </Instances>
      <Instances limit={LAMPS.length}>
        <boxGeometry args={[0.3, 0.12, 0.55]} />
        <meshStandardMaterial color="#e5e7eb" emissive="#fde68a" emissiveIntensity={0.35} />
        {LAMPS.map((x) => <Instance key={x} position={[x, 4.88, -1.55]} />)}
      </Instances>
    </group>
  )
}

/** `density` (0 → 1) : part des arbres affichés selon le niveau graphique. */
export function Decor({ density = 1 }: { density?: number }) {
  const keep = <T,>(list: T[]) => list.filter((_, i) => (i * 0.618) % 1 < density + 0.001)
  return (
    <group>
      <Broadleaf trees={keep(BROADLEAF)} />
      <Conifers trees={keep(CONIFER)} />
      <Instances limit={HEDGES.length} castShadow receiveShadow>
        <boxGeometry args={[1, 0.8, 0.7]} />
        <meshStandardMaterial color="#3a7a2a" roughness={1} />
        {HEDGES.map(([x, z, len, r]) => <Instance key={`${x}${z}`} position={[x, 0.4, z]} scale={[len, 1, 1]} rotation={[0, r, 0]} />)}
      </Instances>
      <Lamps />
    </group>
  )
}
