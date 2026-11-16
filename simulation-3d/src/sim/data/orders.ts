/**
 * Commandes et colis de démonstration (FICTIFS).
 *
 * Une commande appartient à un donneur d'ordre ; ses services portent chacun
 * leur adresse (enlèvement chez le donneur, livraison chez le destinataire).
 * Un colis appartient à une commande ; une palette n'appartient à aucune.
 */
import { CUSTOMERS, RECIPIENTS } from './parties'

export interface ServiceDef { number: string; code: string; label: string; address: string; window: string }

export interface OrderDef {
  id: string
  number: string
  customer: string
  recipient: string
  externalRef: string
  services: ServiceDef[]
  articles: string[]
  transport: string
  packages: string[]
}

const svc = (number: string, code: string, label: string, address: string, window: string): ServiceDef => ({ number, code, label, address, window })

const order = (id: string, customer: string, recipient: string, externalRef: string, services: Array<[string, string, 'pickup' | 'delivery', string]>, articles: string[], transport: string, packages: string[]): OrderDef => ({
  id, number: id, customer, recipient, externalRef, articles, transport, packages,
  services: services.map(([code, label, where, window], i) => svc(
    `${id}-S${i + 1}`, code, label,
    where === 'pickup' ? CUSTOMERS[customer].address : RECIPIENTS[recipient].address, window,
  )),
})

export const ORDERS: Record<string, OrderDef> = Object.fromEntries([
  order('MLU-2026-000142', 'MLU', 'martin', 'ML-ASN-0142', [
    ['ENL', 'Enlèvement', 'pickup', '17/11 · 08:00–10:00'],
    ['LIV', 'Livraison à domicile', 'delivery', '19/11 · 14:00–16:00'],
  ], ['LUM-ARC-01 Lampadaire Arc × 1', 'LUM-ABJ-02 Abat-jour lin × 2', 'LUM-AMP-10 Ampoules LED × 6'], 'Messagerie · 3 colis · 38 kg · 0,62 m³', ['PKG-001', 'PKG-002', 'PKG-003']),
  order('MLU-2026-000150', 'MLU', 'durand', 'ML-ASN-0150', [
    ['ENL', 'Enlèvement', 'pickup', '17/11 · 08:00–10:00'],
    ['LIV', 'Livraison', 'delivery', '19/11 · 09:00–12:00'],
  ], ['LUM-SUS-04 Suspension verre × 2', 'LUM-APL-07 Applique murale × 4'], 'Messagerie · 3 colis · 21 kg', ['PKG-030', 'PKG-031', 'PKG-032']),
  order('ABC-2026-000057', 'ABC', 'roche', 'ABC-CMD-5517', [
    ['LIV', 'Livraison 2 personnes', 'delivery', '19/11 · 10:00–12:00'],
    ['MON', 'Montage armoire', 'delivery', '19/11 · 10:00–12:00'],
    ['ENC', 'Encaissement à la livraison', 'delivery', '19/11 · 10:00–12:00'],
  ], ['ABC-ARM-200 Armoire chêne 2 portes × 1', 'ABC-QUI-01 Kit quincaillerie × 1'], 'Lot · 2 colis · 96 kg · 1,4 m³', ['PKG-010', 'PKG-011']),
  order('TNV-2026-000318', 'TNV', 'durand', 'TNV-PO-88412', [
    ['LIV', 'Livraison', 'delivery', '20/11 · 08:00–12:00'],
  ], ['TNV-SRV-1U Serveur rack 1U × 1', 'TNV-ONDU-3K Onduleur 3 kVA × 1'], 'Messagerie · 2 colis · 47 kg', ['PKG-020', 'PKG-021']),
  order('TNV-2026-000325', 'TNV', 'martin', 'TNV-PO-88470', [
    ['RET', 'Retrait au dépôt', 'delivery', '18/11 · 09:00–18:00'],
  ], ['TNV-LAP-14 Ordinateur portable × 1'], 'Retrait comptoir · 1 colis · 3 kg', ['PKG-025']),
  order('MLU-2026-000133', 'MLU', 'roche', 'ML-ASN-0133', [
    ['LIV', 'Livraison', 'delivery', '20/11 · 08:00–12:00'],
  ], ['LUM-LUS-09 Lustre cristal × 1', 'LUM-APL-07 Applique murale × 2'], 'Messagerie · 3 colis · 30 kg', ['PKG-040', 'PKG-041', 'PKG-042']),
].map((o) => [o.id, o]))

export interface PackageDef { id: string; reference: string; barcode: string; order: string; size: 'S' | 'M' | 'L'; content: string }

const pkg = (n: string, order: string, size: PackageDef['size'], content: string): PackageDef => ({
  id: `PKG-${n}`, reference: `TRC-PKG-${n}`, barcode: `37601234${n.padStart(5, '0')}`, order, size, content,
})

export const PACKAGE_DEFS: Record<string, PackageDef> = Object.fromEntries([
  pkg('001', 'MLU-2026-000142', 'L', 'Lampadaire Arc'),
  pkg('002', 'MLU-2026-000142', 'M', 'Abat-jour lin × 2'),
  pkg('003', 'MLU-2026-000142', 'S', 'Ampoules LED × 6'),
  pkg('030', 'MLU-2026-000150', 'M', 'Suspension verre × 2'),
  pkg('031', 'MLU-2026-000150', 'S', 'Applique murale × 2'),
  pkg('032', 'MLU-2026-000150', 'S', 'Applique murale × 2'),
  pkg('010', 'ABC-2026-000057', 'L', 'Armoire — caisson et portes'),
  pkg('011', 'ABC-2026-000057', 'S', 'Kit quincaillerie'),
  pkg('020', 'TNV-2026-000318', 'M', 'Serveur rack 1U'),
  pkg('021', 'TNV-2026-000318', 'M', 'Onduleur 3 kVA'),
  pkg('025', 'TNV-2026-000325', 'S', 'Ordinateur portable'),
  pkg('040', 'MLU-2026-000133', 'M', 'Lustre cristal'),
  pkg('041', 'MLU-2026-000133', 'S', 'Applique murale'),
  pkg('042', 'MLU-2026-000133', 'S', 'Applique murale'),
].map((p) => [p.id, p]))

/** Palettes et références fictives (format `PAL-XXXXXXXX` du backend). */
export const PALLET_REFS = {
  P1: 'PAL-7K2M9Q4D',
  P2: 'PAL-3H8N1V6B',
  P3: 'PAL-9C4T2W7X',
} as const
