/**
 * Écran du terminal mobile pour une étape : quelle application (Tricolis
 * Dépôt ou Tricolis Chauffeur), quel utilisateur, quelle rubrique et quel
 * écran (scan, itinéraire, signature…). Déduit de l'étape et des états.
 */
import { ROLES } from '@/sim/data/parties'
import { diffWorlds } from '@/sim/engine/diff'
import { PHASES, type Tone } from '@/sim/model/phases'
import type { Step, StepPanel, World } from '@/sim/model/types'
import { depotSection, driverSection } from './sections'

export type MobileKind = 'scan' | 'route' | 'signature' | 'timer' | 'collection' | 'label' | 'damage' | 'identity' | 'actions'

export interface MobileItem { ref: string; detail: string; tone: Tone }

export interface MobileScreen {
  app: 'depot' | 'driver'
  user: string
  section: string
  title: string
  kind: MobileKind
  items: MobileItem[]
  panel?: StepPanel
  route?: { from: string; to: string }
}

const VEHICLE_DRIVER: Record<string, string> = { 'VH-01': 'drv-karim', 'VH-02': 'drv-sophie' }

/** Véhicule concerné par l'étape : il roule, s'ouvre, ou des colis y entrent/en sortent. */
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

/** Chauffeur qui agit : celui du véhicule concerné, sinon celui qui se déplace ou se trouve à pied. */
function driverOf(vehicle: string | null, before: World, after: World): string {
  if (vehicle && VEHICLE_DRIVER[vehicle]) return VEHICLE_DRIVER[vehicle]
  const drivers = Object.values(VEHICLE_DRIVER)
  const moved = drivers.find((d) => after.actors[d] && before.actors[d]?.spot !== after.actors[d].spot)
  const onFoot = drivers.find((d) => after.actors[d] && !after.actors[d].spot.startsWith('vehicle:'))
  return moved ?? onFoot ?? 'drv-sophie'
}

function appOf(step: Step): MobileScreen['app'] | null {
  if (step.actor === ROLES.driver) return 'driver'
  if (step.actor === ROLES.clerk) return 'depot'
  if (step.actor === ROLES.recipient && step.panel?.kind === 'pod') return step.panel.recipient.includes('mandataire') ? 'depot' : 'driver'
  return null
}

function kindOf(step: Step, after: World, moving: boolean): MobileKind {
  switch (step.panel?.kind) {
    case 'pod': return 'signature'
    case 'timer': return 'timer'
    case 'collection': return 'collection'
    case 'label': return 'label'
    case 'photo': return 'damage'
    case 'id-check': return 'identity'
  }
  if (after.scans.length) return 'scan'
  return moving ? 'route' : 'actions'
}

export function mobileScreen(step: Step, before: World, after: World): MobileScreen | null {
  const app = appOf(step)
  if (!app) return null
  const vehicle = involvedVehicle(before, after)
  const moving = Boolean(vehicle && before.vehicles[vehicle].node !== after.vehicles[vehicle].node)
  const depotB = Object.values(after.packages).some((p) => (p.loc.kind === 'place' && p.loc.place.startsWith('depotB')) || (p.loc.kind === 'rack' && p.loc.code.startsWith('B-')))
  const user = app === 'driver' ? driverOf(vehicle, before, after) : depotB ? 'clk-nadia' : 'clk-lucas'
  const kind = kindOf(step, after, moving)
  const section = app === 'depot' ? depotSection(step, before, after) : driverSection(step, before, after, kind)

  let items: MobileItem[]
  if (kind === 'scan') {
    items = after.scans.map((id) => {
      const p = after.packages[id]
      if (p) return { ref: p.reference, detail: PHASES[p.phase].label, tone: PHASES[p.phase].tone }
      const pal = after.pallets[id]
      return { ref: pal?.reference ?? id, detail: 'Palette lue', tone: 'stock' as Tone }
    })
  } else {
    items = diffWorlds(before, after)
      .filter((c) => c.field === 'Statut' || c.field === 'Document créé')
      .slice(0, 5)
      .map((c) => ({ ref: c.reference, detail: c.to, tone: c.tone }))
  }

  const route = moving && vehicle
    ? { from: before.vehicles[vehicle].node, to: after.vehicles[vehicle].node }
    : undefined
  return { app, user, section, title: step.title, kind, items, panel: step.panel, route }
}
