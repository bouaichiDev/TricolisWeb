import { screen } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { TrailerListPage } from './TrailerListPage'

const trailer = {
  id: '01JQZ0000000000000TRAI01',
  organizationId: '01JQZ0000000000000000ORG1',
  providerId: null,
  trailerTypeId: '01JQZ0000000000000ITEM01',
  code: 'REM-01',
  registrationNumber: 'RE-123-AB',
  couplingType: 'fifth_wheel',
  payloadCapacity: '12000.000',
  volumeCapacity: '40.0000',
  palletCapacity: 16,
  status: 'active',
  providerName: null,
  trailerTypeName: 'Semi-remorque',
}

function render(permissions: string[]) {
  server.use(
    http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/providers`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/type-items`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/trailers`, () => HttpResponse.json(paginated([trailer]))),
  )

  renderWithProviders(<TrailerListPage />, { membership: withPermissions(permissions) })
}

describe('liste des remorques', () => {
  it('montre le code, l’immatriculation, l’attelage et les palettes', async () => {
    render(['trailers.view'])

    expect(await screen.findByText('REM-01')).toBeInTheDocument()
    expect(screen.getByText('RE-123-AB')).toBeInTheDocument()
    expect(screen.getByText('Sellette')).toBeInTheDocument()
    expect(screen.getByText(/16 pal\./)).toBeInTheDocument()
  })

  it('masque la création sans la permission', async () => {
    render(['trailers.view'])

    await screen.findByText('REM-01')

    expect(screen.queryByRole('link', { name: /Ajouter une remorque/ })).not.toBeInTheDocument()
  })
})
