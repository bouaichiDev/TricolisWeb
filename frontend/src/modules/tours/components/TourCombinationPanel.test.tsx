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

const tour = (trailerIds: string[], extra: Record<string, unknown> = {}) =>
  ({
    id: '01JQZ0000000000000TOUR01',
    status: 'draft',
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
    ...extra,
  }) as unknown as Tour

const units = [
  { id: 'u1', code: 'kg', name: 'Kilogramme', symbol: 'kg', dimension: 'weight', isSystem: true, status: 'active' },
  { id: 'u2', code: 'm3', name: 'Mètre cube', symbol: 'm³', dimension: 'volume', isSystem: true, status: 'active' },
]

const equipment = [
  { id: '01JQZ0000000000000HAND01', code: 'TP-01', name: 'Transpalette', weightKg: 180, occupiedVolumeM3: '0.5000', occupiedFloorM: '1.20', status: 'active' },
]

function render(permissions: string[], trailerIds: string[] = [TRAILER_ID], extra: Record<string, unknown> = {}) {
  server.use(
    http.get(`${API}/trailers`, () => HttpResponse.json(paginated(trailers))),
    http.get(`${API}/measurement-units`, () => HttpResponse.json(paginated(units))),
    http.get(`${API}/handling-equipment`, () => HttpResponse.json(paginated(equipment))),
  )

  renderWithProviders(<TourCombinationPanel tour={tour(trailerIds, extra)} />, {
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

  describe('capacité nette et engins embarqués', () => {
    const loaded = {
      capacities: { kg: '15320.0000', m3: '62.0000' },
      handlingEquipment: [
        { id: '01JQZ0000000000000HAND02', code: 'DB-02', name: 'Diable', weightKg: 20, occupiedVolumeM3: '0.1000', occupiedFloorM: '0.30' },
      ],
    }

    it('montre la capacité nette de chaque unité, avec son symbole', async () => {
      render(['tours.view', 'vehicles.view'], [], loaded)

      expect(await screen.findByText('Capacité nette')).toBeInTheDocument()
      expect(await screen.findByText('15320 kg')).toBeInTheDocument()
      expect(await screen.findByText('62 m³')).toBeInTheDocument()
    })

    it('liste les engins embarqués et propose de les débarquer', async () => {
      let unloaded: string | null = null
      render(['tours.view', 'tours.update'], [], loaded)
      server.use(
        http.delete(`${API}/tours/:id/handling-equipment/:equipmentId`, ({ params }) => {
          unloaded = String(params.equipmentId)
          return new HttpResponse(null, { status: 204 })
        }),
      )

      expect(await screen.findByText(/DB-02 · Diable/)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: /Débarquer/ }))

      await waitFor(() => expect(unloaded).toBe('01JQZ0000000000000HAND02'))
    })

    it('affiche tel quel le message du serveur quand l’embarquement est refusé', async () => {
      render(['tours.view', 'tours.update', 'handling_equipment.view'], [], loaded)
      server.use(
        http.post(`${API}/tours/:id/handling-equipment`, () =>
          HttpResponse.json(
            {
              message: 'The given data was invalid.',
              errors: { handlingEquipmentId: ['Cet engin est déjà sur la tournée T-12 ce jour-là.'] },
            },
            { status: 422 },
          ),
        ),
      )

      await userEvent.click(await screen.findByRole('combobox', { name: /Engin à embarquer/ }))
      await userEvent.click(await screen.findByRole('option', { name: /TP-01/ }))
      await userEvent.click(screen.getByRole('button', { name: /Embarquer/ }))

      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent('Cet engin est déjà sur la tournée T-12 ce jour-là.'),
      )
    })

    it('ne propose aucune action sur une tournée terminée', async () => {
      render(['tours.view', 'tours.update', 'handling_equipment.view'], [TRAILER_ID], { ...loaded, status: 'completed' })

      await screen.findByText(/DB-02 · Diable/)

      expect(screen.queryByRole('button', { name: /Débarquer/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Embarquer/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Dételer/ })).not.toBeInTheDocument()
    })
  })
})
