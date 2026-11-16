/**
 * Équipe d'une étape : qui porte les colis, qui scanne, qui conduit le
 * transpalette ou le chariot. Par défaut, l'acteur du rôle de l'étape ;
 * une étape peut préciser son équipe (`step.crew`).
 */
import { ROLES } from '../../data/parties'
import type { Step, World } from '../../model/types'

export const DRIVERS: Record<string, string> = { 'VH-01': 'drv-karim', 'VH-02': 'drv-sophie' }
export const STAFF = ['clk-lucas', 'clk-nadia', 'drv-karim', 'drv-sophie', 'shp-paul']

/** Véhicule concerné : il roule, s'ouvre, ou des colis y entrent/en sortent. */
export function involvedVehicle(before: World, after: World): string | null {
  for (const [id, v] of Object.entries(after.vehicles)) {
    const b = before.vehicles[id]
    if (b && (b.node !== v.node || b.cargoOpen !== v.cargoOpen)) return id
  }
  for (const p of Object.values(after.packages)) {
    const b = before.packages[p.id]?.loc
    if (p.loc.kind === 'vehicle' && b?.kind !== 'vehicle') return p.loc.vehicle
    if (b?.kind === 'vehicle' && p.loc.kind !== 'vehicle') return b.vehicle
  }
  return null
}

const inDepotB = (w: World) => Object.values(w.packages).some((p) =>
  (p.loc.kind === 'place' && p.loc.place.startsWith('depotB')) || (p.loc.kind === 'rack' && p.loc.code.startsWith('B-')))

const present = (w: World, id: string) => Boolean(w.actors[id]) && w.actors[id].spot !== 'hidden'

/** Personne qui agit pour le rôle de l'étape. */
export function roleActor(step: Step | undefined, before: World, after: World): string | null {
  const vehicle = involvedVehicle(before, after)
  switch (step?.actor) {
    case ROLES.driver: {
      if (vehicle && DRIVERS[vehicle]) return DRIVERS[vehicle]
      return Object.values(DRIVERS).find((d) => present(after, d) && !after.actors[d].spot.startsWith('vehicle:')) ?? null
    }
    case ROLES.clerk:
      return inDepotB(after) || inDepotB(before) ? 'clk-nadia' : 'clk-lucas'
    case ROLES.shipper:
      return present(after, 'shp-paul') ? 'shp-paul' : null
    case ROLES.recipient:
      return present(after, 'rcp-client') ? 'rcp-client' : null
    default:
      return null
  }
}

export interface Crew { carrier: string | null; scanner: string | null; operator: string | null }

/**
 * `near(id)` donne la distance d'une personne au premier objet à manipuler
 * (ou `Infinity`) : à défaut de rôle, c'est le personnel le plus proche qui
 * agit, jamais quelqu'un à l'autre bout de la plateforme.
 */
export function crewOf(step: Step | undefined, before: World, after: World, near: (id: string) => number = () => 0): Crew {
  const role = roleActor(step, before, after)
  const staffRole = role && STAFF.includes(role) ? role : null
  const nearest = STAFF.filter((id) => present(before, id) || present(after, id))
    .map((id) => [id, near(id)] as const).filter(([, d]) => d < 15).sort((a, b) => a[1] - b[1])[0]?.[0] ?? null
  const carrier = step?.crew?.carrier ?? staffRole ?? nearest
  const clerk = inDepotB(after) || inDepotB(before) ? 'clk-nadia' : 'clk-lucas'
  return {
    carrier,
    scanner: step?.crew?.scanner ?? staffRole ?? carrier,
    operator: (present(after, clerk) || present(before, clerk)) && near(clerk) < 15 ? clerk : carrier,
  }
}
