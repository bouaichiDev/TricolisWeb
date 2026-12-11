import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { InventoriesTab } from './InventoriesTab'

const session = { id: 'i1', reference: 'INV-ABCD1234', depot: 'Dépôt Nord', scope: 'zone', zoneCode: 'Z1', locationCode: null, status: 'submitted', startedAt: null, submittedAt: null, decidedAt: null, decisionNote: null, scanCount: 5 }
const report = {
  counts: { expected: 3, scanned: 5, found: 1, misplaced: 1, missing: 1, unexpected: 2, duplicates: 1 },
  found: [], misplaced: [{ packageId: 'p3', barcode: 'B-3', expectedLocation: 'A-02', scannedLocation: 'A-01' }],
  missing: [{ packageId: 'p2', barcode: 'B-2', expectedLocation: 'A-01' }],
  unexpected: [{ packageId: null, barcode: null, code: 'XYZ', scannedLocation: 'A-01', reason: 'unknown_code' }], duplicates: [],
}

describe('inventaires au back-office', () => {
  it('montre les écarts, exige une note pour rejeter, valide sans toucher au stock', async () => {
    const sent: unknown[] = []
    server.use(
      http.get(`${API}/package-inventories`, () => HttpResponse.json({ data: [session], meta: [] })),
      http.get(`${API}/package-inventories/i1`, () => HttpResponse.json({ data: { ...session, report }, meta: [] })),
      http.post(`${API}/package-inventories/i1/decide`, async ({ request }) => { sent.push(await request.json()); return HttpResponse.json({ data: { ...session, status: 'validated', report }, meta: [] }) }),
    )
    renderWithProviders(<InventoriesTab />, { membership: withPermissions(['inventory.view', 'inventory.validate']) })

    await userEvent.click(await screen.findByRole('button', { name: 'Examiner les écarts' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(/B-2 · attendu en A-01/)).toBeInTheDocument()
    expect(within(dialog).getByText(/XYZ · vu en A-01 · code inconnu ou ambigu/)).toBeInTheDocument()
    expect(within(dialog).getByText(/ne corrige jamais le stock/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Rejeter' })).toBeDisabled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider les écarts' }))

    await waitFor(() => expect(sent).toEqual([{ decision: 'validate', note: null }]))
  })

  it('ne propose pas de décider sans `inventory.validate`', async () => {
    server.use(
      http.get(`${API}/package-inventories`, () => HttpResponse.json({ data: [session], meta: [] })),
      http.get(`${API}/package-inventories/i1`, () => HttpResponse.json({ data: { ...session, report }, meta: [] })),
    )
    renderWithProviders(<InventoriesTab />, { membership: withPermissions(['inventory.view']) })

    await userEvent.click(await screen.findByRole('button', { name: 'Examiner les écarts' }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByText(/B-2 · attendu en A-01/)
    expect(within(dialog).queryByRole('button', { name: 'Valider les écarts' })).not.toBeInTheDocument()
  })
})
