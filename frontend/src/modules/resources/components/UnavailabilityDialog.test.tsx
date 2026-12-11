import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { UnavailabilityDialog } from './UnavailabilityDialog'

const RESOURCE_ID = '01JQZ0000000000000VEHI01'
const reason = { id: '01JQZ00000000000000REAS01', code: 'breakdown', name: 'Panne', status: 'active', position: 1 }

function render(affectedTours: unknown[]) {
  const sent: unknown[] = []

  server.use(
    http.get(`${API}/type-items`, () => HttpResponse.json(paginated([reason]))),
    http.post(`${API}/resources/vehicle/${RESOURCE_ID}/unavailabilities`, async ({ request }) => {
      sent.push(await request.json())

      return HttpResponse.json(
        {
          data: { id: '01JQZ0000000000000UNAV01', startsAt: '2026-12-15T10:00:00+01:00', endsAt: '2026-12-15T18:00:00+01:00', reasonId: reason.id, comment: null, cancelledAt: null },
          meta: { affectedTours },
        },
        { status: 201 },
      )
    }),
  )
  renderWithProviders(
    <UnavailabilityDialog open resourceType="vehicle" resourceId={RESOURCE_ID} editing={null} onOpenChange={() => undefined} />,
    { membership: withPermissions(['resources.availability.manage']) },
  )

  return sent
}

async function declare() {
  await userEvent.click(await screen.findByRole('combobox', { name: /Motif/ }))
  await userEvent.click(await screen.findByRole('option', { name: /Panne/ }))
  fireEvent.change(screen.getByLabelText('Début'), { target: { value: '2026-12-15T10:00' } })
  fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-12-15T18:00' } })
  await userEvent.click(screen.getByRole('button', { name: 'Déclarer' }))
}

describe('déclaration d’une indisponibilité', () => {
  it('liste les tournées touchées après la création', async () => {
    const sent = render([
      { tourId: '01JQZ00000000000000TOUR01', tourNumber: 'T-0042' },
      { tourId: '01JQZ00000000000000TOUR02', tourNumber: 'T-0043' },
    ])

    await declare()

    expect(await screen.findByText('T-0042')).toBeInTheDocument()
    expect(screen.getByText('T-0043')).toBeInTheDocument()
    expect(screen.getByText(/2 tournées sont touchées/)).toBeInTheDocument()
    // Les bornes partent en UTC : 10 h à Casablanca (UTC+1) est 09 h UTC.
    expect(sent).toEqual([{ startsAt: '2026-12-15T09:00:00.000Z', endsAt: '2026-12-15T17:00:00.000Z', reasonId: reason.id, comment: null }])
  })

  it('confirme simplement quand aucune tournée n’est touchée', async () => {
    render([])

    await declare()

    await waitFor(() => expect(screen.getByText('Aucune tournée n’est touchée.')).toBeInTheDocument())
  })
})
