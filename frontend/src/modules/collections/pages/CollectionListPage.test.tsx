import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { CollectionListPage } from './CollectionListPage'
import { COLLECTION_ID, rawCollection, serveList } from './collectionsTestData'

const VIEW = ['collections.view']
const last = (calls: URL[]) => calls[calls.length - 1]
const pick = async (label: RegExp, option: RegExp) => {
  await userEvent.click(screen.getByRole('combobox', { name: label }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

describe('liste des encaissements', () => {
  it('montre la commande, le client, la tournée, les montants, le statut et les badges', async () => {
    serveList()

    renderWithProviders(<CollectionListPage />, { membership: withPermissions(VIEW) })

    const table = await screen.findByRole('table')
    expect(await within(table).findByText('CMD-100')).toBeInTheDocument()
    expect(within(table).getByText('SRV-1')).toBeInTheDocument()
    expect(within(table).getByText('IKEA')).toBeInTheDocument()
    expect(within(table).getByText('T-100')).toBeInTheDocument()
    expect(within(table).getByText('Karim Chauffeur · Transports Sud')).toBeInTheDocument()
    expect(within(table).getAllByText(/120,50/)).toHaveLength(2)
    expect(within(table).getByText(/80,00/)).toBeInTheDocument()
    expect(within(table).getByText('À encaisser')).toBeInTheDocument()
    expect(within(table).getByText('En attente')).toBeInTheDocument()
    expect(within(table).getByText('Écart')).toBeInTheDocument()
    expect(within(table).getByText('Doublon possible')).toBeInTheDocument()
    expect(within(table).getByRole('link', { name: 'Consulter' })).toHaveAttribute('href', `/billing/collections/${COLLECTION_ID}`)
  })

  it('ne dit « Réglé » que si le validé couvre l’attendu, jamais sur un déclaré', async () => {
    serveList([
      rawCollection({ id: 'a', totals: { expected: '50.00', declared: '50.00', validated: '0.00', rejected: '0.00', remaining: '50.00', settled: false }, flags: { pendingReview: true, gap: false, possibleDuplicate: false } }),
      rawCollection({ id: 'b', status: 'settled', totals: { expected: '50.00', declared: '50.00', validated: '50.00', rejected: '0.00', remaining: '0.00', settled: true }, flags: { pendingReview: false, gap: false, possibleDuplicate: false } }),
    ])

    renderWithProviders(<CollectionListPage />, { membership: withPermissions(VIEW) })

    const table = await screen.findByRole('table')
    expect(await within(table).findByText('Réglé')).toBeInTheDocument()
    expect(within(table).getAllByText('À encaisser')).toHaveLength(1)
  })

  it('totalise par devise, sans jamais les additionner', async () => {
    serveList()

    renderWithProviders(<CollectionListPage />, { membership: withPermissions(VIEW) })

    const totals = await screen.findByRole('region', { name: 'Totaux' })
    const eur = await within(totals).findByTestId('totals-EUR')
    expect(eur).toHaveTextContent('220,50')
    expect(eur).toHaveTextContent('100,00')
    expect(within(totals).getByTestId('totals-MAD')).toHaveTextContent('500,00')
    expect(within(totals).getByText('3 encaissements')).toBeInTheDocument()
    expect(within(totals).getByText('1 doublon possible')).toBeInTheDocument()
  })

  it('envoie filtres et bascules à la liste comme au résumé', async () => {
    const { calls, summaryCalls } = serveList()

    renderWithProviders(<CollectionListPage />, { membership: withPermissions(VIEW) })
    await screen.findByText('CMD-100')

    await pick(/^Statut/, /Réglé/)
    await pick(/^Période sur/, /Déclaré le/)
    await userEvent.type(screen.getByLabelText('Du'), '2026-11-01')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Écart' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Doublon possible' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'En attente' }))

    const expected = { status: 'settled', periodField: 'declared_at', from: '2026-11-01', gap: '1', possibleDuplicate: '1', pendingReview: '1' }
    await waitFor(() => expect(Object.fromEntries(last(calls).searchParams)).toMatchObject(expected))
    await waitFor(() => expect(Object.fromEntries(last(summaryCalls).searchParams)).toMatchObject(expected))
    expect(last(summaryCalls).searchParams.has('page')).toBe(false)
  })

  it('filtre par chauffeur quand on peut lire les chauffeurs, et lit l’URL', async () => {
    const { calls } = serveList()
    server.use(http.get(`${API}/drivers`, () => HttpResponse.json(paginated([{ id: 'dr1', name: 'Karim Chauffeur', code: 'KC' }]))))

    renderWithProviders(<CollectionListPage />, { membership: withPermissions([...VIEW, 'drivers.view']), route: '/billing/collections?gap=1&page=2' })

    await waitFor(() => expect(last(calls)?.searchParams.get('gap')).toBe('1'))
    expect(last(calls).searchParams.get('page')).toBe('2')
    expect(screen.getByRole('checkbox', { name: 'Écart' })).toBeChecked()
    expect(screen.queryByRole('combobox', { name: /^Client/ })).not.toBeInTheDocument()

    await pick(/^Chauffeur/, /Karim Chauffeur/)
    await waitFor(() => expect(last(calls).searchParams.get('driverId')).toBe('dr1'))
  })

  it('dit quand il n’y a rien', async () => {
    serveList([])

    renderWithProviders(<CollectionListPage />, { membership: withPermissions(VIEW) })

    expect(await screen.findByText('Aucun encaissement pour ces critères.')).toBeInTheDocument()
  })
})
