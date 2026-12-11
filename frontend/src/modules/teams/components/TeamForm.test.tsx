import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api/errors'
import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { TeamForm } from './TeamForm'

const person = (id: string, name: string, kind: 'driver' | 'helper') => ({
  id,
  organizationId: '01JQZ0000000000000000ORG1',
  providerId: null,
  code: id,
  name,
  kind,
  status: 'active',
})

const people = [
  person('01JQZ0000000000000DRIV01', 'Ali Ben Salah', 'driver'),
  person('01JQZ0000000000000DRIV02', 'Hamid Rezgui', 'driver'),
  person('01JQZ0000000000000HELP01', 'Sami Aide', 'helper'),
]

function render(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  server.use(
    http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/drivers`, () => HttpResponse.json(paginated(people))),
  )

  renderWithProviders(<TeamForm isPending={false} onSubmit={onSubmit} onCancel={() => undefined} />, {
    membership: withPermissions(['teams.create', 'drivers.view']),
  })

  return onSubmit
}

describe('formulaire d’équipe', () => {
  it('n’offre comme responsable que des chauffeurs', async () => {
    render()

    await userEvent.click(await screen.findByRole('combobox', { name: /Responsable/ }))

    expect(await screen.findByRole('option', { name: /Ali Ben Salah/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Hamid Rezgui/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Sami Aide/ })).not.toBeInTheDocument()
  })

  it('offre les aides parmi les équipiers et envoie le responsable en premier', async () => {
    const onSubmit = render()

    await userEvent.type(await screen.findByLabelText(/Code/), 'EQ-01')
    await userEvent.type(screen.getByLabelText(/^Nom/), 'Équipe matin')

    await userEvent.click(screen.getByRole('combobox', { name: /Responsable/ }))
    await userEvent.click(await screen.findByRole('option', { name: /Ali Ben Salah/ }))

    await userEvent.click(screen.getByRole('combobox', { name: /Ajouter un équipier/ }))
    // le responsable déjà choisi n’est plus proposé
    expect(screen.queryByRole('option', { name: /Ali Ben Salah/ })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('option', { name: /Sami Aide/ }))

    await userEvent.click(screen.getByRole('button', { name: /Enregistrer/ }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      code: 'EQ-01',
      members: [
        { driverId: '01JQZ0000000000000DRIV01', role: 'lead' },
        { driverId: '01JQZ0000000000000HELP01', role: 'member' },
      ],
    })
  })

  it('affiche le message du serveur sur les membres', async () => {
    const onSubmit = render(
      vi.fn().mockRejectedValue(
        new ApiError(422, 'The given data was invalid.', {
          members: ['Le responsable doit être un chauffeur.'],
        }),
      ),
    )

    await userEvent.type(await screen.findByLabelText(/Code/), 'EQ-01')
    await userEvent.type(screen.getByLabelText(/^Nom/), 'Équipe matin')
    await userEvent.click(screen.getByRole('button', { name: /Enregistrer/ }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(await screen.findByText('Le responsable doit être un chauffeur.')).toBeInTheDocument()
  })
})
