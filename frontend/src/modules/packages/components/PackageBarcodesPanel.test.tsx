import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { PackageBarcodesPanel } from './PackageBarcodesPanel'

const PKG = '01JQZ0000000000000000PKG01'
const alias = { id: 'a1', code: 'EXT-458963214', status: 'active', reason: null, createdAt: null, deactivatedAt: null }

describe('codes-barres d’un colis', () => {
  it('montre l’historique, associe un code et retire un code avec un motif', async () => {
    const sent: unknown[] = []
    server.use(
      http.get(`${API}/packages/${PKG}/barcodes`, () => HttpResponse.json({ data: [alias, { ...alias, id: 'a0', code: 'OLD-1', status: 'inactive', reason: 'Doublon' }], meta: [] })),
      http.post(`${API}/packages/${PKG}/barcodes`, async ({ request }) => { sent.push(await request.json()); return HttpResponse.json({ data: alias, meta: [] }, { status: 201 }) }),
      http.post(`${API}/packages/${PKG}/barcodes/a1/deactivate`, async ({ request }) => { sent.push(await request.json()); return HttpResponse.json({ data: { ...alias, status: 'inactive' }, meta: [] }) }),
    )
    renderWithProviders(<PackageBarcodesPanel packageId={PKG} barcode="TRC-PKG-000125" />, { membership: withPermissions(['packages.view', 'package_barcodes.manage']) })

    expect(await screen.findByText('EXT-458963214')).toBeInTheDocument()
    expect(screen.getByText(/retiré · Doublon/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Code externe'), 'EXT-2')
    await userEvent.click(screen.getByRole('button', { name: 'Associer' }))
    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    const confirm = screen.getAllByRole('button', { name: 'Retirer' }).at(-1)!
    expect(confirm).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Motif du retrait'), 'Étiquette arrachée')
    await userEvent.click(confirm)

    await waitFor(() => expect(sent).toEqual([{ code: 'EXT-2' }, { reason: 'Étiquette arrachée' }]))
  })

  it('reste en lecture sans `package_barcodes.manage`', async () => {
    server.use(http.get(`${API}/packages/${PKG}/barcodes`, () => HttpResponse.json({ data: [alias], meta: [] })))
    renderWithProviders(<PackageBarcodesPanel packageId={PKG} barcode="TRC-PKG-000125" />, { membership: withPermissions(['packages.view']) })

    expect(await screen.findByText('EXT-458963214')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Associer' })).not.toBeInTheDocument()
  })
})
