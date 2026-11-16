/**
 * Coque de bâtiment « en coupe » : sol, murs hauts côté caméra opposé et
 * murets bas côté caméra, pour voir l'intérieur en vue isométrique.
 * Les ouvertures (portes de quai) découpent les murs.
 */
type Side = 'n' | 's' | 'e' | 'w'

export interface Opening { side: Side; at: number; width: number }

interface BuildingProps {
  x0: number; x1: number; z0: number; z1: number
  heights: Record<Side, number>
  openings?: Opening[]
  floor?: string
  wall?: string
  trim?: string
}

const T = 0.25

function wallPieces(from: number, to: number, cuts: Array<[number, number]>): Array<[number, number]> {
  const pieces: Array<[number, number]> = []
  let cursor = from
  for (const [a, b] of [...cuts].sort((p, q) => p[0] - q[0])) {
    if (a > cursor) pieces.push([cursor, a])
    cursor = Math.max(cursor, b)
  }
  if (cursor < to) pieces.push([cursor, to])
  return pieces
}

export function Building({ x0, x1, z0, z1, heights, openings = [], floor = '#e5e7eb', wall = '#f1f5f9', trim = '#1e3a8a' }: BuildingProps) {
  const sides: Array<{ side: Side; horizontal: boolean; fixed: number; from: number; to: number }> = [
    { side: 'n', horizontal: true, fixed: z0, from: x0, to: x1 },
    { side: 's', horizontal: true, fixed: z1, from: x0, to: x1 },
    { side: 'w', horizontal: false, fixed: x0, from: z0, to: z1 },
    { side: 'e', horizontal: false, fixed: x1, from: z0, to: z1 },
  ]
  return (
    <group>
      <mesh position={[(x0 + x1) / 2, 0.03, (z0 + z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[x1 - x0, z1 - z0]} />
        <meshStandardMaterial color={floor} roughness={0.9} />
      </mesh>
      {sides.flatMap(({ side, horizontal, fixed, from, to }) => {
        const h = heights[side]
        const cuts = openings.filter((o) => o.side === side).map((o) => [o.at - o.width / 2, o.at + o.width / 2] as [number, number])
        return wallPieces(from, to, cuts).flatMap(([a, b]) => {
          const len = b - a
          const mid = (a + b) / 2
          const pos: [number, number, number] = horizontal ? [mid, h / 2, fixed] : [fixed, h / 2, mid]
          const size: [number, number, number] = horizontal ? [len, h, T] : [T, h, len]
          const capPos: [number, number, number] = [pos[0], h + 0.05, pos[2]]
          const capSize: [number, number, number] = horizontal ? [len, 0.1, T + 0.06] : [T + 0.06, 0.1, len]
          return [
            <mesh key={`${side}-${a}`} position={pos} castShadow receiveShadow>
              <boxGeometry args={size} />
              <meshStandardMaterial color={wall} roughness={0.8} />
            </mesh>,
            <mesh key={`${side}-${a}-cap`} position={capPos}>
              <boxGeometry args={capSize} />
              <meshStandardMaterial color={trim} />
            </mesh>,
          ]
        })
      })}
    </group>
  )
}
