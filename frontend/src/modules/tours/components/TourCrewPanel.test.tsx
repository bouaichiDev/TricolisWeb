import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import type { Tour } from '../types/tour'
import { TourCrewPanel } from './TourCrewPanel'

const person = (id: string, name: string, kind: 'driver' | 'helper') => ({
  id,
  code: id,
  name,
  kind,
  status: 'active',
})

const tour = (overrides: Record<string, unknown> = {}) =>
  ({
    id: '01JQZ0000000000000TOUR01',
    driverId: '01JQZ0000000000000DRIV01',
    driverName: 'Ali Ben Salah',
    status: 'draft',
    crew: [
      { driverId: '01JQZ0000000000000HELP01', name: 'Sami Aide', role: 'helper', teamId: null },
      { driverId: '01JQZ0000000000000HELP02', name: 'Nour Aide', role: 'helper', teamId: '01JQZ00000000000000TEAM01' },
    ],
    ...overrides,
  }) as unknown as Tour

function render(permissions: string[], overrides: Record<string, unknown> = {}) {
  server.use(
    http.get(`${API}/drivers`, () =>
      HttpResponse.json(paginated([person('01JQZ0000000000000HELP03', 'Lina Aide', 'helper')])),
    ),
    http.get(`${API}/teams`, () =>
      HttpResponse.json(
        paginated([{ id: '01JQZ00000000000000TEAM01', code: 'EQ-01', name: 'Équipe matin', status: 'active' }]),
      ),
    ),
  )

  renderWithProviders(<TourCrewPanel tour={tour(overrides)} />, {
    membership: withPermissions(permissions),
  })
}

const refused = (field: string, message: string) =>
  HttpResponse.json({ message: 'The given data was invalid.', errors: { [field]: [message] } }, { status: 422 })

describe('équipage d’une tournée', () => {
  it('montre le chauffeur, l’équipage et le marqueur d’équipe', async () => {
    render(['tours.view'])

    expect(await screen.findByText('Ali Ben Salah')).toBeInTheDocument()
    expect(screen.getByText('Sami Aide')).toBeInTheDocument()
    expect(screen.getByText('Nour Aide')).toBeInTheDocument()
    expect(screen.getAllByText('Aide-chauffeur')).toHaveLength(2)
    expect(screen.getAllByText(/via équipe/)).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /Ajouter/ })).not.toBeInTheDocument()
  })

  it('cache les actions sur une tournée terminée', async () => {
    render(['tours.view', 'tours.update', 'drivers.view', 'teams.view'], { status: 'completed' })

    await screen.findByText('Sami Aide')

    expect(screen.queryByRole('button', { name: /Retirer/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Affecter l’équipe/ })).not.toBeInTheDocument()
  })

  it('affiche tel quel le message du serveur quand l’ajout est refusé', async () => {
    render(['tours.view', 'tours.update', 'drivers.view', 'teams.view'])
    server.use(
      http.post(`${API}/tours/:id/crew`, () =>
        refused('driverId', 'Lina Aide est déjà sur la tournée T-12 ce jour-là.'),
      ),
    )

    await userEvent.click(await screen.findByRole('combobox', { name: /Personne à ajouter/ }))
    await userEvent.click(await screen.findByRole('option', { name: /Lina Aide/ }))
    await userEvent.click(screen.getByRole('button', { name: /^Ajouter$/ }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Lina Aide est déjà sur la tournée T-12 ce jour-là.'),
    )
  })

  it('affiche le refus de l’affectation d’équipe', async () => {
    render(['tours.view', 'tours.update', 'drivers.view', 'teams.view'])
    server.use(
      http.post(`${API}/tours/:id/assign-team`, () =>
        refused('teamId', 'Sami Aide est déjà sur la tournée T-12 ce jour-là.'),
      ),
    )

    await userEvent.click(await screen.findByRole('combobox', { name: /Équipe à affecter/ }))
    await userEvent.click(await screen.findByRole('option', { name: /Équipe matin/ }))
    await userEvent.click(screen.getByRole('button', { name: /Affecter l’équipe/ }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Sami Aide est déjà sur la tournée T-12 ce jour-là.'),
    )
  })
})
