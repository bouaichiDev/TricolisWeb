import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { ORDER_ID, rawCollection, SERVICE_ID } from '../pages/collectionsTestData'
import { OrderServiceCollection } from './OrderServiceCollection'

const OTHER_SERVICE = '01JQZ0000000000000OSRV02'

function serve(rows = [rawCollection()]) {
  const calls: URL[] = []
  const sent: Array<{ url: string; body: unknown }> = []
  server.use(
    http.get(`${API}/collections`, ({ request }) => {
      calls.push(new URL(request.url))

      return HttpResponse.json(paginated(rows))
    }),
    http.post(`${API}/order-services/:id/collection`, async ({ request }) => {
      sent.push({ url: new URL(request.url).pathname, body: await request.json() })

      return HttpResponse.json({ data: rawCollection(), meta: [] }, { status: 201 })
    }),
  )

  return { calls, sent }
}

function mount(permissions: string[]) {
  return renderWithProviders(
    <>
      <OrderServiceCollection orderId={ORDER_ID} orderServiceId={SERVICE_ID} currencyCode="EUR" />
      <OrderServiceCollection orderId={ORDER_ID} orderServiceId={OTHER_SERVICE} currencyCode="EUR" />
    </>,
    { membership: withPermissions(permissions) },
  )
}

describe('encaissement d’un service de commande', () => {
  it('n’existe pas sans collections.view, et ne demande rien', () => {
    mount(['orders.view'])

    expect(screen.queryByRole('region', { name: 'Encaissement' })).not.toBeInTheDocument()
  })

  it('lit les encaissements de la commande une fois, et montre l’attendu de chaque service', async () => {
    const { calls } = serve()

    mount(['collections.view'])

    const [first, second] = await screen.findAllByRole('region', { name: 'Encaissement' })
    expect(await within(first).findByText(/Attendu : 120,50/)).toBeInTheDocument()
    expect(within(first).getByText('À encaisser')).toBeInTheDocument()
    expect(await within(second).findByText('Aucun encaissement attendu.')).toBeInTheDocument()
    expect(calls).toHaveLength(1)
    expect(Object.fromEntries(calls[0].searchParams)).toMatchObject({ orderId: ORDER_ID, perPage: '100' })
    expect(screen.queryByRole('button', { name: /encaissement$/ })).not.toBeInTheDocument()
  })

  it('crée l’attendu : montant positif à deux décimales, devise de la commande', async () => {
    const { sent } = serve()

    mount(['collections.view', 'collections.manage'])

    const second = (await screen.findAllByRole('region', { name: 'Encaissement' }))[1]
    await userEvent.click(await within(second).findByRole('button', { name: 'Définir l’encaissement' }))
    const dialog = await screen.findByRole('dialog', { name: 'Créer l’encaissement attendu' })
    expect(within(dialog).getByText('EUR')).toBeInTheDocument()

    const amount = within(dialog).getByLabelText(/^Attendu/)
    await userEvent.type(amount, '12.345')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))
    expect(await within(dialog).findByText('Montant attendu : nombre à deux décimales au plus.')).toBeInTheDocument()

    await userEvent.clear(amount)
    await userEvent.type(amount, '0')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))
    expect(await within(dialog).findByText('Le montant doit être supérieur à zéro.')).toBeInTheDocument()
    expect(sent).toEqual([])

    await userEvent.clear(amount)
    await userEvent.type(amount, '120,5')
    await userEvent.type(within(dialog).getByLabelText(/^Bénéficiaire/), 'Tricolis')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(sent).toEqual([{ url: `/api/v1/order-services/${OTHER_SERVICE}/collection`, body: { expectedAmount: '120.50', beneficiary: 'Tricolis', reference: null } }]))
  })

  it('modifie l’attendu existant et montre le refus du serveur', async () => {
    serve()
    server.use(http.post(`${API}/order-services/:id/collection`, () => HttpResponse.json({ message: 'L’attendu ne peut pas passer sous le déjà déclaré.' }, { status: 409 })))

    mount(['collections.view', 'collections.manage'])

    const first = (await screen.findAllByRole('region', { name: 'Encaissement' }))[0]
    await userEvent.click(await within(first).findByRole('button', { name: 'Modifier l’encaissement' }))
    const dialog = await screen.findByRole('dialog', { name: 'Modifier l’encaissement attendu' })
    expect(within(dialog).getByLabelText(/^Attendu/)).toHaveValue('120.50')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))
    expect(await within(dialog).findByText('L’attendu ne peut pas passer sous le déjà déclaré.')).toBeInTheDocument()
  })
})
