import { screen, within } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { PackageAnomalyDetailPage } from './PackageAnomalyDetailPage'
import { ANOMALY_ID, detail, FOUND, serveDetail } from './packageAnomaliesTestData'

const VIEW = ['packages.view_anomalies']
const ALL = [...VIEW, 'packages.manage_anomalies', 'packages.regularize_anomalies']

function open(permissions: string[] = ALL) {
  renderWithProviders(<PackageAnomalyDetailPage />, {
    membership: withPermissions(permissions),
    route: `/package-anomalies/${ANOMALY_ID}`,
    routePath: '/package-anomalies/:id',
  })
}

describe('détail d’une anomalie de colis', () => {
  it('sépare le stock disponible, l’anomalie et la régularisation', async () => {
    serveDetail(detail({
      regularization: {
        requests: [{
          id: 'q1', status: 'approved', statusLabel: 'Acceptée', isPending: false, articleCode: 'ART-1', description: 'Armoire', locationCode: 'A-01', displayedQuantity: '10.000',
          requestedQuantity: '8.000', reviewedAt: '2026-11-01T11:00:00+00:00', reviewerName: 'Sophie Stock', reviewComment: null, stockMovementId: 'm1', createdAt: '2026-11-01T10:30:00+00:00',
        }],
        movements: [{ id: 'm1', stockAdjustmentRequestId: 'q1', articleCode: 'ART-1', movementType: 'adjustment', quantity: '2.000', direction: 'outbound', locationCode: 'A-01', createdAt: '2026-11-01T11:00:00+00:00' }],
      },
    }))

    open()

    const stock = await screen.findByRole('region', { name: 'Stock disponible' })
    expect(within(stock).getByText('Hors du stock opérationnel du dépôt')).toBeInTheDocument()
    expect(within(stock).getByText('Retenu par l’anomalie')).toBeInTheDocument()
    expect(within(stock).getByText('ART-1')).toBeInTheDocument()
    expect(within(stock).getByText('Compté au solde')).toBeInTheDocument()
    expect(within(stock).getByText('10.000')).toBeInTheDocument()

    const anomaly = screen.getByRole('region', { name: 'Anomalie' })
    expect(within(anomaly).getByText('Introuvable au quai')).toBeInTheDocument()
    expect(within(anomaly).getByText('T-100')).toBeInTheDocument()

    const regularization = screen.getByRole('region', { name: 'Régularisation' })
    expect(within(regularization).getByText('Acceptée')).toBeInTheDocument()
    expect(within(regularization).getByText(/Sortie de 2\.000/)).toBeInTheDocument()
  })

  it('dit qu’un article déjà sorti, ou non suivi, n’a pas de mouvement à attendre', async () => {
    serveDetail(detail({
      stock: {
        operational: { available: true, heldByAnomaly: false, locationCode: 'R-01' },
        lines: [
          { orderLineId: 'ol1', articleCode: 'ART-1', name: 'Armoire', quantity: '2.000', state: 'consumed', stockItemId: 'si1', quantityOnHand: '8.000', reservedQuantity: '0.000', availableQuantity: '8.000', consumedQuantity: '2.000', approvedQuantity: null },
          { orderLineId: 'ol2', articleCode: null, name: 'Colis libre', quantity: '1.000', state: 'untracked', stockItemId: null, quantityOnHand: null, reservedQuantity: null, availableQuantity: null, consumedQuantity: null, approvedQuantity: null },
        ],
      },
    }))

    open()

    const stock = await screen.findByRole('region', { name: 'Stock disponible' })
    expect(within(stock).getByText('Dans le stock opérationnel du dépôt')).toBeInTheDocument()
    expect(within(stock).getByText('Déjà sorti à la confirmation')).toBeInTheDocument()
    expect(within(stock).getByText('Non suivi en stock')).toBeInTheDocument()
  })

  it('montre l’historique, les notes et les retours de tournée', async () => {
    serveDetail()

    open(VIEW)

    const history = await screen.findByRole('region', { name: 'Historique' })
    expect(within(history).getByText('Anomalie ouverte')).toBeInTheDocument()
    expect(within(history).getByText('pris_en_charge')).toBeInTheDocument()
    expect(within(history).getByText('Colis pris en charge')).toBeInTheDocument()
    expect(within(history).getByText('Nadia Agent', { exact: false })).toBeInTheDocument()

    const notes = screen.getByRole('region', { name: 'Enquête' })
    expect(within(notes).getByText('Appel au chauffeur')).toBeInTheDocument()

    const returns = screen.getByRole('region', { name: 'Retours de tournée' })
    expect(within(returns).getByText('Non retrouvé')).toBeInTheDocument()
  })

  it('cache les gestes sans permission', async () => {
    serveDetail(detail({ availableActions: ['note', 'found', 'regularize'] }))

    open(VIEW)

    await screen.findByRole('region', { name: 'Anomalie' })
    expect(screen.queryByRole('button', { name: 'Ajouter une note' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirmer retrouvé' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Régulariser' })).not.toBeInTheDocument()
  })

  it('sépare gérer et régulariser, et ne propose que ce que l’état permet', async () => {
    serveDetail(detail({ availableActions: ['note', 'found', 'regularize'] }))
    const { unmount } = renderWithProviders(<PackageAnomalyDetailPage />, {
      membership: withPermissions([...VIEW, 'packages.manage_anomalies']), route: `/package-anomalies/${ANOMALY_ID}`, routePath: '/package-anomalies/:id',
    })
    expect(await screen.findByRole('button', { name: 'Confirmer retrouvé' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Régulariser' })).not.toBeInTheDocument()
    unmount()

    serveDetail(detail({ availableActions: ['note', 'found'] }))
    open()
    expect(await screen.findByRole('button', { name: 'Régulariser' })).toBeDisabled()
    expect(screen.getByText('La régularisation suppose une enquête en cours, sans demande déjà en attente.')).toBeInTheDocument()
  })

  it('n’offre plus aucun geste sur une anomalie résolue', async () => {
    serveDetail(detail({ status: FOUND, availableActions: [], resolution: 'Retrouvé en rayon', resolvedAt: '2026-11-01T12:00:00+00:00' }))

    open()

    expect(await screen.findByText('Retrouvé en rayon')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajouter une note' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirmer retrouvé' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Régulariser' })).not.toBeInTheDocument()
  })

  it('dit quand l’anomalie ne se charge pas', async () => {
    server.use(http.get(`${API}/package-anomalies/${ANOMALY_ID}`, () => HttpResponse.json({ message: 'Anomalie introuvable.' }, { status: 404 })))

    open()

    expect(await screen.findByText('Anomalie introuvable.')).toBeInTheDocument()
  })
})
