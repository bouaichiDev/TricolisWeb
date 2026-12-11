import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import type { AnomalyAction } from '../types/packageAnomaly'
import { PackageAnomalyDetailPage } from './PackageAnomalyDetailPage'
import { ANOMALY_ID, detail, INVESTIGATING, PACKAGE_ID, REGULARIZED, serveDetail } from './packageAnomaliesTestData'

const ALL = ['packages.view_anomalies', 'packages.manage_anomalies', 'packages.regularize_anomalies']

function open(permissions: string[] = ALL) {
  renderWithProviders(<PackageAnomalyDetailPage />, {
    membership: withPermissions(permissions),
    route: `/package-anomalies/${ANOMALY_ID}`,
    routePath: '/package-anomalies/:id',
  })
}

const investigating = { status: INVESTIGATING, availableActions: ['note', 'found', 'regularize'] as AnomalyAction[] }
const article = { orderLineId: 'ol1', stockItemId: 'si1', articleCode: 'ART-1', name: 'Armoire', quantity: '2.000' }

async function openRegularize() {
  await userEvent.click(await screen.findByRole('button', { name: 'Régulariser' }))

  return screen.findByRole('dialog', { name: 'Régulariser cette anomalie' })
}

describe('ce que le geste fera au stock', () => {
  it('dit, article par article, la demande qui partira', async () => {
    serveDetail(detail({
      ...investigating,
      regularizeEffect: { outcome: 'request', refusal: null, articles: [{ ...article, effect: 'request', cause: 'corrects', onHand: '10.000', target: '8.000' }] },
    }))

    open()
    const dialog = await openRegularize()

    expect(within(dialog).getByText('Le stock comptable ne change pas maintenant : une demande de correction est déposée, le mouvement n’existera qu’une fois approuvée.')).toBeInTheDocument()
    expect(within(dialog).getByText('ART-1 : demande de correction de 2.000 (solde 10.000 → 8.000), à approuver.')).toBeInTheDocument()
  })

  it('dit que la décision est finale pour un article suivi déjà corrigé, sans annoncer de demande', async () => {
    serveDetail(detail({
      ...investigating,
      regularizeEffect: { outcome: 'final', refusal: null, articles: [{ ...article, effect: 'final', cause: 'settled', onHand: null, target: null }] },
    }))

    open()
    const dialog = await openRegularize()

    expect(within(dialog).getByText(/Aucun stock à corriger pour ce colis/)).toBeInTheDocument()
    expect(within(dialog).queryByText(/une demande de correction est déposée/)).toBeNull()
    expect(within(dialog).getByText('ART-1 : déjà corrigé pour ce colis, rien de plus ne sortira.')).toBeInTheDocument()
  })

  it('dit le refus avant le geste, et ne propose pas de confirmer', async () => {
    serveDetail(detail({
      ...investigating,
      regularizeEffect: { outcome: 'final', refusal: 'Ce colis a été livré : il ne se régularise pas, confirmez-le retrouvé.', articles: [] },
    }))

    open()
    const dialog = await openRegularize()

    expect(within(dialog).getByText('Ce colis a été livré : il ne se régularise pas, confirmez-le retrouvé.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Confirmer la régularisation' })).toBeDisabled()
  })
})

describe('retrouvé après une correction approuvée', () => {
  it('prévient et dit combien corriger ; rien n’est recrédité d’office', async () => {
    serveDetail(detail({ approvedRegularization: [{ stockItemId: 'si1', articleCode: 'ART-1', description: 'Armoire', quantity: '2.000' }] }))

    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer retrouvé' }))
    const dialog = await screen.findByRole('dialog', { name: 'Confirmer que le colis est retrouvé' })

    expect(within(dialog).getByText('ART-1 : 2.000 à corriger')).toBeInTheDocument()
    expect(within(dialog).getByText(/Confirmer ne recrédite rien/)).toBeInTheDocument()
  })

  it('ne prévient de rien quand rien n’a été retiré', async () => {
    serveDetail(detail())

    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer retrouvé' }))
    const dialog = await screen.findByRole('dialog', { name: 'Confirmer que le colis est retrouvé' })

    expect(within(dialog).queryByText(/Confirmer ne recrédite rien/)).toBeNull()
  })

  it('la fiche dit aussi ce qui a déjà été retiré du solde', async () => {
    serveDetail(detail({
      approvedRegularization: [{ stockItemId: 'si1', articleCode: 'ART-1', description: 'Armoire', quantity: '2.000' }],
      stock: {
        operational: { available: true, heldByAnomaly: false, locationCode: null },
        lines: [{ orderLineId: 'ol1', articleCode: 'ART-1', name: 'Armoire', quantity: '2.000', state: 'tracked', stockItemId: 'si1', quantityOnHand: '8.000', reservedQuantity: '0.000', availableQuantity: '8.000', consumedQuantity: null, approvedQuantity: '2.000' }],
      },
    }))

    open()
    const stock = await screen.findByRole('region', { name: 'Stock disponible' })

    expect(within(stock).getByText('Déjà retiré du solde : 2.000')).toBeInTheDocument()
    expect(within(stock).getByText(/Le retour du colis ne le recrédite pas/)).toBeInTheDocument()
  })
})

describe('le colis régularisé revient', () => {
  it('ouvre « réapparu » depuis la fiche et mène à la nouvelle anomalie', async () => {
    const sent = serveDetail(detail({ status: REGULARIZED, availableActions: ['reappear'] }))
    server.use(http.post(`${API}/package-anomalies`, async ({ request }) => {
      sent.push({ url: new URL(request.url).pathname, body: await request.json() })

      return HttpResponse.json({ data: detail({ id: 'NEXT', status: INVESTIGATING }), meta: [] }, { status: 201 })
    }))

    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Signaler sa réapparition' }))
    const dialog = await screen.findByRole('dialog', { name: 'Le colis régularisé est revenu' })
    expect(within(dialog).getByText(/Le stock comptable ne change pas/)).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Ouvrir l’anomalie « réapparu »' }))
    expect(await within(dialog).findByText('Précisez le motif.')).toBeInTheDocument()
    expect(sent).toEqual([])

    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Retrouvé en rayon')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ouvrir l’anomalie « réapparu »' }))

    await waitFor(() => expect(sent).toEqual([{ url: '/api/v1/package-anomalies', body: { packageId: PACKAGE_ID, type: 'reappeared', reason: 'Retrouvé en rayon' } }]))
  })

  it('ne le propose ni sans la permission, ni si le serveur ne le permet pas', async () => {
    serveDetail(detail({ status: REGULARIZED, availableActions: ['reappear'] }))
    open(['packages.view_anomalies'])
    await screen.findByRole('region', { name: 'Stock disponible' })
    expect(screen.queryByRole('button', { name: 'Signaler sa réapparition' })).toBeNull()
  })
})

describe('une version périmée', () => {
  it('relit l’anomalie après un 409 : le geste suivant part avec la version à jour', async () => {
    const sent: unknown[] = []
    let version = 2
    serveDetail(detail({ ...investigating, version: 2 }))
    server.use(
      http.get(`${API}/package-anomalies/${ANOMALY_ID}`, () => HttpResponse.json({ data: detail({ ...investigating, version, reason: `Lue en version ${version}` }), meta: [] })),
      http.post(`${API}/package-anomalies/${ANOMALY_ID}/regularize`, async ({ request }) => {
        sent.push(await request.json())
        if (sent.length === 1) {
          version = 3

          return HttpResponse.json({ message: 'Cette anomalie a changé entre-temps : relisez-la avant de décider.' }, { status: 409 })
        }

        return HttpResponse.json({ data: detail({ ...investigating, version: 4 }), meta: [] })
      }),
    )

    open()
    const dialog = await openRegularize()
    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Perdu')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer la régularisation' }))
    expect(await within(dialog).findByText('Cette anomalie a changé entre-temps : relisez-la avant de décider.')).toBeInTheDocument()

    // Relue sans qu'on ait rien demandé : c'est elle que le geste suivant cite.
    expect(await screen.findByText('Lue en version 3')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer la régularisation' }))

    await waitFor(() => expect(sent).toEqual([{ reason: 'Perdu', version: 2 }, { reason: 'Perdu', version: 3 }]))
  })
})
