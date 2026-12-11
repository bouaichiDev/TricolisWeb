import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { DriverTimesPage } from './DriverTimesPage'
import { ACTIVITY_ID, DRIVER_ID, row, serveTimes } from './driverTimesTestData'

const CORRECT = ['drivers.view', 'drivers.correct_activities']

async function openDetails(permissions: string[] = CORRECT) {
  renderWithProviders(<DriverTimesPage />, { membership: withPermissions(permissions) })
  await screen.findByText('Ali Ben Salah')
  await userEvent.click(screen.getByRole('button', { name: 'Consulter' }))
  return screen.findByRole('dialog')
}

async function openCorrection() {
  await openDetails()
  await userEvent.click(await screen.findByRole('button', { name: 'Corriger les heures' }))
  return screen.findByRole('dialog', { name: /Corriger/ })
}

describe('détail d’une activité', () => {
  it('montre l’appareil et l’officiel, la source, le résumé du jour et l’historique', async () => {
    serveTimes()
    const sheet = await openDetails()

    expect(within(sheet).getByText('Heure de l’appareil')).toBeInTheDocument()
    expect(within(sheet).getByText('Pause ouverte depuis un jour précédent : un responsable peut corriger l’heure.')).toBeInTheDocument()

    // Le résumé : pauses courtes à part, conduite et autres déduits.
    expect(await within(sheet).findByText('1 h 20')).toBeInTheDocument()
    expect(within(sheet).getByText('8 h')).toBeInTheDocument()
    expect(within(sheet).getByText('35 min')).toBeInTheDocument()
    expect(within(sheet).getByText('25 min')).toBeInTheDocument()
    expect(within(sheet).getByText('30 min')).toBeInTheDocument()
    expect(within(sheet).getByText('5 h 45')).toBeInTheDocument()

    // L'historique : auteur, motif, valeurs avant et après.
    expect(await within(sheet).findByText('Nadia Responsable')).toBeInTheDocument()
    expect(within(sheet).getByText('Fin de pause oubliée')).toBeInTheDocument()
    const change = within(sheet).getByText('Fin officielle').closest('li') as HTMLElement
    expect(within(change).getByText('—')).toBeInTheDocument()
    expect(within(change).getByText(/30\/10\/2026/)).toBeInTheDocument()
  })

  it('prend le résumé du jour de service qui contient l’activité, pas celui du calendrier', async () => {
    const calls: URL[] = []
    serveTimes([row({ day: '2026-10-31' })])
    server.use(http.get(`${API}/drivers/${DRIVER_ID}/activities`, ({ request }) => {
      calls.push(new URL(request.url))
      return HttpResponse.json({
        data: {
          activities: [],
          days: [
            { date: '2026-10-30', minutes: { work: 480, break: 80, waiting: 0 }, serviceMinutes: 0, drivingAndOtherMinutes: 400, openActivities: 0, shortBreakMinutes: 0, anomalyCount: 1, activityIds: [ACTIVITY_ID], breakRule: { afterMinutes: 240, durationMinutes: 45, workedWithoutBreakMinutes: 0, due: false, shortBreakMinutes: 0 } },
            { date: '2026-10-31', minutes: { work: 60, break: 0, waiting: 0 }, serviceMinutes: 0, drivingAndOtherMinutes: 60, openActivities: 0, shortBreakMinutes: 0, anomalyCount: 0, activityIds: [], breakRule: { afterMinutes: 240, durationMinutes: 45, workedWithoutBreakMinutes: 60, due: false, shortBreakMinutes: 0 } },
          ],
        },
        meta: [],
      })
    }))

    const sheet = await openDetails()

    expect(await within(sheet).findByText('6 h 40')).toBeInTheDocument()
    expect(Object.fromEntries(calls[0].searchParams)).toEqual({ from: '2026-10-30', to: '2026-10-31' })
  })

  it('un échec du résumé ou de l’historique se dit, sans fermer le panneau', async () => {
    serveTimes()
    server.use(
      http.get(`${API}/drivers/${DRIVER_ID}/activities`, () => HttpResponse.json({ message: 'Résumé indisponible.' }, { status: 500 })),
      http.get(`${API}/driver-activities/${ACTIVITY_ID}/history`, () => HttpResponse.json({ message: 'Historique indisponible.' }, { status: 500 })),
    )

    const sheet = await openDetails()

    expect(await within(sheet).findByText('Résumé indisponible.')).toBeInTheDocument()
    expect(await within(sheet).findByText('Historique indisponible.')).toBeInTheDocument()
  })
})

describe('corriger une activité', () => {
  const patches: unknown[] = []
  const servePatch = (response: () => Response) => {
    patches.length = 0
    server.use(http.patch(`${API}/driver-activities/${ACTIVITY_ID}`, async ({ request }) => {
      patches.push(await request.json())
      return response()
    }))
  }

  it('exige un motif : rien ne part sans lui', async () => {
    serveTimes()
    servePatch(() => HttpResponse.json({ data: row() }))
    const dialog = await openCorrection()

    fireEvent.change(within(dialog).getByLabelText(/^Fin/), { target: { value: '2026-10-30T10:00' } })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la correction' }))

    expect(await within(dialog).findByText('Précisez le motif de la correction.')).toBeInTheDocument()
    expect(patches).toEqual([])
  })

  it('refuse une fin avant le début sans appeler le serveur', async () => {
    serveTimes()
    servePatch(() => HttpResponse.json({ data: row() }))
    const dialog = await openCorrection()

    fireEvent.change(within(dialog).getByLabelText(/^Début/), { target: { value: '2026-10-30T10:00' } })
    fireEvent.change(within(dialog).getByLabelText(/^Fin/), { target: { value: '2026-10-30T09:00' } })
    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Erreur')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la correction' }))

    expect(await within(dialog).findByText('La fin doit suivre le début.')).toBeInTheDocument()
    expect(patches).toEqual([])
  })

  it('envoie les heures et le motif, puis met le panneau à jour : l’anomalie disparaît', async () => {
    serveTimes()
    servePatch(() => HttpResponse.json({ data: row({ anomaly: null, source: 'backoffice', timeSource: 'backoffice', corrected: true, correctionReason: 'Fin de pause oubliée', officialEnd: '2026-10-30T10:00:00+00:00', durationMinutes: 60 }) }))
    const dialog = await openCorrection()

    fireEvent.change(within(dialog).getByLabelText(/^Fin/), { target: { value: '2026-10-30T10:00' } })
    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Fin de pause oubliée')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la correction' }))

    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0]).toEqual({
      startedAt: new Date('2026-10-30T09:00:00+00:00').toISOString(),
      endedAt: new Date('2026-10-30T10:00').toISOString(),
      reason: 'Fin de pause oubliée',
    })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Corriger/ })).toBeNull())
    expect(screen.queryByText('Pause ouverte depuis un jour précédent : un responsable peut corriger l’heure.')).toBeNull()
    expect(screen.getByText('Corrigée au back-office')).toBeInTheDocument()
  })

  it('pose le refus du serveur sur le champ, et un refus général au-dessus', async () => {
    serveTimes()
    servePatch(() => HttpResponse.json({ message: 'Cette période recouvre une activité.', errors: { startedAt: ['Cette période recouvre une activité.'] } }, { status: 422 }))
    const dialog = await openCorrection()

    await userEvent.type(within(dialog).getByLabelText(/^Motif/), 'Chevauchement')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la correction' }))

    expect(await within(dialog).findByText('Cette période recouvre une activité.')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: /Corriger/ })).toBeInTheDocument()

    servePatch(() => HttpResponse.json({ message: 'Action non autorisée.' }, { status: 403 }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la correction' }))

    expect(await within(dialog).findByText('Action non autorisée.')).toBeInTheDocument()
  })
})
