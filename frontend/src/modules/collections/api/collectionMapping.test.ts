import { describe, expect, it } from 'vitest'

import { COLLECTION_ID, DECLARATION_ID, DOCUMENT_ID, rawCollection, rawDeclaration, summary } from '../pages/collectionsTestData'
import { buildCollectionQuery, documentPath, mapCollection, mapSummary } from './collectionMapping'

describe('lecture des encaissements', () => {
  it('garde les montants en chaînes, les drapeaux et les déclarations', () => {
    const collection = mapCollection(rawCollection())

    expect(collection.id).toBe(COLLECTION_ID)
    expect(collection.expectedAmount).toBe('120.50')
    expect(collection.totals).toEqual({ expected: '120.50', declared: '80.00', validated: '0.00', rejected: '0.00', remaining: '120.50', settled: false })
    expect(collection.flags).toEqual({ pendingReview: true, gap: true, possibleDuplicate: true })
    expect(collection.orderService?.orderNumber).toBe('CMD-100')
    expect(collection.declarations[0]).toMatchObject({ id: DECLARATION_ID, amount: '80.00', status: 'declared', possibleDuplicate: true, methodLabel: 'Espèces' })
  })

  it('retire le préfixe /api/v1 des justificatifs : le client l’ajoute déjà', () => {
    const [image] = mapCollection(rawCollection()).declarations[0].documents

    expect(image.url).toBe(`/collection-declarations/${DECLARATION_ID}/documents/${DOCUMENT_ID}`)
    expect(documentPath('http://api.test/api/v1/collection-declarations/a/documents/b', 'a', 'b')).toBe('/collection-declarations/a/documents/b')
    expect(documentPath(null, 'a', 'b')).toBe('/collection-declarations/a/documents/b')
  })

  it('complète ce qui manque sans inventer un règlement', () => {
    const collection = mapCollection({ id: 'x', orderServiceId: 's', expectedAmount: '10.00', currencyCode: 'EUR', totals: { settled: 'yes' } })

    expect(collection.totals.settled).toBe(false)
    expect(collection.totals.expected).toBe('10.00')
    expect(collection.declarations).toEqual([])
    expect(collection.flags.gap).toBe(false)
    expect(mapCollection({ id: 'y', declarations: [rawDeclaration({ status: 'bizarre', documents: undefined })] }).declarations[0]).toMatchObject({ status: 'declared', documents: [] })
  })

  it('lit le résumé par devise', () => {
    expect(mapSummary(summary).totals.map((line) => line.currencyCode)).toEqual(['EUR', 'MAD'])
    expect(mapSummary({}).totals).toEqual([])
  })
})

describe('filtres de la liste', () => {
  it('envoie les drapeaux à 1, omet le reste, ne borne la période que si elle l’est', () => {
    expect(buildCollectionQuery({ page: 2, perPage: 25, customerId: 'c1', gap: true, pendingReview: false, status: '' })).toEqual({
      search: undefined, customerId: 'c1', orderId: undefined, orderServiceId: undefined, driverId: undefined, providerId: undefined, status: undefined,
      periodField: undefined, from: undefined, to: undefined, pendingReview: undefined, gap: 1, possibleDuplicate: undefined,
      page: 2, perPage: 25, sort: undefined, direction: undefined,
    })
    expect(buildCollectionQuery({ page: 1, perPage: 25, from: '2026-11-01' })).toMatchObject({ periodField: 'created_at', from: '2026-11-01' })
    expect(buildCollectionQuery({ page: 1, perPage: 25, to: '2026-11-30', periodField: 'declared_at' })).toMatchObject({ periodField: 'declared_at', to: '2026-11-30' })
  })

  it('le résumé reprend les filtres sans la pagination', () => {
    expect(buildCollectionQuery({ page: 3, perPage: 50, possibleDuplicate: true, driverId: 'd1' }, false)).toMatchObject({ page: undefined, perPage: undefined, possibleDuplicate: 1, driverId: 'd1' })
  })
})
