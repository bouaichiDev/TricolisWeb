import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { DriverTimesPage } from './DriverTimesPage'
import { DRIVER_ID, serveTimes } from './driverTimesTestData'

const CORRECT = ['drivers.view', 'drivers.correct_activities']

describe('ajouter une activité oubliée', () => {
  const posts: unknown[] = []
  const open = async () => {
    renderWithProviders(<DriverTimesPage />, { membership: withPermissions(CORRECT) })
    await screen.findByText('Ali Ben Salah')
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter une activité' }))
    return screen.findByRole('dialog', { name: /Ajouter/ })
  }
  const choose = async (dialog: HTMLElement, label: RegExp, option: RegExp) => {
    await userEvent.click(within(dialog).getByRole('combobox', { name: label }))
    await userEvent.click(await screen.findByRole('option', { name: option }))
  }

  it('exige chauffeur, type, début et motif', async () => {
    serveTimes()
    const dialog = await open()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Ajouter' }))

    expect(await within(dialog).findByText('Précisez le motif de la correction.')).toBeInTheDocument()
    expect(within(dialog).getAllByText('Ce champ est obligatoire.')).toHaveLength(3)
  })

  it('crée l’activité sur le chauffeur choisi, et affiche le refus du serveur', async () => {
    serveTimes()
    posts.length = 0
    server.use(http.post(`${API}/drivers/${DRIVER_ID}/activities`, async ({ request }) => {
      posts.push(await request.json())
      return HttpResponse.json({ message: 'Cette période recouvre une activité.', errors: { startedAt: ['Cette période recouvre une activité.'] } }, { status: 422 })
    }))
    const dialog = await open()

    await choose(dialog, /Chauffeur/, /Ali Ben Salah/)
    await choose(dialog, /^Type/, /Pause/)
    fireEvent.change(within(dialog).getByLabelText(/^Début/), { target: { value: '2026-10-30T09:00' } })
    fireEvent.change(within(dialog).getByLabelText(/^Fin/), { target: { value: '2026-10-30T09:45' } })
    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Pause non déclarée')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ajouter' }))

    expect(await within(dialog).findByText('Cette période recouvre une activité.')).toBeInTheDocument()
    expect(posts[0]).toEqual({
      type: 'break',
      startedAt: new Date('2026-10-30T09:00').toISOString(),
      endedAt: new Date('2026-10-30T09:45').toISOString(),
      reason: 'Pause non déclarée',
    })
  })
})
