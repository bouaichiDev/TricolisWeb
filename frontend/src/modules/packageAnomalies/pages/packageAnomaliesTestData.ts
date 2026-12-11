import { HttpResponse, http } from 'msw'

import { paginated } from '@/test/fixtures'
import { API, server } from '@/test/server'

import type { PackageAnomalyDetail, PackageAnomalyRow, PackageAnomalySettings } from '../types/packageAnomaly'

export const ANOMALY_ID = '01JQZ0000000000000ANOM01'
export const PACKAGE_ID = '01JQZ0000000000000PACK01'
export const DEPOT_ID = '01JQZ0000000000000DEPO01'
export const TOUR_ID = '01JQZ0000000000000TOUR01'
export const LOCATION_ID = '01JQZ0000000000000LOCA01'

const OPEN = { code: 'open', label: 'Ouverte', final: false }
export const INVESTIGATING = { code: 'investigating', label: 'En enquête', final: false }
export const FOUND = { code: 'found', label: 'Retrouvé', final: true }
export const REGULARIZED = { code: 'regularized', label: 'Régularisé', final: true }

/** Formes relevées sur `PackageAnomalyResource` et `PackageAnomalyDetailResource`. */
export const row = (overrides: Partial<PackageAnomalyRow> = {}): PackageAnomalyRow => ({
  id: ANOMALY_ID,
  status: OPEN,
  type: { code: 'missing', label: 'Introuvable' },
  source: 'tour_return',
  reason: 'Introuvable au quai',
  openedAt: '2026-11-01T09:00:00+00:00',
  openedBy: { id: 'u1', name: 'Nadia Agent' },
  resolvedAt: null,
  resolvedBy: null,
  resolution: null,
  version: 1,
  foundAtDepot: false,
  package: {
    id: PACKAGE_ID, barcode: 'B-1', reference: 'REF-1', description: 'Armoire', status: null, orderId: 'o1', orderNumber: 'CMD-100',
    customer: { code: 'ikea', name: 'IKEA' },
  },
  tour: { id: TOUR_ID, tourNumber: 'T-100', tourDate: '2026-11-01' },
  depot: { id: DEPOT_ID, name: 'Dépôt central' },
  ...overrides,
})

export const detail = (overrides: Partial<PackageAnomalyDetail> = {}): PackageAnomalyDetail => ({
  ...row(),
  servicePackageId: 'l1',
  stockLocation: null,
  availableActions: ['note', 'found'],
  stock: {
    operational: { available: false, heldByAnomaly: true, locationCode: null },
    lines: [{
      orderLineId: 'ol1', articleCode: 'ART-1', name: 'Armoire', quantity: '2.000', state: 'tracked', stockItemId: 'si1',
      quantityOnHand: '10.000', reservedQuantity: '1.000', availableQuantity: '9.000', consumedQuantity: null, approvedQuantity: null,
    }],
  },
  regularization: { requests: [], movements: [] },
  approvedRegularization: [],
  reintegration: { state: 'none', articles: [], done: [] },
  regularizeEffect: null,
  notes: [{ id: 'n1', note: 'Appel au chauffeur', createdAt: '2026-11-01T10:00:00+00:00', author: { id: 'u2', name: 'Marc Responsable' } }],
  returnLines: [{
    id: 'r1', tourId: TOUR_ID, tourNumber: 'T-100', unloadedAt: null, unloadCondition: null, unloadReason: null, confirmedAt: null, confirmCondition: null,
    confirmReason: null, locationCode: null, reconciledAt: '2026-11-01T09:00:00+00:00', missing: true,
  }],
  history: [
    { id: 'h2', kind: 'tracking', at: '2026-11-01T08:00:00+00:00', action: 'pris_en_charge', status: 'loaded', description: 'Colis pris en charge' },
    {
      id: 'h1', kind: 'audit', at: '2026-11-01T09:00:00+00:00', action: 'package_anomaly.opened', entityType: 'package_anomaly', userName: 'Nadia Agent', reason: 'Introuvable au quai',
      oldValues: null, newValues: { status: 'open', reason: 'Introuvable au quai' },
    },
  ],
  ...overrides,
})

export const settings: PackageAnomalySettings = {
  statuses: [OPEN, INVESTIGATING, FOUND],
  types: [{ code: 'missing', label: 'Introuvable' }, { code: 'damaged', label: 'Endommagé' }, { code: 'reappeared', label: 'Réapparu après régularisation' }],
  manualTypes: [{ code: 'missing', label: 'Introuvable' }, { code: 'damaged', label: 'Endommagé' }],
  conditions: [{ code: 'ok', label: 'Bon état' }, { code: 'damaged', label: 'Endommagé' }],
  depots: [{ id: DEPOT_ID, name: 'Dépôt central' }],
  tours: [{ id: TOUR_ID, tourNumber: 'T-100' }],
}

/** La liste, et ce qu'elle a reçu. */
export function serveList(rows: PackageAnomalyRow[] = [row()]) {
  const calls: URL[] = []

  server.use(
    http.get(`${API}/package-anomalies/settings`, () => HttpResponse.json({ data: settings, meta: [] })),
    http.get(`${API}/package-anomalies`, ({ request }) => {
      calls.push(new URL(request.url))

      return HttpResponse.json(paginated(rows))
    }),
  )

  return calls
}

/** Le détail, servi tel quel, et ce que chaque geste a envoyé. */
export function serveDetail(anomaly: PackageAnomalyDetail = detail()) {
  const sent: Array<{ url: string; body: unknown }> = []
  const answer = (next?: Partial<PackageAnomalyDetail>) => async ({ request }: { request: Request }) => {
    sent.push({ url: new URL(request.url).pathname, body: await request.json() })

    return HttpResponse.json({ data: { ...anomaly, ...next }, meta: [] })
  }

  server.use(
    http.get(`${API}/package-anomalies/settings`, () => HttpResponse.json({ data: settings, meta: [] })),
    http.get(`${API}/package-anomalies/${anomaly.id}`, () => HttpResponse.json({ data: anomaly, meta: [] })),
    http.get(`${API}/package-anomalies/${anomaly.id}/locations`, () => HttpResponse.json({ data: [{ id: LOCATION_ID, code: 'Q-01' }], meta: [] })),
    http.post(`${API}/package-anomalies/${anomaly.id}/notes`, answer({ status: INVESTIGATING })),
    http.post(`${API}/package-anomalies/${anomaly.id}/found`, answer({ status: FOUND, availableActions: [] })),
    http.post(`${API}/package-anomalies/${anomaly.id}/regularize`, answer()),
  )

  return sent
}
