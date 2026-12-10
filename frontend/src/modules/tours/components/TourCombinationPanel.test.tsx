import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import type { Tour } from '../types/tour'
import { TourCombinationPanel } from './TourCombinationPanel'

const TRAILER_ID = '01JQZ0000000000000TRAI01'

const trailers = [
  {
    id: TRAILER_ID,
    code: 'REM-01',
    registrationNumber: 'RE-123-AB',
    couplingType: 'fifth_wheel',
    palletCapacity: 16,
    status: 'active',
  },
]

const tour = (trailerIds: string[]) =>
  ({
    id: '01JQZ0000000000000TOUR01',
    vehicleId: '01JQZ0000000000000VEHI01',
    combination: {
      trailers: trailerIds.map((id, position) => ({ id, code: 'REM-01', registrationNumber: 'RE-123-AB', position: position + 1 })),
      payloadKg: '15500.000',
      volumeM3: '62.5000',
      pallets: 32,
      floorLengthM: '13.60',
      grossWeightKg: 40000,
      axleWeightKg: null,
      lengthM: '16.50',
      widthM: '2.55',
      heightM: '4.00',
    },
  }) as unknown as Tour

function render(permissions: string[], trailerIds: string[] = [TRAILER_ID]) {
  server.use(
    http.get(`${API}/trailers`, () => HttpResponse.json(paginated(trailers))),
  )

  renderWithProviders(<TourCombinationPanel tour={tour(trailerIds)} />, {
    membership: withPermissions(permissions),
  })
}

describe('ensemble roulant d’une tournée', () => {
  it('montre les palettes de l’ensemble et la remorque attelée', async () => {
    render(['tours.view', 'trailers.view'])

    expect(await screen.findByText(/32 palettes/)).toBeInTheDocument()
    expect(await screen.findByText(/REM-01/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Dételer/ })).not.toBeInTheDocument()
  })

  it('nomme les remorques attelées sans la liste des remorques', async () => {
    render(['tours.view'])

    expect(await screen.findByText(/REM-01 · RE-123-AB/)).toBeInTheDocument()
  })

  it('affiche tel quel le message du serveur quand l’attelage est refusé', async () => {
    render(['tours.view', 'tours.update', 'trailers.view'], [])
    server.use(
      http.post(`${API}/tours/:id/trailers`, () =>
        HttpResponse.json(
          {
            message: 'The given data was invalid.',
            errors: { trailerId: ['Cette remorque ne s’attelle pas à ce véhicule.'] },
          },
          { status: 422 },
        ),
      ),
    )

    await userEvent.click(await screen.findByRole('combobox', { name: /Remorque/ }))
    await userEvent.click(await screen.findByRole('option', { name: /REM-01/ }))
    await userEvent.click(screen.getByRole('button', { name: /Atteler/ }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Cette remorque ne s’attelle pas à ce véhicule.',
      ),
    )
  })
})
