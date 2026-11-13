import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { ReceptionDetailPage } from './ReceptionDetailPage'
import { ReceptionListPage } from './ReceptionListPage'

const ID = '01JQZ00000000000000RECEP1'
const reception = {
  id: ID, externalNumber: '45879', displayNumber: 'IKEA-45879', status: 'in_progress', statusLabel: 'En cours',
  customer: { id: 'c1', code: 'ikea', name: 'IKEA' }, depot: { id: 'd1', name: 'Dépôt Nord' },
  expectedAt: null, closedAt: null, counts: { total: 0, expected: 0, received: 0, missing: 0, damaged: 0 }, version: 1,
}
const report = { id: 'exc-1', receptionId: ID, code: 'X-404', comment: 'Sans étiquette', status: 'open', statusLabel: 'Ouverte', reportedAt: null, reportedBy: 'Agent', resolution: null, resolutionLabel: null }
const creation = { id: 'cr-1', kind: 'package', kindLabel: 'Colis créé exceptionnellement', receptionId: ID, subjectType: 'package', subjectId: 'p1', reason: 'Arrivé sans fiche', incomingTransport: null, barcode: 'OLD-1', orderNumber: 'ORD-9', receptionExceptionId: null, createdAt: null, createdBy: 'Responsable' }
const pick = async (label: RegExp, option: RegExp) => {
  await userEvent.click(screen.getByRole('combobox', { name: label }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

function renderDetail(permissions: string[], status = 'in_progress') {
  const posts: unknown[] = []
  server.use(
    http.get(`${API}/receptions/${ID}`, () => HttpResponse.json({ data: { ...reception, status }, meta: [] })),
    http.get(`${API}/receptions/${ID}/packages`, () => HttpResponse.json({ data: [], meta: [] })),
    http.get(`${API}/receptions/${ID}/exceptions`, () => HttpResponse.json({ data: [report], meta: [] })),
    http.get(`${API}/receptions/${ID}/exceptional-creations`, () => HttpResponse.json({ data: [creation], meta: [] })),
    http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/orders`, () => HttpResponse.json(paginated([{ id: 'o1', orderNumber: 'ORD-1', externalReference: 'IK-1' }]))),
    http.post(`${API}/receptions/${ID}/exceptional-packages`, async ({ request }) => {
      posts.push(await request.json())
      return HttpResponse.json({ data: {}, meta: [] }, { status: 201 })
    }),
  )
  renderWithProviders(<ReceptionDetailPage />, { membership: withPermissions(permissions), route: `/receptions/${ID}`, routePath: '/receptions/:id' })

  return posts
}

describe('créations exceptionnelles', () => {
  it('montre l’historique et les colis signalés, sans geste à qui n’a pas le droit', async () => {
    renderDetail(['receptions.view'])

    expect(await screen.findByText(/Colis créé exceptionnellement : OLD-1/)).toBeInTheDocument()
    expect(screen.getByText('Motif : Arrivé sans fiche')).toBeInTheDocument()
    expect(await screen.findByText('X-404')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Création exceptionnelle' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Créer le colis' })).not.toBeInTheDocument()
  })

  it('crée le colis d’un signalement : code repris, avertissement, commande et motif obligatoires', async () => {
    const posts = renderDetail(['receptions.view', 'packages.create_exceptional', 'receptions.resolve_exceptions'])

    await userEvent.click(await screen.findByRole('button', { name: 'Créer le colis' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/les imports créent normalement réceptions et colis/)).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Code-barres')).toHaveValue('X-404')
    expect(within(dialog).getByLabelText('Code-barres')).toHaveAttribute('readonly')
    const submit = within(dialog).getByRole('button', { name: 'Créer le colis' })
    expect(submit).toBeDisabled()

    await pick(/Commande du client/, /ORD-1/)
    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'ok')
    expect(submit).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText(/^Motif/), ' vu')
    await userEvent.click(submit)

    await waitFor(() => expect(posts).toEqual([{ orderId: 'o1', barcode: 'X-404', reason: 'ok vu', receptionExceptionId: 'exc-1' }]))
  })

  it('n’offre aucun geste dans une réception clôturée', async () => {
    renderDetail(['receptions.view', 'packages.create_exceptional', 'packages.link_order_exceptional', 'receptions.resolve_exceptions'], 'closed')

    expect(await screen.findByText(/OLD-1/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Associer un colis' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Créer le colis' })).not.toBeInTheDocument()
  })
})

describe('réception exceptionnelle', () => {
  it('se crée depuis la liste, avec le transport entrant et un motif', async () => {
    const posts: unknown[] = []
    server.use(
      http.get(`${API}/receptions`, () => HttpResponse.json(paginated([reception]))),
      http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))),
      http.get(`${API}/customers`, () => HttpResponse.json(paginated([{ id: 'c1', name: 'IKEA', code: 'ikea' }]))),
      http.get(`${API}/agencies`, () => HttpResponse.json(paginated([{ id: 'a1', name: 'Agence Nord', code: 'AN' }]))),
      http.get(`${API}/agencies/a1/depots`, () => HttpResponse.json(paginated([{ id: 'd1', name: 'Dépôt Nord', code: 'DN' }]))),
      http.post(`${API}/receptions/exceptional`, async ({ request }) => {
        posts.push(await request.json())
        return HttpResponse.json({ data: { ...reception, id: 'new' }, meta: [] }, { status: 201 })
      }),
    )
    renderWithProviders(<ReceptionListPage />, { membership: withPermissions(['receptions.view', 'receptions.create_exceptional']) })

    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter une réception exceptionnelle' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/À n’utiliser que pour un colis physique sans fiche/)).toBeInTheDocument()
    await pick(/^Client/, /IKEA/)
    await pick(/^Agence/, /Agence Nord/)
    await pick(/^Dépôt/, /Dépôt Nord/)
    await userEvent.type(within(dialog).getByLabelText('Matricule du camion'), 'VD 123')
    await userEvent.type(within(dialog).getByLabelText('Chauffeur'), 'Jean')
    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Camion non annoncé')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer la réception' }))

    await waitFor(() => expect(posts).toEqual([{ customerId: 'c1', depotId: 'd1', reason: 'Camion non annoncé', incomingTransport: { truckPlate: 'VD 123', driverName: 'Jean' } }]))
  })

  it('reste invisible sans le droit dédié', async () => {
    server.use(http.get(`${API}/receptions`, () => HttpResponse.json(paginated([reception]))), http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))))
    renderWithProviders(<ReceptionListPage />, { membership: withPermissions(['receptions.view']) })

    expect(await screen.findByRole('link', { name: 'IKEA-45879' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajouter une réception exceptionnelle' })).not.toBeInTheDocument()
  })
})
