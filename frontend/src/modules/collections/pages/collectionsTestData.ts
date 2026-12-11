import { HttpResponse, http } from 'msw'

import { paginated } from '@/test/fixtures'
import { API, server } from '@/test/server'

export const COLLECTION_ID = '01JQZ0000000000000COLL01'
export const DECLARATION_ID = '01JQZ0000000000000DECL01'
export const DOCUMENT_ID = '01JQZ0000000000000DOCU01'
export const ORDER_ID = '01JQZ0000000000000ORDR01'
export const SERVICE_ID = '01JQZ0000000000000OSRV01'

/** Forme brute de `DeclarationResource`, telle que le contrat la décrit. */
export const rawDeclaration = (overrides: Record<string, unknown> = {}) => ({
  id: DECLARATION_ID,
  collectionId: COLLECTION_ID,
  amount: '80.00',
  currencyCode: 'EUR',
  method: 'cash',
  methodLabel: 'Espèces',
  reference: 'REC-7',
  status: 'declared',
  driverId: 'dr1',
  driverName: 'Karim Chauffeur',
  declaredBy: 'u9',
  declaredByName: 'Karim Chauffeur',
  declaredAtDevice: '2026-11-01T09:58:00+00:00',
  declaredAt: '2026-11-01T10:02:00+00:00',
  operationId: 'op-1',
  validatedBy: null,
  validatedByName: null,
  validatedAt: null,
  rejectedBy: null,
  rejectedByName: null,
  rejectedAt: null,
  rejectionReason: null,
  possibleDuplicate: true,
  documents: [
    { id: DOCUMENT_ID, fileName: 'recu.jpg', mimeType: 'image/jpeg', size: 2048, documentType: 'receipt', url: `/api/v1/collection-declarations/${DECLARATION_ID}/documents/${DOCUMENT_ID}` },
    { id: 'doc2', fileName: 'bordereau.pdf', mimeType: 'application/pdf', size: 4096, documentType: 'receipt', url: `/api/v1/collection-declarations/${DECLARATION_ID}/documents/doc2` },
  ],
  createdAt: '2026-11-01T10:02:00+00:00',
  ...overrides,
})

/** Forme brute de `CollectionResource`. */
export const rawCollection = (overrides: Record<string, unknown> = {}) => ({
  id: COLLECTION_ID,
  orderServiceId: SERVICE_ID,
  orderService: { id: SERVICE_ID, number: 'SRV-1', status: 'delivered', orderId: ORDER_ID, orderNumber: 'CMD-100', customerId: 'c1', customerName: 'IKEA' },
  tour: { id: 't1', number: 'T-100', date: '2026-11-01', driverId: 'dr1', driverName: 'Karim Chauffeur', providerId: 'p1', providerName: 'Transports Sud' },
  expectedAmount: '120.50',
  currencyCode: 'EUR',
  beneficiary: 'Tricolis',
  reference: 'ENC-1',
  status: 'pending',
  totals: { expected: '120.50', declared: '80.00', validated: '0.00', rejected: '0.00', remaining: '120.50', settled: false },
  flags: { pendingReview: true, gap: true, possibleDuplicate: true },
  declarations: [rawDeclaration()],
  createdBy: 'u1',
  createdAt: '2026-11-01T08:00:00+00:00',
  updatedAt: '2026-11-01T10:02:00+00:00',
  ...overrides,
})

export const settings = {
  methods: [{ code: 'cash', label: 'Espèces' }, { code: 'check', label: 'Chèque' }],
  statuses: [{ code: 'pending', label: 'À encaisser' }, { code: 'settled', label: 'Réglé' }],
  declarationStatuses: [{ code: 'declared', label: 'Déclarée' }, { code: 'validated', label: 'Validée' }, { code: 'rejected', label: 'Refusée' }],
  duplicateWindowMinutes: 10,
}

export const summary = {
  count: 3,
  pendingReview: 1,
  gaps: 1,
  possibleDuplicates: 1,
  totals: [
    { currencyCode: 'EUR', count: 2, expected: '220.50', declared: '80.00', validated: '100.00', remaining: '120.50' },
    { currencyCode: 'MAD', count: 1, expected: '500.00', declared: '0.00', validated: '0.00', remaining: '500.00' },
  ],
}

export const history = [
  { id: 'h1', action: 'collection.created', entityType: 'order_service_collection', entityId: COLLECTION_ID, userId: 'u1', userName: 'Sophie Bureau', oldValues: null, newValues: { expectedAmount: '100.00' }, createdAt: '2026-11-01T08:00:00+00:00' },
  { id: 'h2', action: 'collection.updated', entityType: 'order_service_collection', entityId: COLLECTION_ID, userId: 'u1', userName: 'Sophie Bureau', oldValues: { expectedAmount: '100.00' }, newValues: { expectedAmount: '120.50' }, createdAt: '2026-11-01T08:30:00+00:00' },
  { id: 'h3', action: 'collection_declaration.declared', entityType: 'collection_declaration', entityId: DECLARATION_ID, userId: 'u9', userName: 'Karim Chauffeur', oldValues: null, newValues: { amount: '80.00', status: 'declared' }, createdAt: '2026-11-01T10:02:00+00:00' },
  { id: 'h4', action: 'collection.mystery', entityType: 'order_service_collection', entityId: COLLECTION_ID, userId: null, userName: null, oldValues: null, newValues: null, createdAt: '2026-11-01T11:00:00+00:00' },
]

/** La liste, le résumé et les réglages ; rend les URL reçues par la liste et le résumé. */
export function serveList(rows = [rawCollection()]) {
  const calls: URL[] = []
  const summaryCalls: URL[] = []

  server.use(
    http.get(`${API}/collections/settings`, () => HttpResponse.json({ data: settings, meta: [] })),
    http.get(`${API}/collections/summary`, ({ request }) => {
      summaryCalls.push(new URL(request.url))

      return HttpResponse.json({ data: summary, meta: [] })
    }),
    http.get(`${API}/collections`, ({ request }) => {
      calls.push(new URL(request.url))

      return HttpResponse.json(paginated(rows))
    }),
  )

  return { calls, summaryCalls }
}

/** Le détail, son historique, et ce que chaque geste a envoyé. */
export function serveDetail(collection = rawCollection()) {
  const sent: Array<{ url: string; body: unknown }> = []
  const record = async (request: Request) => {
    const text = await request.text()
    sent.push({ url: new URL(request.url).pathname, body: text === '' ? null : JSON.parse(text) })
  }

  server.use(
    http.get(`${API}/collections/settings`, () => HttpResponse.json({ data: settings, meta: [] })),
    http.get(`${API}/collections/${collection.id}`, () => HttpResponse.json({ data: collection, meta: [] })),
    http.get(`${API}/collections/${collection.id}/history`, () => HttpResponse.json({ data: history, meta: [] })),
    http.get(`${API}/collection-declarations/:id/documents/:documentId`, () => new HttpResponse('binaire', { headers: { 'Content-Type': 'image/jpeg' } })),
    http.post(`${API}/collection-declarations/:id/validate`, async ({ request }) => {
      await record(request)

      return HttpResponse.json({ data: rawDeclaration({ status: 'validated' }), meta: [] })
    }),
    http.post(`${API}/collection-declarations/:id/reject`, async ({ request }) => {
      await record(request)

      return HttpResponse.json({ data: rawDeclaration({ status: 'rejected' }), meta: [] })
    }),
  )

  return sent
}
