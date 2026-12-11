import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { ResourceHistoryTab } from './ResourceHistoryTab'

const RESOURCE_ID = '01JQZ0000000000000VEHI01'

const view = {
  at: '2026-12-10T23:59:59+01:00',
  versioned: true,
  characteristics: { palletCapacity: 16, providerId: 'P1' },
  qualifications: [],
  capacities: { pallet: '18.0000' },
  workSlots: [],
  costs: [],
  versions: [{ validFrom: '2026-12-01T10:00:00+01:00' }],
  beforeFirstVersion: false,
}

function render(respond: (at: string) => object) {
  const asked: string[] = []
  server.use(
    http.get(`${API}/resources/vehicle/${RESOURCE_ID}/history`, ({ request }) => {
      const at = new URL(request.url).searchParams.get('at') ?? ''
      asked.push(at)
      return HttpResponse.json({ data: respond(at) })
    }),
  )
  renderWithProviders(<ResourceHistoryTab resourceType="vehicle" resourceId={RESOURCE_ID} />)

  return asked
}

describe('onglet historique d’une ressource', () => {
  it('relit la vue quand la date change', async () => {
    const asked = render((at) => ({ ...view, capacities: { pallet: at === '2026-12-10' ? '18.0000' : '20.0000' } }))
    await screen.findByText('Versions connues')
    const first = asked.length

    await userEvent.clear(screen.getByLabelText('Date consultée'))
    await userEvent.type(screen.getByLabelText('Date consultée'), '2026-12-10')

    await waitFor(() => expect(asked).toContain('2026-12-10'))
    expect(asked.length).toBeGreaterThan(first)
    expect(await screen.findByText('18')).toBeInTheDocument()
  })

  it('signale une date avant la première version connue', async () => {
    render(() => ({ ...view, beforeFirstVersion: true }))

    expect(await screen.findByText(/précède la première version connue/)).toBeInTheDocument()
  })

  it('ne dit rien de tel quand la date suit la première version', async () => {
    render(() => view)

    await screen.findByText('Versions connues')
    expect(screen.queryByText(/précède la première version connue/)).not.toBeInTheDocument()
  })

  it('n’affiche les coûts que si le serveur les renvoie', async () => {
    render(() => ({
      ...view,
      costs: [{ id: 'C1', costType: 'per_km', amount: '0.4500', currencyCode: 'EUR', validFrom: null, validTo: null }],
    }))

    expect(await screen.findByText(/Par km/)).toBeInTheDocument()
  })

  it('cache la section des coûts quand la liste est vide', async () => {
    render(() => view)

    await screen.findByText('Versions connues')
    expect(screen.queryByText('Coûts')).not.toBeInTheDocument()
  })
})
