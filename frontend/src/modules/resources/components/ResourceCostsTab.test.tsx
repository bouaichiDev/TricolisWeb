import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { ResourceCostsTab } from './ResourceCostsTab'

const RESOURCE_ID = '01JQZ0000000000000DRIV01'

const cost = {
  id: '01JQZ0000000000000COST01',
  resourceType: 'driver',
  resourceId: RESOURCE_ID,
  costType: 'per_km',
  amount: '0.4500',
  currencyCode: 'EUR',
  validFrom: null,
  validTo: null,
  createdAt: '2026-12-10T08:00:00+00:00',
}

function render(permissions: string[]) {
  let calls = 0
  server.use(
    http.get(`${API}/resources/driver/${RESOURCE_ID}/costs`, () => {
      calls += 1
      return HttpResponse.json({ data: [cost] })
    }),
  )
  renderWithProviders(<ResourceCostsTab resourceType="driver" resourceId={RESOURCE_ID} />, {
    membership: withPermissions(permissions),
  })

  return () => calls
}

describe('onglet des coûts d’une ressource', () => {
  it('est absent sans resources.costs.view, et ne lit rien', async () => {
    const calls = render(['resources.availability.view'])

    expect(screen.queryByText('Coûts')).not.toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(calls()).toBe(0)
  })

  it('liste les coûts mais cache la saisie sans resources.costs.manage', async () => {
    render(['resources.costs.view'])

    expect(await screen.findByText(/Par km/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajouter le coût' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
  })

  it('propose la saisie avec resources.costs.manage', async () => {
    render(['resources.costs.view', 'resources.costs.manage'])

    expect(await screen.findByRole('button', { name: 'Ajouter le coût' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Supprimer' })).toBeInTheDocument()
  })

  it('montre un taux avec ses quatre décimales', async () => {
    server.use(
      http.get(`${API}/resources/driver/${RESOURCE_ID}/costs`, () =>
        HttpResponse.json({ data: [{ ...cost, amount: '0.0125' }] }),
      ),
    )
    renderWithProviders(<ResourceCostsTab resourceType="driver" resourceId={RESOURCE_ID} />, {
      membership: withPermissions(['resources.costs.view']),
    })

    const expected = new Intl.NumberFormat('fr', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(0.0125)
    expect(expected).toContain('0,0125')
    expect(await screen.findByText(new RegExp(expected.replace(/\s/g, '\\s')))).toBeInTheDocument()
  })

  it('affiche le refus du serveur sur la devise dans le formulaire', async () => {
    const message = 'Les coûts se saisissent en EUR.'
    server.use(
      http.get(`${API}/resources/driver/${RESOURCE_ID}/costs`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/resources/driver/${RESOURCE_ID}/costs`, () =>
        HttpResponse.json({ message, errors: { currencyCode: [message] } }, { status: 422 }),
      ),
    )
    renderWithProviders(<ResourceCostsTab resourceType="driver" resourceId={RESOURCE_ID} />, {
      membership: withPermissions(['resources.costs.view', 'resources.costs.manage']),
    })

    await userEvent.click(await screen.findByRole('combobox', { name: 'Type de coût' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Par km' }))
    await userEvent.type(screen.getByLabelText('Montant'), '0.5')
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter le coût' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message))
  })
})
