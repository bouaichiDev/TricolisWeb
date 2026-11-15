import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { ProvisionalPackagesTab } from './ProvisionalPackagesTab'

const row = {
  id: 'p1', barcode: 'TRC-P-ABCD1234', externalCode: 'EXT-NEW-1', status: 'pending', depot: { id: 'd1', name: 'Dépôt Nord' },
  reception: { id: 'r1', externalNumber: '45879' }, customer: { id: 'c1', name: 'IKEA' }, description: 'Carton sans étiquette', weight: 4.5,
  condition: 'intact', reason: 'Arrivé sans fiche', location: 'Q-01', package: null, createdAt: null, reconciledAt: null,
}

describe('colis sans fiche au back-office', () => {
  it('liste les colis à rapprocher et rapproche d’un colis déclaré par son code', async () => {
    const sent: unknown[] = []
    server.use(
      http.get(`${API}/provisional-packages`, () => HttpResponse.json({ data: [row], meta: [] })),
      http.post(`${API}/provisional-packages/p1/reconcile`, async ({ request }) => { sent.push(await request.json()); return HttpResponse.json({ data: { ...row, status: 'reconciled' }, meta: [] }) }),
    )
    renderWithProviders(<ProvisionalPackagesTab />, { membership: withPermissions(['receptions.view', 'packages.reconcile_provisional']) })

    expect(await screen.findByText('TRC-P-ABCD1234')).toBeInTheDocument()
    expect(screen.getByText('Q-01')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Rapprocher' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: 'Créer dans une commande' })).toBeDisabled()
    const confirm = within(dialog).getByRole('button', { name: 'Rapprocher' })
    expect(confirm).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText('Référence ou code du colis'), 'B-1')
    await userEvent.click(confirm)

    await waitFor(() => expect(sent).toEqual([{ mode: 'existing', packageCode: 'B-1' }]))
  })

  it('reste en lecture sans le droit de rapprocher', async () => {
    server.use(http.get(`${API}/provisional-packages`, () => HttpResponse.json({ data: [row], meta: [] })))
    renderWithProviders(<ProvisionalPackagesTab />, { membership: withPermissions(['receptions.view']) })

    expect(await screen.findByText('TRC-P-ABCD1234')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rapprocher' })).not.toBeInTheDocument()
  })
})
