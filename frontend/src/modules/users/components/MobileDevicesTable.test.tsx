import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { MemberDevicesCard } from './MemberDevicesCard'
import { MobileDevicesTable } from './MobileDevicesTable'

const USER_ID = '01JQZ00000000000000USER1'

const device = (overrides = {}) => ({
  id: '01JQZ000000000000DEVICE01',
  name: 'Pixel de Léa',
  platform: 'android',
  appVersion: '1.2.0',
  lastSeenAt: '2026-11-03T08:00:00+00:00',
  revokedAt: null,
  createdAt: '2026-10-01T08:00:00+00:00',
  user: { id: USER_ID, fullName: 'Léa Durand', email: 'lea@tricolis.test' },
  ...overrides,
})

const page = (rows: unknown[]) =>
  HttpResponse.json({ data: rows, meta: { currentPage: 1, perPage: 25, total: rows.length, lastPage: 1 } })

describe('appareils mobiles', () => {
  it('liste les appareils et révoque après confirmation, en disant que rien n’est effacé à distance', async () => {
    const revoked: string[] = []
    let rows = [device()]
    server.use(
      http.get(`${API}/mobile-devices`, () => page(rows)),
      http.post(`${API}/mobile-devices/:id/revoke`, ({ params }) => {
        revoked.push(String(params.id))
        rows = [device({ revokedAt: '2026-11-03T09:00:00+00:00' })]

        return HttpResponse.json({ data: rows[0], meta: [] })
      }),
    )
    renderWithProviders(<MobileDevicesTable />, { membership: withPermissions(['mobile_devices.manage']) })

    expect(await screen.findByText('Pixel de Léa')).toBeInTheDocument()
    expect(screen.getByText('Léa Durand')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Révoquer' }))
    expect(screen.getByText(/rien n’est effacé à distance/)).toBeInTheDocument()
    expect(revoked).toEqual([])

    await userEvent.click(screen.getAllByRole('button', { name: 'Révoquer' }).at(-1)!)

    await waitFor(() => expect(revoked).toEqual(['01JQZ000000000000DEVICE01']))
    expect(await screen.findByText(/Révoqué le/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Révoquer' })).not.toBeInTheDocument()
  })

  it('demande les appareils du compte, pas ceux de toute l’organisation, sur la fiche d’un membre', async () => {
    const queries: (string | null)[] = []
    server.use(
      http.get(`${API}/mobile-devices`, ({ request }) => {
        queries.push(new URL(request.url).searchParams.get('userId'))

        return page([device()])
      }),
    )
    renderWithProviders(<MemberDevicesCard userId={USER_ID} />, { membership: withPermissions(['mobile_devices.manage']) })

    expect(await screen.findByText('Pixel de Léa')).toBeInTheDocument()
    expect(queries).toEqual([USER_ID])
  })

  it('reste invisible sur la fiche d’un membre sans la permission, sans rien demander', () => {
    const queries: string[] = []
    server.use(
      http.get(`${API}/mobile-devices`, ({ request }) => {
        queries.push(request.url)

        return page([])
      }),
    )
    renderWithProviders(<MemberDevicesCard userId={USER_ID} />, { membership: withPermissions(['users.view']) })

    expect(screen.queryByText('Appareils mobiles')).not.toBeInTheDocument()
    expect(queries).toEqual([])
  })
})
