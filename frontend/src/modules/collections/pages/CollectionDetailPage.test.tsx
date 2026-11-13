import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { CollectionDetailPage } from './CollectionDetailPage'
import { COLLECTION_ID, DECLARATION_ID, ORDER_ID, rawCollection, rawDeclaration, serveDetail } from './collectionsTestData'

const VIEW = ['collections.view']
const VALIDATE = [...VIEW, 'collections.validate']

function open(permissions: string[] = VALIDATE) {
  renderWithProviders(<CollectionDetailPage />, {
    membership: withPermissions(permissions),
    route: `/billing/collections/${COLLECTION_ID}`,
    routePath: '/billing/collections/:id',
  })
}

describe('détail d’un encaissement', () => {
  it('montre les montants, le lien vers la commande et les déclarations', async () => {
    serveDetail()

    open(VIEW)

    const amounts = await screen.findByRole('region', { name: 'Montants' })
    expect(within(amounts).getByRole('link', { name: 'CMD-100' })).toHaveAttribute('href', `/orders/${ORDER_ID}`)
    expect(within(amounts).getByText('Tricolis')).toBeInTheDocument()
    expect(within(amounts).getByText('À encaisser')).toBeInTheDocument()

    const declarations = screen.getByRole('region', { name: 'Déclarations' })
    expect(within(declarations).getByText('Espèces')).toBeInTheDocument()
    expect(within(declarations).getByText('REC-7')).toBeInTheDocument()
    expect(within(declarations).getByText('Karim Chauffeur')).toBeInTheDocument()
    expect(within(declarations).getByText('Déclarée')).toBeInTheDocument()
    expect(within(declarations).getByText('Doublon possible')).toBeInTheDocument()
    expect(within(declarations).getByRole('button', { name: 'Agrandir recu.jpg' })).toBeInTheDocument()
    expect(within(declarations).getByRole('button', { name: 'bordereau.pdf' })).toBeInTheDocument()
    expect(await within(declarations).findByRole('img', { name: 'recu.jpg' })).toHaveAttribute('src', 'blob:document')
  })

  it('montre qui a validé ou refusé, et pourquoi', async () => {
    serveDetail(rawCollection({
      declarations: [
        rawDeclaration({ id: 'd-ok', status: 'validated', validatedByName: 'Sophie Bureau', validatedAt: '2026-11-01T12:00:00+00:00', possibleDuplicate: false, documents: [] }),
        rawDeclaration({ id: 'd-ko', status: 'rejected', rejectedByName: 'Marc Bureau', rejectedAt: '2026-11-01T12:00:00+00:00', rejectionReason: 'Reçu illisible', possibleDuplicate: false, documents: [] }),
      ],
    }))

    open()

    const declarations = await screen.findByRole('region', { name: 'Déclarations' })
    expect(within(declarations).getByText(/Validée par Sophie Bureau/)).toBeInTheDocument()
    expect(within(declarations).getByText(/Refusée par Marc Bureau/)).toBeInTheDocument()
    expect(within(declarations).getByText('Reçu illisible')).toBeInTheDocument()
    expect(within(declarations).queryByRole('button', { name: 'Valider' })).not.toBeInTheDocument()
  })

  it('cache valider, refuser et modifier sans permission', async () => {
    serveDetail()

    open(VIEW)

    await screen.findByRole('region', { name: 'Déclarations' })
    expect(screen.queryByRole('button', { name: 'Valider' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Refuser' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modifier l’attendu' })).not.toBeInTheDocument()
  })

  it('valide après confirmation', async () => {
    const sent = serveDetail()

    open()

    await userEvent.click(await screen.findByRole('button', { name: 'Valider' }))
    const dialog = await screen.findByRole('dialog', { name: 'Valider la déclaration' })
    expect(sent).toEqual([])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider' }))

    await waitFor(() => expect(sent).toEqual([{ url: `/api/v1/collection-declarations/${DECLARATION_ID}/validate`, body: null }]))
    expect(await screen.findByText('Déclaration validée.')).toBeInTheDocument()
  })

  it('montre le message du serveur sur un 409', async () => {
    serveDetail()
    server.use(http.post(`${API}/collection-declarations/:id/validate`, () => HttpResponse.json({ message: 'Déclaration déjà traitée.' }, { status: 409 })))

    open()

    await userEvent.click(await screen.findByRole('button', { name: 'Valider' }))
    const dialog = await screen.findByRole('dialog', { name: 'Valider la déclaration' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider' }))

    expect(await within(dialog).findByText('Déclaration déjà traitée.')).toBeInTheDocument()
  })

  it('refuse seulement avec une justification', async () => {
    const sent = serveDetail()

    open()

    await userEvent.click(await screen.findByRole('button', { name: 'Refuser' }))
    const dialog = await screen.findByRole('dialog', { name: 'Refuser la déclaration' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Refuser' }))
    expect(await within(dialog).findByText('Au moins 3 caractères.')).toBeInTheDocument()

    await userEvent.type(within(dialog).getByLabelText(/^Justification/), 'ok')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Refuser' }))
    expect(await within(dialog).findByText('Au moins 3 caractères.')).toBeInTheDocument()
    expect(sent).toEqual([])

    await userEvent.type(within(dialog).getByLabelText(/^Justification/), ' — reçu absent')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Refuser' }))

    await waitFor(() => expect(sent).toEqual([{ url: `/api/v1/collection-declarations/${DECLARATION_ID}/reject`, body: { reason: 'ok — reçu absent' } }]))
  })

  it('raconte l’historique en français, code brut pour une action inconnue', async () => {
    serveDetail()

    open(VIEW)

    const history = await screen.findByRole('region', { name: 'Historique' })
    expect(await within(history).findByText('Encaissement créé')).toBeInTheDocument()
    expect(within(history).getByText('Montant attendu modifié')).toBeInTheDocument()
    expect(within(history).getByText('Attendu : 100.00 → 120.50')).toBeInTheDocument()
    expect(within(history).getByText('Déclaration du chauffeur')).toBeInTheDocument()
    expect(within(history).getByText('Statut : Déclarée')).toBeInTheDocument()
    expect(within(history).getByText('collection.mystery')).toBeInTheDocument()
    expect(within(history).getAllByText(/Sophie Bureau/)).toHaveLength(2)
  })

  it('dit quand l’encaissement ne se charge pas', async () => {
    server.use(
      http.get(`${API}/collections/settings`, () => HttpResponse.json({ data: { methods: [], statuses: [], declarationStatuses: [], duplicateWindowMinutes: 10 }, meta: [] })),
      http.get(`${API}/collections/${COLLECTION_ID}`, () => HttpResponse.json({ message: 'Encaissement introuvable.' }, { status: 404 })),
      http.get(`${API}/collections/${COLLECTION_ID}/history`, () => HttpResponse.json({ data: [], meta: [] })),
    )

    open()

    expect(await screen.findByText('Encaissement introuvable.')).toBeInTheDocument()
  })
})
