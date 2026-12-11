import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { TeamListPage } from './TeamListPage'

const team = {
  id: '01JQZ00000000000000TEAM01',
  organizationId: '01JQZ0000000000000000ORG1',
  code: 'EQ-01',
  name: 'Équipe matin',
  status: 'active',
  members: [{ driverId: '01JQZ0000000000000DRIV01', name: 'Ali Ben Salah', kind: 'driver', role: 'lead' }],
}

function render(permissions: string[]) {
  server.use(
    http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/teams`, () => HttpResponse.json(paginated([team]))),
  )

  renderWithProviders(<TeamListPage />, { membership: withPermissions(permissions) })
}

describe('liste des équipes', () => {
  it('montre le code, le nom et le responsable', async () => {
    render(['teams.view'])

    expect(await screen.findByText('EQ-01')).toBeInTheDocument()
    expect(screen.getByText('Équipe matin')).toBeInTheDocument()
    expect(screen.getByText('Ali Ben Salah')).toBeInTheDocument()
  })

  it('masque la suppression sans la permission', async () => {
    render(['teams.view', 'teams.update'])

    await screen.findByText('EQ-01')

    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
  })

  it('supprime l’équipe après confirmation', async () => {
    let deleted: string | null = null
    render(['teams.view', 'teams.delete'])
    server.use(
      http.delete(`${API}/teams/:id`, ({ params }) => {
        deleted = String(params.id)
        return new HttpResponse(null, { status: 204 })
      }),
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer' }))
    expect(deleted).toBeNull()

    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }))

    await waitFor(() => expect(deleted).toBe(team.id))
  })
})
