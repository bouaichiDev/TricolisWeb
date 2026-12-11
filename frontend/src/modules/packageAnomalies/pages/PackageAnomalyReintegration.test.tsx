import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { PackageAnomalyDetailPage } from './PackageAnomalyDetailPage'
import { ANOMALY_ID, detail, FOUND, LOCATION_ID, serveDetail } from './packageAnomaliesTestData'

const article = { stockItemId: 'si1', articleCode: 'ART-1', description: 'Armoire', quantity: '2.000' }
const available = {
  status: FOUND,
  availableActions: ['reintegrate' as const],
  reintegration: { state: 'available' as const, articles: [article], done: [] },
}

function open(permissions: string[] = ['packages.view_anomalies', 'packages.reintegrate_anomalies']) {
  renderWithProviders(<PackageAnomalyDetailPage />, {
    membership: withPermissions(permissions),
    route: `/package-anomalies/${ANOMALY_ID}`,
    routePath: '/package-anomalies/:id',
  })
}

function serveLocations() {
  server.use(http.get(`${API}/package-anomalies/${ANOMALY_ID}/locations`, () => HttpResponse.json({ data: [{ id: LOCATION_ID, code: 'A-01' }], meta: {} })))
}

describe('réintégrer un colis retrouvé après régularisation', () => {
  it('dit que la commande confirmée tient lieu de sortie, et ne propose rien', async () => {
    serveDetail(detail({ status: FOUND, availableActions: [], reintegration: { state: 'covered', articles: [article], done: [] } }))
    open()

    expect(await screen.findByText(/La commande a été confirmée depuis cette correction/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Réintégrer au stock' })).toBeNull()
  })

  it('montre « retrouvé au dépôt, à décider » à côté du statut, et laisse la décision au responsable', async () => {
    serveDetail(detail({ foundAtDepot: true }))
    open(['packages.view_anomalies', 'packages.manage_anomalies'])

    expect(await screen.findByText('Retrouvé au dépôt, à décider')).toBeInTheDocument()
    expect(screen.getByText('Ouverte')).toBeInTheDocument()
  })

  it('dit l’état et propose le geste à qui en a la permission', async () => {
    serveDetail(detail(available))
    open()

    expect(await screen.findByText('Le colis est retrouvé : ce que la correction a retiré peut rentrer au stock.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Réintégrer au stock' })).toBeEnabled()
    expect(screen.getAllByText('ART-1 : 2.000 retiré par une correction approuvée')).not.toHaveLength(0)
  })

  it('ne propose rien sans la permission', async () => {
    serveDetail(detail(available))
    open(['packages.view_anomalies', 'packages.manage_anomalies'])

    expect(await screen.findByText('Le colis est retrouvé : ce que la correction a retiré peut rentrer au stock.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Réintégrer au stock' })).toBeNull()
  })

  it('dit pourquoi on attend, tant que le colis n’est pas confirmé retrouvé', async () => {
    serveDetail(detail({ ...available, availableActions: [], reintegration: { state: 'waiting', articles: [article], done: [] } }))
    open()

    expect(await screen.findByText('Du stock a été retiré, mais le colis n’est pas encore confirmé retrouvé : la réintégration attend.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Réintégrer au stock' })).toBeNull()
  })

  it('montre ce qui a déjà été réintégré, sans proposer de recommencer', async () => {
    serveDetail(detail({
      status: FOUND, availableActions: [],
      reintegration: { state: 'done', articles: [], done: [{ id: 'r1', articleCode: 'ART-1', quantity: '2.000', locationCode: 'A-01', stockMovementId: 'm1', reason: 'Retrouvé au quai', authorName: 'Marc Responsable', createdAt: '2026-11-02T09:00:00+00:00' }] },
    }))
    open()

    expect(await screen.findByText('Tout ce qui avait été retiré est revenu au stock.')).toBeInTheDocument()
    expect(screen.getByText('ART-1 : 2.000 réintégré à A-01')).toBeInTheDocument()
    expect(screen.getByText('Retrouvé au quai')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Réintégrer au stock' })).toBeNull()
  })

  it('n’affiche pas la section sans rien à réintégrer', async () => {
    serveDetail(detail({ status: FOUND, availableActions: [], reintegration: { state: 'none', articles: [], done: [] } }))
    open()

    await screen.findByText('Stock disponible')
    expect(screen.queryByText('Réintégration au stock')).toBeNull()
  })

  it('exige motif et emplacement, puis envoie la version lue', async () => {
    serveDetail(detail(available))
    serveLocations()
    let body: unknown = null
    server.use(http.post(`${API}/package-anomalies/${ANOMALY_ID}/reintegrate`, async ({ request }) => {
      body = await request.json()

      return HttpResponse.json({ data: detail({ status: FOUND, availableActions: [], reintegration: { state: 'done', articles: [], done: [] } }), meta: {} })
    }))
    open()

    await userEvent.click(await screen.findByRole('button', { name: 'Réintégrer au stock' }))
    const dialog = await screen.findByRole('dialog', { name: 'Réintégrer le colis au stock' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le mouvement d’entrée' }))

    expect(await within(dialog).findByText('Précisez le motif.')).toBeInTheDocument()
    expect(body).toBeNull()

    await userEvent.type(within(dialog).getByRole('textbox', { name: /Motif/ }), 'Retrouvé au quai')
    await userEvent.click(within(dialog).getByRole('combobox', { name: /Emplacement/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'A-01' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le mouvement d’entrée' }))

    await waitFor(() => expect(body).toEqual({ reason: 'Retrouvé au quai', stockLocationId: LOCATION_ID, version: 1 }))
  })

  it('montre le refus du serveur, sans fermer le dialogue', async () => {
    serveDetail(detail(available))
    serveLocations()
    server.use(http.post(`${API}/package-anomalies/${ANOMALY_ID}/reintegrate`, () => HttpResponse.json({ message: 'Cette correction a déjà été réintégrée.' }, { status: 409 })))
    open()

    await userEvent.click(await screen.findByRole('button', { name: 'Réintégrer au stock' }))
    const dialog = await screen.findByRole('dialog', { name: 'Réintégrer le colis au stock' })
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Motif/ }), 'Retrouvé')
    await userEvent.click(within(dialog).getByRole('combobox', { name: /Emplacement/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'A-01' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le mouvement d’entrée' }))

    expect(await within(dialog).findByText('Cette correction a déjà été réintégrée.')).toBeInTheDocument()
  })
})
