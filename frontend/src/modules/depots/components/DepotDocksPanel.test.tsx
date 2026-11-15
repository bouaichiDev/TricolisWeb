import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { DepotDocksPanel } from './DepotDocksPanel'

const DEPOT = '01JQZ000000000000000DEPOT'

describe('quais d’un dépôt', () => {
  it('ajoute un quai et désactive un quai existant', async () => {
    const sent: unknown[] = []
    server.use(
      http.get(`${API}/depots/${DEPOT}/docks`, () => HttpResponse.json({ data: [{ id: 'd1', code: 'Q1', name: 'Quai nord', status: 'active' }], meta: [] })),
      http.post(`${API}/depots/${DEPOT}/docks`, async ({ request }) => {
        sent.push(await request.json())
        return HttpResponse.json({ data: { id: 'd2', code: 'Q2', name: 'Quai sud', status: 'active' }, meta: [] }, { status: 201 })
      }),
      http.patch(`${API}/depots/${DEPOT}/docks/:id`, async ({ request, params }) => {
        sent.push({ id: params.id, ...(await request.json() as object) })
        return HttpResponse.json({ data: { id: 'd1', code: 'Q1', name: 'Quai nord', status: 'inactive' }, meta: [] })
      }),
    )
    renderWithProviders(<DepotDocksPanel depotId={DEPOT} />, { membership: withPermissions(['depot_docks.manage']) })

    expect(await screen.findByText('Q1')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Code'), 'Q2')
    await userEvent.type(screen.getByLabelText('Nom du quai'), 'Quai sud')
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    await userEvent.click(screen.getByRole('button', { name: 'Désactiver' }))

    await waitFor(() => expect(sent).toEqual([{ code: 'Q2', name: 'Quai sud' }, { id: 'd1', status: 'inactive' }]))
  })
})
