import { screen } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it, vi } from 'vitest'

import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { TourDetailPage } from './TourDetailPage'

// Les panneaux de la fiche ont leurs propres tests : ici seule la mention compte.
vi.mock('../components/TourCombinationPanel', () => ({ TourCombinationPanel: () => null }))
vi.mock('../components/TourCostCard', () => ({ TourCostCard: () => null }))
vi.mock('../components/TourCrewPanel', () => ({ TourCrewPanel: () => null }))
vi.mock('../components/TourRoutePlanning', () => ({ TourRoutePlanning: () => null }))
vi.mock('@/modules/statuses/hooks/useStatuses', () => ({ useStatusOptions: () => ({ statuses: [] }) }))
vi.mock('@/shared/components/data/StatusBadge', () => ({ StatusBadge: () => null }))

const tour = {
  id: 'T1', organizationId: 'O1', tourNumber: 'T-001', tourDate: '2026-03-15', agencyId: 'A1', depotId: null,
  providerId: null, vehicleId: null, driverId: null, tourType: null, instructions: null,
  plannedStartAt: null, plannedEndAt: null, totalWeight: 0, totalVolume: 0, totalPackages: 0, totalCustomers: 0,
  drivingTimeMinutes: 0, workingTimeMinutes: 0, distanceMeters: 0, status: 'planned',
}

function render(extra: object) {
  server.use(http.get(`${API}/tours/T1`, () => HttpResponse.json({ data: { ...tour, ...extra } })))
  renderWithProviders(<TourDetailPage />, { route: '/tours/T1', routePath: '/tours/:id' })
}

describe('mention des ressources figées', () => {
  it('apparaît avec la date du premier départ', async () => {
    render({ resourcesCapturedAt: '2026-03-15T07:30:00+01:00' })

    expect(await screen.findByText(/Ressources figées au départ le/)).toBeInTheDocument()
  })

  it('est absente tant que les ressources ne sont pas figées', async () => {
    render({ resourcesCapturedAt: null })

    await screen.findByText('T-001')
    expect(screen.queryByText(/Ressources figées/)).not.toBeInTheDocument()
  })
})
