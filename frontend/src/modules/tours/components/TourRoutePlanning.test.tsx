import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { TourRoutePlanning } from './TourRoutePlanning'

it('attend une confirmation explicite avant d’appliquer la proposition', async () => {
  const user = userEvent.setup()
  const estimate = {
    stale: true, queued: true, complete: false, summary: null, stops: [], alerts: [],
  }
  const metrics = { distanceMeters: 21000, drivingSeconds: 1500, lateStops: 0 }
  const proposal = {
    id: 'P1',
    expiresAt: '2026-11-06T14:00:00Z',
    current: { ...metrics, sequence: ['S1', 'S2', 'S3'] },
    proposed: { ...metrics, sequence: ['S2', 'S1', 'S3'] },
    gains: { improved: true },
  }
  const proposed = vi.fn()
  const accepted = vi.fn()
  server.use(
    http.get(`${API}/tours/T1/route-estimate`, () => HttpResponse.json({ data: estimate })),
    http.post(`${API}/tours/T1/optimization-proposals`, async ({ request }) => {
      proposed(await request.json())
      return HttpResponse.json({ data: proposal })
    }),
    http.post(`${API}/tours/T1/optimization-proposals/P1/accept`, async ({ request }) => {
      accepted(await request.json())
      return HttpResponse.json({ data: proposal })
    }),
  )
  const stops = [
    { id: 'S1', tourId: 'T1', addressId: 'A1', sequence: 1, status: 'pending', addressLabel: 'Rue Atlas' },
    { id: 'S2', tourId: 'T1', addressId: 'A2', sequence: 2, status: 'pending', addressLabel: 'Rue du Port' },
    { id: 'S3', tourId: 'T1', addressId: 'A3', sequence: 3, status: 'pending', addressLabel: 'Rue Centrale' },
  ]
  renderWithProviders(<TourRoutePlanning tour={{ id: 'T1', stops }} />, {
    membership: withPermissions(['tours.view', 'tours.update']),
  })

  await screen.findByText(/Le recalcul est en file/)
  await user.click(screen.getByRole('checkbox', { name: 'Rue Centrale' }))
  await user.click(screen.getByRole('button', { name: 'Proposer un ordre optimisé' }))
  const apply = await screen.findByRole('button', { name: 'Appliquer cet ordre' })
  expect(proposed).toHaveBeenCalledWith({ lockedStopIds: ['S3'] })
  expect(accepted).not.toHaveBeenCalled()

  await user.click(apply)
  await screen.findByText('Le nouvel ordre des arrêts a été appliqué.')
  expect(accepted).toHaveBeenCalledWith({ confirm: true })
})
