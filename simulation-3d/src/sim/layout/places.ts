/**
 * Plan de la plateforme logistique simulée (unités ≈ mètres).
 *
 * X va vers l'est, Z vers le sud ; la route principale suit Z = 0.
 * Chaque « lieu » est une zone au sol où l'on pose des colis ou des palettes,
 * rangés sur une grille de cases (slots) numérotées à partir de 0.
 */
export type Vec3 = [number, number, number]

export interface PlaceDef {
  id: string
  label: string
  /** Bâtiment ou site auquel le lieu appartient (lisible pour l'inspecteur). */
  site: string
  center: Vec3
  cols: number
  spacing: number
  /** Couleur du marquage au sol. */
  tone: 'neutral' | 'info' | 'warning' | 'danger' | 'success'
}

const place = (
  id: string, label: string, site: string, center: Vec3,
  tone: PlaceDef['tone'] = 'neutral', cols = 3, spacing = 1.1,
): PlaceDef => ({ id, label, site, center, cols, spacing, tone })

export const SITE = {
  shipper: 'Entrepôt donneur d’ordre — Maison Lumière',
  depotA: 'Dépôt Tricolis Lyon-Est (DEP-LYS)',
  depotB: 'Dépôt Tricolis Grenoble (DEP-GRE)',
  customer: 'Adresse de livraison — Mme Claire Martin',
} as const

export const PLACES: Record<string, PlaceDef> = Object.fromEntries(
  [
    place('shipper-stock', 'Stock expéditeur', SITE.shipper, [-36, 0, -15.5]),
    place('shipper-dock', 'Quai d’enlèvement', SITE.shipper, [-34, 0, -11], 'info'),
    place('depotA-reception', 'Quai de réception', SITE.depotA, [-4, 0, -9.6], 'info', 4),
    place('depotA-control', 'Zone de contrôle', SITE.depotA, [-5.5, 0, -13.6], 'warning'),
    place('depotA-waiting', 'Zone d’attente / litiges', SITE.depotA, [-7.5, 0, -18.4], 'danger', 2),
    place('depotA-palletizing', 'Zone de palettisation', SITE.depotA, [1, 0, -13.6]),
    place('depotA-prep', 'Zone de préparation', SITE.depotA, [8.6, 0, -13.6], 'success'),
    place('depotA-dispatch', 'Quai d’expédition', SITE.depotA, [9.5, 0, -9.6], 'info'),
    place('depotA-counter', 'Comptoir retrait client', SITE.depotA, [12.2, 0, -18.4], 'neutral', 2),
    place('customer-door', 'Porte du destinataire', SITE.customer, [34.6, 0, -8.6], 'success', 2),
    place('depotB-reception', 'Quai de réception', SITE.depotB, [24, 0, 12.4], 'info'),
  ].map((p) => [p.id, p]),
)

/** Emplacements de rayonnage : une palette (ou un colis isolé) par emplacement. */
export interface RackLocationDef {
  code: string
  site: string
  position: Vec3
  /** Zone métier de l'emplacement (stock, retours, litiges). */
  zone: 'stock' | 'returns'
  /** Côté d'accès du rayonnage : +1 = allée au sud (+Z), -1 = allée au nord. */
  facing: 1 | -1
}

const rack = (code: string, site: string, x: number, z: number, level: number, zone: RackLocationDef['zone'] = 'stock'): RackLocationDef => ({
  code, site, zone, position: [x, 0.12 + level * 1.75, z], facing: site === SITE.depotB ? -1 : 1,
})

export const RACK_LOCATIONS: Record<string, RackLocationDef> = Object.fromEntries(
  [
    rack('A-01', SITE.depotA, -1.6, -21.6, 0), rack('A-02', SITE.depotA, 0.9, -21.6, 0),
    rack('A-03', SITE.depotA, 3.4, -21.6, 0), rack('A-04', SITE.depotA, 5.9, -21.6, 0),
    rack('A-11', SITE.depotA, -1.6, -21.6, 1), rack('A-12', SITE.depotA, 0.9, -21.6, 1),
    rack('A-13', SITE.depotA, 3.4, -21.6, 1), rack('A-14', SITE.depotA, 5.9, -21.6, 1),
    rack('R-01', SITE.depotA, 9.2, -21.6, 0, 'returns'), rack('R-02', SITE.depotA, 11.7, -21.6, 0, 'returns'),
    rack('B-01', SITE.depotB, 21.4, 19.4, 0), rack('B-02', SITE.depotB, 23.9, 19.4, 0),
    rack('B-03', SITE.depotB, 26.4, 19.4, 0),
  ].map((r) => [r.code, r]),
)

/** Position d'une case dans un lieu : grille centrée sur le centre du lieu. */
export function slotPosition(p: PlaceDef, slot: number): Vec3 {
  const col = slot % p.cols
  const row = Math.floor(slot / p.cols)
  const x = p.center[0] + (col - (p.cols - 1) / 2) * p.spacing
  const z = p.center[2] + row * p.spacing - p.spacing / 2
  return [x, p.center[1], z]
}

/** Case sur une palette (1,2 × 0,8 m) : 2 × 2 par couche, couches empilées. */
export function palletSlotOffset(slot: number): Vec3 {
  const layer = Math.floor(slot / 4)
  const i = slot % 4
  return [(i % 2) * 0.56 - 0.28, 0.16 + layer * 0.5, Math.floor(i / 2) * 0.38 - 0.19]
}

/** Case dans la caisse d'un véhicule, dans son repère local (avant = +X). */
export function vehicleSlotOffset(slot: number, kind: 'truck' | 'van'): Vec3 {
  const perLayer = kind === 'truck' ? 8 : 6
  const layer = Math.floor(slot / perLayer)
  const i = slot % perLayer
  const rows = perLayer / 2
  const [x0, span] = kind === 'truck' ? [-0.9, 3.3] : [-0.5, 1.6]
  const x = x0 - (Math.floor(i / 2) / (rows - 1)) * span
  return [x, 0.95 + layer * 0.55, (i % 2) * 0.8 - 0.4]
}
