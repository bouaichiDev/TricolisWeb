import { screen } from '@testing-library/react'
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
})
