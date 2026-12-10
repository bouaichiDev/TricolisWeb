import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it, vi } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import type { Vehicle } from '../types/vehicle'
import { VehicleForm } from './VehicleForm'

const AGENCY_ID = '01JQZ0000000000000AGEN01'
const START = '01JQZ0000000000000DEPO01'
const END = '01JQZ0000000000000DEPO02'

const vehicle: Vehicle = {
  id: '01JQZ0000000000000VEHI01',
  organizationId: '01JQZ0000000000000000ORG1',
  providerId: null,
  vehicleTypeId: '01JQZ0000000000000ITEM01',
  code: 'VEH-01',
  registrationNumber: '12345-A-6',
  payloadCapacity: '3500',
  volumeCapacity: '22',
  palletCapacity: 8,
  status: 'active',
  startDepotId: START,
  endDepotId: null,
}

const depot = (id: string, name: string) => ({ id, agencyId: AGENCY_ID, code: name, name, status: 'active' })

describe('dépôts de rattachement d’un véhicule', () => {
  it('envoie le dépôt de départ et le dépôt de retour choisis', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)

    server.use(
      http.get(`${API}/agencies`, () => HttpResponse.json(paginated([{ id: AGENCY_ID, code: 'AG1', name: 'Agence Nord', status: 'active' }]))),
      http.get(`${API}/agencies/${AGENCY_ID}/depots`, () =>
        HttpResponse.json(paginated([depot(START, 'Dépôt Casa'), depot(END, 'Dépôt Rabat')])),
      ),
      http.get(`${API}/providers`, () => HttpResponse.json(paginated([]))),
      http.get(`${API}/type-items`, () => HttpResponse.json(paginated([]))),
      http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))),
    )
    renderWithProviders(<VehicleForm vehicle={vehicle} isPending={false} onSubmit={onSubmit} onCancel={() => undefined} />, {
      membership: withPermissions(['vehicles.update']),
    })

    expect(screen.getByText('Vide : retour au dépôt de départ.')).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('combobox', { name: 'Dépôt de retour' }))
    await userEvent.click(await screen.findByRole('option', { name: /Dépôt Rabat/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ startDepotId: START, endDepotId: END })
  })
})
