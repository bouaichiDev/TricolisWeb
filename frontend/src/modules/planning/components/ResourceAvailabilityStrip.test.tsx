import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { ResourceAvailabilityStrip } from './ResourceAvailabilityStrip'

const day = (overrides: Record<string, unknown>) => ({
  resourceType: 'driver',
  resourceId: 'r',
  code: 'C',
  name: 'N',
  workSlots: [{ from: '2026-12-15T08:00:00+01:00', to: '2026-12-15T17:00:00+01:00' }],
  unavailabilities: [],
  tours: [],
  availableNow: true,
  ...overrides,
})

function render(permissions: string[]) {
  const asked: string[] = []

  server.use(
    http.get(`${API}/planning/resource-availability`, ({ request }) => {
      const url = new URL(request.url)
      asked.push(`${url.searchParams.get('type')}|${url.searchParams.get('date')}`)

      return HttpResponse.json({
        data: [
          day({ resourceId: 'a', code: 'D1', name: 'Marc' }),
          day({ resourceId: 'b', code: 'D2', name: 'Lina', availableNow: false, unavailabilities: [{ from: '2026-12-15T00:00:00+01:00', to: '2026-12-16T00:00:00+01:00', reason: 'Congé' }] }),
        ],
        meta: [],
      })
    }),
  )
  renderWithProviders(<ResourceAvailabilityStrip date="2026-12-15" />, { membership: withPermissions(permissions) })

  return asked
}

describe('bandeau de disponibilité du planning', () => {
  it('grise les ressources indisponibles et suit la date du planning', async () => {
    const asked = render(['resources.availability.view', 'drivers.view', 'vehicles.view'])

    expect(await screen.findByText(/Marc/)).toBeInTheDocument()
    expect(screen.getByText(/Lina/).closest('li')).toHaveAttribute('data-available', 'false')
    expect(screen.getByText(/Marc/).closest('li')).toHaveAttribute('data-available', 'true')
    expect(asked).toEqual(['driver|2026-12-15'])

    await userEvent.click(screen.getByRole('button', { name: 'Véhicules' }))
    await waitFor(() => expect(asked).toContain('vehicle|2026-12-15'))
  })

  it('ne propose que les types dont l’utilisateur a la lecture', async () => {
    render(['resources.availability.view', 'vehicles.view'])

    expect(await screen.findByRole('button', { name: 'Véhicules' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Chauffeurs' })).not.toBeInTheDocument()
  })

  it('reste absent sans la permission de lecture de la disponibilité', () => {
    render(['drivers.view'])

    expect(screen.queryByText('Disponibilité du jour', { exact: false })).not.toBeInTheDocument()
  })
})
