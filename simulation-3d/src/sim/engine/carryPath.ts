/**
 * Trajectoires de manutention, en points de passage 3D :
 * - un colis sort d'un véhicule par les portes arrière, pas à travers la caisse ;
 * - une palette est extraite du rayonnage par l'allée, abaissée, transportée
 *   à hauteur de fourches, puis relevée au niveau de l'emplacement visé ;
 * - entre les deux, l'objet est porté à hauteur constante.
 */
import type { Vec3 } from '../layout/places'

export type Path = Vec3[]

/** Hauteur de portée : à la main pour un colis, sur les fourches pour une palette. */
export const CARRY_HEIGHT = { package: 0.95, pallet: 0.2 } as const

export function rotate([x, y, z]: Vec3, heading: number): Vec3 {
  const c = Math.cos(heading)
  const s = Math.sin(heading)
  return [x * c + z * s, y, -x * s + z * c]
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

/** Point le long d'une polyligne, à la fraction `k` de sa longueur. */
export function along(path: Path, k: number): { pos: Vec3; travel: number | null } {
  if (path.length === 1) return { pos: path[0], travel: null }
  const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1], p[2] - path[i][2]))
  const total = lengths.reduce((a, b) => a + b, 0)
  if (total === 0) return { pos: path[0], travel: null }
  let remaining = Math.max(0, Math.min(1, k)) * total
  let travel: number | null = null
  for (let i = 0; i < lengths.length; i++) {
    const a = path[i]
    const b = path[i + 1]
    const flat = Math.hypot(b[0] - a[0], b[2] - a[2])
    if (flat > 0.05) travel = Math.atan2(-(b[2] - a[2]), b[0] - a[0])
    if (remaining <= lengths[i] || i === lengths.length - 1) {
      const f = lengths[i] === 0 ? 1 : Math.min(remaining / lengths[i], 1)
      return { pos: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], travel }
    }
    remaining -= lengths[i]
  }
  return { pos: path[path.length - 1], travel }
}

/**
 * Chemin complet : sortie du contenant de départ, portée, entrée dans le
 * contenant d'arrivée. `accessFrom`/`accessTo` vont de l'objet vers l'extérieur.
 */
export function carryPath(from: Vec3, accessFrom: Vec3[], to: Vec3, accessTo: Vec3[]): Path {
  return [from, ...accessFrom, ...[...accessTo].reverse(), to]
}

/**
 * Portion « portée » du chemin (fractions de longueur) : entre le dernier
 * point d'accès de départ et le premier point d'accès d'arrivée. Avant, le
 * porteur sort l'objet du contenant ; après, il l'y pose.
 */
export function carryRange(path: Path, accessFromLength: number): [number, number] {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1], p[2] - path[i][2]))
  const total = lengths.reduce((a, b) => a + b, 0) || 1
  const upTo = (n: number) => lengths.slice(0, n).reduce((a, b) => a + b, 0) / total
  return [upTo(accessFromLength), upTo(accessFromLength + 1)]
}
