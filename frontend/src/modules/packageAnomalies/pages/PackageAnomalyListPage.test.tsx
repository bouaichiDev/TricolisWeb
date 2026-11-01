import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { PackageAnomalyListPage } from './PackageAnomalyListPage'
import { DEPOT_ID, PACKAGE_ID, row, serveList, TOUR_ID } from './packageAnomaliesTestData'

const VIEW = ['packages.view_anomalies']
const MANAGE = [...VIEW, 'packages.manage_anomalies']
const last = (calls: URL[]) => calls[calls.length - 1]
const pick = async (label: RegExp, option: RegExp) => {
  await userEvent.click(screen.getByRole('combobox', { name: label }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

describe('liste des anomalies de colis', () => {
  it('montre le colis, sa commande, le type, le statut et la tournée', async () => {
    serveList()

    renderWithProviders(<PackageAnomalyListPage />, { membership: withPermissions(VIEW) })

    const table = await screen.findByRole('table')
    expect(await within(table).findByText('B-1')).toBeInTheDocument()
    expect(within(table).getByText('CMD-100')).toBeInTheDocument()
    expect(within(table).getByText('Introuvable')).toBeInTheDocument()
    expect(within(table).getByText('Ouverte')).toBeInTheDocument()
    expect(within(table).getByText('T-100')).toBeInTheDocument()
    expect(within(table).getByText('Dépôt central')).toBeInTheDocument()
    expect(within(table).getByRole('link', { name: 'Consulter' })).toHaveAttribute('href', `/package-anomalies/${row().id}`)
  })

  it('dit que le stock comptable n’est pas touché', async () => {
    serveList()

    renderWithProviders(<PackageAnomalyListPage />, { membership: withPermissions(VIEW) })

    expect(await screen.findByText('Une anomalie ne sort jamais un colis du stock comptable : seule une régularisation approuvée crée un mouvement.')).toBeInTheDocument()
  })

  it('envoie la recherche et les filtres au serveur, et les garde dans l’URL', async () => {
    const calls = serveList()

    renderWithProviders(<PackageAnomalyListPage />, { membership: withPermissions(VIEW) })
    await screen.findByText('B-1')

    await userEvent.type(screen.getByRole('textbox', { name: 'Rechercher un colis' }), 'B-1')
    await waitFor(() => expect(last(calls).searchParams.get('search')).toBe('B-1'))

    await pick(/^Statut/, /En enquête/)
    await pick(/^Type/, /Endommagé/)
    await pick(/^Dépôt/, /Dépôt central/)
    await pick(/^Tournée/, /T-100/)

    await waitFor(() => expect(Object.fromEntries(last(calls).searchParams)).toMatchObject({
      search: 'B-1', status: 'investigating', type: 'damaged', depotId: DEPOT_ID, tourId: TOUR_ID,
    }))
  })

  it('lit les filtres de l’URL', async () => {
    const calls = serveList()

    renderWithProviders(<PackageAnomalyListPage />, {
      membership: withPermissions(VIEW),
      route: `/package-anomalies?status=found&from=2026-10-01&to=2026-10-31&page=2`,
    })

    await waitFor(() => expect(last(calls)?.searchParams.get('status')).toBe('found'))
    expect(Object.fromEntries(last(calls).searchParams)).toMatchObject({ from: '2026-10-01', to: '2026-10-31', page: '2' })
    expect(screen.getByLabelText('Ouverte depuis le')).toHaveValue('2026-10-01')
  })

  it('dit quand il n’y a rien, et une erreur quand le serveur échoue', async () => {
    serveList([])
    const { unmount } = renderWithProviders(<PackageAnomalyListPage />, { membership: withPermissions(VIEW) })
    expect(await screen.findByText('Aucune anomalie pour ces critères.')).toBeInTheDocument()
    unmount()

    server.use(http.get(`${API}/package-anomalies`, () => HttpResponse.json({ message: 'Service indisponible' }, { status: 500 })))
    renderWithProviders(<PackageAnomalyListPage />, { membership: withPermissions(VIEW) })
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
  })

  it('n’offre pas d’ouvrir une anomalie sans packages.manage_anomalies', async () => {
    serveList()

    renderWithProviders(<PackageAnomalyListPage />, { membership: withPermissions(VIEW) })

    await screen.findByText('B-1')
    expect(screen.queryByRole('button', { name: 'Signaler un colis' })).not.toBeInTheDocument()
  })

  it('ouvre une anomalie : cherche le colis, choisit le type, exige un motif', async () => {
    serveList()
    const sent: unknown[] = []
    server.use(
      http.get(`${API}/package-anomalies/packages`, () => HttpResponse.json({ data: [{ id: PACKAGE_ID, barcode: 'B-1', reference: 'REF-1', description: 'Armoire', orderNumber: 'CMD-100', customerName: 'IKEA', hasOpenAnomaly: false }], meta: [] })),
      http.post(`${API}/package-anomalies`, async ({ request }) => {
        sent.push(await request.json())

        return HttpResponse.json({ data: { ...row(), availableActions: [] }, meta: [] }, { status: 201 })
      }),
    )

    renderWithProviders(<PackageAnomalyListPage />, { membership: withPermissions(MANAGE) })
    await userEvent.click(await screen.findByRole('button', { name: 'Signaler un colis' }))
    const dialog = await screen.findByRole('dialog', { name: 'Signaler un colis' })

    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Chercher le colis à signaler' }), 'B-1')
    await userEvent.click(await within(dialog).findByRole('radio', { name: /B-1/ }))
    await userEvent.click(within(dialog).getByRole('combobox', { name: /^Type d’anomalie/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Endommagé' }))

    await userEvent.click(within(dialog).getByRole('button', { name: 'Ouvrir l’anomalie' }))
    expect(await within(dialog).findByText('Précisez le motif.')).toBeInTheDocument()
    expect(sent).toEqual([])

    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Carton écrasé')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ouvrir l’anomalie' }))

    await waitFor(() => expect(sent).toEqual([{ packageId: PACKAGE_ID, type: 'damaged', reason: 'Carton écrasé' }]))
  })

  it('ne propose pas « réapparu » à l’ouverture : il naît d’un retour', async () => {
    serveList()
    server.use(http.get(`${API}/package-anomalies/packages`, () => HttpResponse.json(paginated([]))))

    renderWithProviders(<PackageAnomalyListPage />, { membership: withPermissions(MANAGE) })
    await userEvent.click(await screen.findByRole('button', { name: 'Signaler un colis' }))
    const dialog = await screen.findByRole('dialog', { name: 'Signaler un colis' })

    await userEvent.click(within(dialog).getByRole('combobox', { name: /^Type d’anomalie/ }))
    expect(await screen.findByRole('option', { name: 'Introuvable' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Réapparu après régularisation' })).not.toBeInTheDocument()
  })
})
