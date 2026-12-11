import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { PackageAnomalyDetailPage } from './PackageAnomalyDetailPage'
import { ANOMALY_ID, detail, INVESTIGATING, LOCATION_ID, serveDetail } from './packageAnomaliesTestData'

const ALL = ['packages.view_anomalies', 'packages.manage_anomalies', 'packages.regularize_anomalies']

function open() {
  renderWithProviders(<PackageAnomalyDetailPage />, {
    membership: withPermissions(ALL),
    route: `/package-anomalies/${ANOMALY_ID}`,
    routePath: '/package-anomalies/:id',
  })
}

describe('gestes sur une anomalie de colis', () => {
  it('ajoute une note, motif exigé', async () => {
    const sent = serveDetail()

    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter une note' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ajouter une note' })

    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la note' }))
    expect(await within(dialog).findByText('Écrivez la note.')).toBeInTheDocument()

    await userEvent.type(within(dialog).getByLabelText(/^Note/), 'Vu sur la vidéo')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la note' }))

    await waitFor(() => expect(sent).toEqual([{ url: `/api/v1/package-anomalies/${ANOMALY_ID}/notes`, body: { note: 'Vu sur la vidéo', version: 1 } }]))
  })

  it('confirme retrouvé avec un motif, un emplacement et un état', async () => {
    const sent = serveDetail()

    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer retrouvé' }))
    const dialog = await screen.findByRole('dialog', { name: 'Confirmer que le colis est retrouvé' })

    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Retrouvé derrière le rack')
    await userEvent.click(within(dialog).getByRole('combobox', { name: /^Emplacement/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Q-01' }))
    await userEvent.click(within(dialog).getByRole('combobox', { name: /^État constaté/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Endommagé' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer' }))

    await waitFor(() => expect(sent[0]).toEqual({
      url: `/api/v1/package-anomalies/${ANOMALY_ID}/found`,
      body: { reason: 'Retrouvé derrière le rack', stockLocationId: LOCATION_ID, condition: 'damaged', version: 1 },
    }))
  })

  it('régularise après avoir dit que le stock ne change pas avant l’approbation', async () => {
    const sent = serveDetail(detail({
      status: INVESTIGATING, version: 2, availableActions: ['note', 'found', 'regularize'],
      regularizeEffect: { outcome: 'request', refusal: null, articles: [] },
    }))

    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Régulariser' }))
    const dialog = await screen.findByRole('dialog', { name: 'Régulariser cette anomalie' })

    expect(within(dialog).getByText('Le stock comptable ne change pas maintenant : une demande de correction est déposée, le mouvement n’existera qu’une fois approuvée.')).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer la régularisation' }))
    expect(await within(dialog).findByText('Précisez le motif.')).toBeInTheDocument()
    expect(sent).toEqual([])

    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Perdu')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer la régularisation' }))

    await waitFor(() => expect(sent).toEqual([{ url: `/api/v1/package-anomalies/${ANOMALY_ID}/regularize`, body: { reason: 'Perdu', version: 2 } }]))
  })

  it('dit qu’aucun mouvement n’existera sans stock à corriger', async () => {
    serveDetail(detail({
      status: INVESTIGATING,
      availableActions: ['note', 'found', 'regularize'],
      regularizeEffect: { outcome: 'final', refusal: null, articles: [] },
    }))

    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Régulariser' }))
    const dialog = await screen.findByRole('dialog', { name: 'Régulariser cette anomalie' })

    expect(within(dialog).getByText('Aucun stock à corriger pour ce colis : aucun mouvement ne sera créé. La décision est définitive, motivée et auditée ; le colis reste hors du stock opérationnel.')).toBeInTheDocument()
  })

  it('montre le refus du serveur dans le dialogue', async () => {
    serveDetail(detail({ status: INVESTIGATING, availableActions: ['note', 'found', 'regularize'] }))
    server.use(http.post(`${API}/package-anomalies/${ANOMALY_ID}/regularize`, () => HttpResponse.json({ message: 'Une demande de correction est déjà en attente.' }, { status: 409 })))

    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Régulariser' }))
    const dialog = await screen.findByRole('dialog', { name: 'Régulariser cette anomalie' })
    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Perdu')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer la régularisation' }))

    expect(await within(dialog).findByText('Une demande de correction est déjà en attente.')).toBeInTheDocument()
  })
})
