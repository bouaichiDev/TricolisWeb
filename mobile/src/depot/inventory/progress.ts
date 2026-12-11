import { matchesCode } from '@/offline/codes'

/** Un colis attendu par la session, figé à l'ouverture (`InventoryRows`). */
export interface ExpectedPackage {
  packageId: string
  barcode: string | null
  aliases: string[]
  expectedLocationId: string | null
  expectedLocationCode: string | null
}

/** Un scan de cet appareil : le code saisi, l'emplacement où l'agent se trouvait. */
export interface DeviceScan {
  scanId: string
  code: string
  locationId: string | null
  locationCode: string | null
}

export interface InventoryProgress {
  expected: number
  found: ExpectedPackage[]
  /** Vus seulement ailleurs que leur emplacement enregistré. */
  misplaced: (ExpectedPackage & { seenAt: string | null })[]
  missing: ExpectedPackage[]
  /** Codes scannés qui ne désignent aucun colis attendu (le serveur dira pourquoi : sorti, en transfert, ailleurs…). */
  unexpected: { code: string; locationCode: string | null }[]
  /** Colis scannés plusieurs fois (comptés une fois). */
  duplicates: { barcode: string | null; scans: number }[]
}

/**
 * L'avancement d'un inventaire sur l'appareil, comme le serveur le calculera (`InventoryReport`) : trouvé, mal rangé,
 * manquant, inattendu, doublons. Un code qui désigne plusieurs attendus n'est rattaché à aucun (jamais au hasard).
 * Rien ne corrige le stock : c'est une lecture.
 */
export function inventoryProgress(expected: readonly ExpectedPackage[], scans: readonly DeviceScan[]): InventoryProgress {
  const seen = new Map<string, DeviceScan[]>()
  const unexpected = new Map<string, { code: string; locationCode: string | null }>()
  for (const scan of scans) {
    const matches = expected.filter((pkg) => matchesCode(pkg, scan.code))
    if (matches.length === 1) seen.set(matches[0].packageId, [...(seen.get(matches[0].packageId) ?? []), scan])
    else unexpected.set(scan.code.trim().toLowerCase(), { code: scan.code.trim(), locationCode: scan.locationCode })
  }
  const found: ExpectedPackage[] = []
  const misplaced: InventoryProgress['misplaced'] = []
  const missing: ExpectedPackage[] = []
  for (const pkg of expected) {
    const mine = seen.get(pkg.packageId)
    if (mine === undefined) missing.push(pkg)
    else if (pkg.expectedLocationId !== null && mine.some((scan) => scan.locationId !== null) && !mine.some((scan) => scan.locationId === pkg.expectedLocationId)) {
      misplaced.push({ ...pkg, seenAt: mine.at(-1)?.locationCode ?? null })
    } else found.push(pkg)
  }
  const duplicates = expected.filter((pkg) => (seen.get(pkg.packageId)?.length ?? 0) > 1).map((pkg) => ({ barcode: pkg.barcode, scans: seen.get(pkg.packageId)!.length }))

  return { expected: expected.length, found, misplaced, missing, unexpected: [...unexpected.values()], duplicates }
}
