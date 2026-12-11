import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { DepotUsersPanel } from './DepotUsersPanel'

const DEPOT = '01JQZ000000000000000DEPOT'
const member = (id: string, firstName: string) => ({
  id, organizationId: 'o', userId: `u-${id}`, isOwner: false, isPrimary: false, status: 'active', joinedAt: null,
  user: { firstName, lastName: 'Agent', email: `${firstName.toLowerCase()}@test`, phone: null, preferredLanguage: null },
})

describe('agents d’un dépôt', () => {
  it('liste les agents rattachés et en retire un', async () => {
    const removed: string[] = []
    server.use(
      http.get(`${API}/depots/${DEPOT}/users`, () => HttpResponse.json({ data: [{ id: 'link-1', depotId: DEPOT, organizationUserId: 'm1', user: { id: 'u1', firstName: 'Lina', lastName: 'Agent', email: 'lina@test' }, createdAt: null }], meta: [] })),
      http.get(`${API}/organization-users`, () => HttpResponse.json(paginated([member('m1', 'Lina'), member('m2', 'Omar')]))),
      http.delete(`${API}/depots/${DEPOT}/users/:id`, ({ params }) => {
        removed.push(String(params.id))
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderWithProviders(<DepotUsersPanel depotId={DEPOT} />, { membership: withPermissions(['depot_users.manage']) })

    expect(await screen.findByText('Lina Agent')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }))

    await waitFor(() => expect(removed).toEqual(['link-1']))
  })
})
