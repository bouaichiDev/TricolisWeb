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
const reception = (overrides: Record<string, unknown> = {}) => ({
  id: ID, externalNumber: '45879', displayNumber: 'IKEA-45879', status: 'in_progress', statusLabel: 'En cours',
  customer: { id: 'c1', code: 'ikea', name: 'IKEA' }, depot: { id: 'd1', name: 'Dépôt Nord' },
  expectedAt: null, closedAt: null, counts: { total: 2, expected: 1, received: 1, missing: 0, damaged: 0 }, version: 2,
  ...overrides,
})
const link = (barcode: string, overrides: Record<string, unknown> = {}) => ({
  id: `link-${barcode}`, packageId: `p-${barcode}`, barcode, reference: null, description: 'Carton', orderNumber: 'ORD-1',
  presence: 'expected', condition: 'unknown', status: 'pending', statusLabel: 'À constater', comment: null, checkedAt: null, checkedBy: null, version: 1,
  ...overrides,
})

function renderDetail(permissions: string[]) {
  const checks: unknown[] = []
  server.use(
    http.get(`${API}/receptions/${ID}`, () => HttpResponse.json({ data: reception(), meta: [] })),
    http.get(`${API}/receptions/${ID}/packages`, () => HttpResponse.json({ data: [link('B-1', { presence: 'received', condition: 'intact', status: 'checked', version: 2 }), link('B-2')], meta: [] })),
    http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/receptions/${ID}/exceptions`, () => HttpResponse.json({ data: [], meta: [] })),
    http.get(`${API}/receptions/${ID}/exceptional-creations`, () => HttpResponse.json({ data: [], meta: [] })),
    http.get(`${API}/receptions/damage-causes`, () => HttpResponse.json({ data: [
      { code: 'crushed', label: 'Écrasé', requiresComment: false }, { code: 'other', label: 'Autre', requiresComment: true },
    ], meta: [] })),
    http.post(`${API}/receptions/${ID}/packages/check`, async ({ request }) => {
      checks.push(await request.json())
      return HttpResponse.json({ data: link('B-2', { presence: 'received', status: 'checked', version: 2 }), meta: [] })
    }),
  )
  renderWithProviders(<ReceptionDetailPage />, { membership: withPermissions(permissions), route: `/receptions/${ID}`, routePath: '/receptions/:id' })

  return checks
}

describe('réceptions', () => {
  it('liste les réceptions et cherche par libellé préfixé', async () => {
    const searches: (string | null)[] = []
    server.use(http.get(`${API}/receptions`, ({ request }) => {
      searches.push(new URL(request.url).searchParams.get('search'))
      return HttpResponse.json(paginated([reception()]))
    }), http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))))
    renderWithProviders(<ReceptionListPage />, { membership: withPermissions(['receptions.view']) })

    expect(await screen.findByRole('link', { name: 'IKEA-45879' })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Rechercher une réception'), 'IKEA-45879')
    await waitFor(() => expect(searches).toContain('IKEA-45879'))
    expect(screen.queryByRole('button', { name: /créer|nouvelle/i })).not.toBeInTheDocument()
  })

  it('montre la progression et constate un colis scanné comme reçu intact', async () => {
    const checks = renderDetail(['receptions.view', 'receptions.check'])

    expect(await screen.findByText('IKEA-45879')).toBeInTheDocument()
    expect(screen.getByText('1 / 2')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Code-barres du colis'), 'B-2{Enter}')

    await waitFor(() => expect(checks).toEqual([{ packageBarcode: 'B-2', presence: 'received', condition: 'intact' }]))
  })

  it('déclare un colis endommagé avec sa cause, un commentaire et la version vue', async () => {
    const checks = renderDetail(['receptions.view', 'receptions.check'])
    const row = (await screen.findByText('B-2')).closest('tr') as HTMLElement

    await userEvent.click(within(row).getByRole('button', { name: 'Constater' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByLabelText('Endommagé'))
    const save = within(dialog).getByRole('button', { name: 'Enregistrer' })
    expect(save).toBeDisabled()
    await userEvent.selectOptions(await within(dialog).findByLabelText('Cause du dommage'), 'crushed')
    expect(within(dialog).getByText('Une anomalie « endommagé » sera ouverte pour ce colis.')).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText('Commentaire'), 'Coin écrasé')
    await userEvent.click(save)

    await waitFor(() => expect(checks).toEqual([{ receptionPackageId: 'link-B-2', presence: 'received', condition: 'damaged', comment: 'Coin écrasé', causeCode: 'crushed', expectedVersion: 1 }]))
  })

  it('exige un commentaire pour la cause « Autre »', async () => {
    renderDetail(['receptions.view', 'receptions.check'])
    const row = (await screen.findByText('B-2')).closest('tr') as HTMLElement

    await userEvent.click(within(row).getByRole('button', { name: 'Constater' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByLabelText('Endommagé'))
    await userEvent.selectOptions(await within(dialog).findByLabelText('Cause du dommage'), 'other')

    expect(within(dialog).getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText('Commentaire (obligatoire)'), 'Étiquette arrachée')
    expect(within(dialog).getByRole('button', { name: 'Enregistrer' })).toBeEnabled()
  })

  it('ne propose le refus qu’avec `receptions.refuse`, et exige son motif', async () => {
    renderDetail(['receptions.view', 'receptions.check'])
    const row = (await screen.findByText('B-2')).closest('tr') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Constater' }))
    expect(within(await screen.findByRole('dialog')).queryByLabelText('Refusé (le colis n’entre pas au dépôt)')).not.toBeInTheDocument()
  })

  it('refuse un colis avec son motif', async () => {
    const checks = renderDetail(['receptions.view', 'receptions.check', 'receptions.refuse'])
    const row = (await screen.findByText('B-2')).closest('tr') as HTMLElement

    await userEvent.click(within(row).getByRole('button', { name: 'Constater' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByLabelText('Refusé (le colis n’entre pas au dépôt)'))
    const save = within(dialog).getByRole('button', { name: 'Enregistrer' })
    expect(save).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText('Motif du refus (obligatoire)'), 'Destinataire inconnu')
    await userEvent.click(save)

    await waitFor(() => expect(checks).toEqual([{ receptionPackageId: 'link-B-2', presence: 'received', condition: 'refused', comment: 'Destinataire inconnu', expectedVersion: 1 }]))
  })

  it('annonce un conflit quand un autre agent a déjà constaté le colis', async () => {
    renderDetail(['receptions.view', 'receptions.check'])
    server.use(http.post(`${API}/receptions/${ID}/packages/check`, () => HttpResponse.json({ message: 'Ce colis a déjà été constaté par un autre agent.', code: 'conflict' }, { status: 409 })))

    await userEvent.type(await screen.findByLabelText('Code-barres du colis'), 'B-2{Enter}')

    expect(await screen.findByText('Un autre agent a déjà constaté ce colis : la liste est rechargée.')).toBeInTheDocument()
  })

  it('n’offre ni scan ni constat à qui ne peut que consulter, et la clôture à qui peut clôturer', async () => {
    renderDetail(['receptions.view', 'receptions.close'])

    expect(await screen.findByText('IKEA-45879')).toBeInTheDocument()
    expect(screen.queryByLabelText('Code-barres du colis')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Constater' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clôturer' }))
    expect(await screen.findByText(/1 colis n’ont pas été constatés/)).toBeInTheDocument()
  })

  it('exige et envoie le motif d’une clôture partielle', async () => {
    let sent: unknown = null
    server.use(http.post(`${API}/receptions/${ID}/close`, async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json({ data: {} })
    }))
    renderDetail(['receptions.view', 'receptions.close', 'receptions.close_partial'])

    await userEvent.click(await screen.findByRole('button', { name: 'Clôturer' }))
    const confirm = await screen.findByRole('button', { name: 'Clôturer partiellement' })
    expect(confirm).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Motif de la clôture partielle (obligatoire)'), 'Camion reparti, colis manquant')
    await userEvent.click(confirm)

    await waitFor(() => expect(sent).toEqual({ partial: true, reason: 'Camion reparti, colis manquant' }))
  })
})

describe('scan à la douchette', () => {
  it('garde le focus pendant qu’un constat part, pour enchaîner les scans', async () => {
    renderDetail(['receptions.view', 'receptions.check'])
    const input = await screen.findByLabelText('Code-barres du colis')

    await userEvent.type(input, 'B-2{Enter}')

    expect(input).not.toBeDisabled()
    expect(input).toHaveFocus()
  })
})
