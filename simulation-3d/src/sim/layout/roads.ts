/**
 * Réseau routier de la scène : un petit graphe de nœuds reliés par des
 * tronçons. Un véhicule est toujours « sur » un nœud ; entre deux étapes,
 * il suit le plus court chemin calculé ici.
 */
export interface RoadNode {
  id: string
  label: string
  x: number
  z: number
  /** Quai : le véhicule s'y présente en marche arrière, l'arrière contre la porte. */
  dock?: { normalX: number; normalZ: number }
}

const node = (id: string, label: string, x: number, z: number, dock?: RoadNode['dock']): RoadNode => ({ id, label, x, z, dock })
const NORTH_FACING = { normalX: 0, normalZ: 1 }
const SOUTH_FACING = { normalX: 0, normalZ: -1 }

export const ROAD_NODES: Record<string, RoadNode> = Object.fromEntries(
  [
    node('w-end', 'Entrée ouest', -46, 0),
    node('j-shipper', 'Carrefour Maison Lumière', -34, 0),
    node('j-depotA-in', 'Accès quai réception', -4, 0),
    node('j-p1', 'Accès parking', -0.5, 0),
    node('j-p2', 'Accès parking', 3.5, 0),
    node('j-depotA-out', 'Accès quai expédition', 9.5, 0),
    node('j-depotB', 'Accès dépôt Grenoble', 24, 0),
    node('j-customer', 'Rue des Tilleuls', 34, 0),
    node('e-end', 'Sortie est', 46, 0),
    node('shipper-dock', 'Quai d’enlèvement Maison Lumière', -34, -9.6, NORTH_FACING),
    node('depotA-in', 'Quai de réception R1 — Lyon-Est', -4, -8.3, NORTH_FACING),
    node('depotA-out', 'Quai d’expédition E1 — Lyon-Est', 9.5, -8.3, NORTH_FACING),
    node('parking-1', 'Parking véhicules P1', -0.5, 7.5, SOUTH_FACING),
    node('parking-2', 'Parking véhicules P2', 3.5, 7.5, SOUTH_FACING),
    node('depotB-in', 'Quai de réception — Grenoble', 24, 8.6, SOUTH_FACING),
    node('customer-curb', '12 rue des Tilleuls', 34, -4.2),
  ].map((n) => [n.id, n]),
)

const ROAD_CHAIN = ['w-end', 'j-shipper', 'j-depotA-in', 'j-p1', 'j-p2', 'j-depotA-out', 'j-depotB', 'j-customer', 'e-end']
const SPURS: Array<[string, string]> = [
  ['j-shipper', 'shipper-dock'], ['j-depotA-in', 'depotA-in'], ['j-p1', 'parking-1'], ['j-p2', 'parking-2'],
  ['j-depotA-out', 'depotA-out'], ['j-depotB', 'depotB-in'], ['j-customer', 'customer-curb'],
]

export const ROAD_EDGES: Array<[string, string]> = [
  ...ROAD_CHAIN.slice(1).map((id, i) => [ROAD_CHAIN[i], id] as [string, string]),
  ...SPURS,
]

const dist = (a: RoadNode, b: RoadNode) => Math.hypot(a.x - b.x, a.z - b.z)

/** Plus court chemin (Dijkstra) entre deux nœuds ; lève une erreur si inaccessible. */
export function shortestPath(from: string, to: string): string[] {
  if (!ROAD_NODES[from] || !ROAD_NODES[to]) throw new Error(`Nœud routier inconnu : ${from} → ${to}`)
  const best = new Map<string, number>([[from, 0]])
  const prev = new Map<string, string>()
  const open = new Set([from])
  while (open.size) {
    const current = [...open].reduce((a, b) => (best.get(a)! <= best.get(b)! ? a : b))
    open.delete(current)
    if (current === to) break
    for (const [a, b] of ROAD_EDGES) {
      const next = a === current ? b : b === current ? a : null
      if (!next) continue
      const cost = best.get(current)! + dist(ROAD_NODES[current], ROAD_NODES[next])
      if (cost < (best.get(next) ?? Infinity)) {
        best.set(next, cost)
        prev.set(next, current)
        open.add(next)
      }
    }
  }
  if (from !== to && !prev.has(to)) throw new Error(`Aucun itinéraire ${from} → ${to}`)
  const path = [to]
  while (path[0] !== from) path.unshift(prev.get(path[0])!)
  return path
}
