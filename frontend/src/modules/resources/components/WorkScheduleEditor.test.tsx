import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { WorkScheduleEditor } from './WorkScheduleEditor'

const RESOURCE_ID = '01JQZ0000000000000DRIV01'
const URL = `${API}/resources/driver/${RESOURCE_ID}/work-schedule`

function render(permissions = ['resources.availability.manage'], reply?: () => Response) {
  const sent: unknown[] = []

  server.use(
    http.get(URL, () => HttpResponse.json({ data: [], meta: [] })),
    http.put(URL, async ({ request }) => {
      sent.push(await request.json())

      return reply?.() ?? HttpResponse.json({ data: [], meta: [] })
    }),
  )
  renderWithProviders(<WorkScheduleEditor resourceType="driver" resourceId={RESOURCE_ID} />, {
    membership: withPermissions(permissions),
  })

  return sent
}

const add = async (day: string) => userEvent.click(await screen.findByRole('button', { name: `Ajouter une plage le ${day}` }))
const setTime = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('horaires de travail', () => {
  it('envoie deux plages le lundi', async () => {
    const sent = render()

    await add('lundi')
    await add('lundi')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({
      validFrom: null,
      validTo: null,
      slots: [
        { weekday: 1, startsAt: '08:00', endsAt: '12:00' },
        { weekday: 1, startsAt: '13:00', endsAt: '17:00' },
      ],
    })
  })

  it('refuse à l’écran deux plages qui se chevauchent, sans appeler le serveur', async () => {
    const sent = render()

    await add('lundi')
    await add('lundi')
    setTime('Début, lundi, plage 2', '11:00')

    expect(await screen.findByRole('alert')).toHaveTextContent('Les plages du lundi se chevauchent.')
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
    expect(sent).toHaveLength(0)
  })

  it('accepte des bornes qui se touchent', async () => {
    render()

    await add('lundi')
    await add('lundi')
    setTime('Début, lundi, plage 2', '12:00')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeEnabled()
  })

  it('compte la fin d’une plage de nuit sur le jour suivant', async () => {
    render()

    await add('dimanche')
    setTime('Début, dimanche, plage 1', '22:00')
    setTime('Fin, dimanche, plage 1', '06:00')
    await add('lundi')
    setTime('Début, lundi, plage 1', '05:00')

    expect(await screen.findByRole('alert')).toHaveTextContent('Les plages du lundi se chevauchent.')
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
  })

  it('affiche le refus du serveur sur les plages', async () => {
    render(['resources.availability.manage'], () =>
      HttpResponse.json(
        { message: 'Invalid', errors: { slots: ['Cette période en chevauche une autre.'] } },
        { status: 422 },
      ),
    )

    await add('mardi')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Cette période en chevauche une autre.')
  })

  it('ne propose pas de modifier sans la permission de gestion', async () => {
    render(['resources.availability.view'])

    expect(await screen.findByText('Horaires de travail')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ajouter une plage/ })).not.toBeInTheDocument()
  })
})
