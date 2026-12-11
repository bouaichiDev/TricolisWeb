import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { DriverTimesPage } from './DriverTimesPage'
import { DRIVER_ID, PROVIDER_ID, references, row, serveTimes, TOUR_ID } from './driverTimesTestData'

const ALL = ['drivers.view', 'providers.view', 'tours.view']
const lastCall = (calls: URL[]) => calls[calls.length - 1]
const pick = async (label: RegExp, option: RegExp) => {
  await userEvent.click(screen.getByRole('combobox', { name: label }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

describe('écran des temps des chauffeurs', () => {
  it('dit qu’une liste de filtres est tronquée, au lieu de la laisser croire complète', async () => {
    serveTimes([row()])
    server.use(http.get(`${API}/drivers`, () => HttpResponse.json(paginated([{ id: DRIVER_ID, code: 'DRV-01', name: 'Ali Ben Salah', providerId: PROVIDER_ID }], { total: 240 }))))

    renderWithProviders(<DriverTimesPage />, { membership: withPermissions(ALL) })

    expect(await screen.findByText('Chauffeur : seuls 1 sur 240 sont proposés. Affinez le fournisseur ou la période.')).toBeInTheDocument()
    expect(screen.queryByText(/^Fournisseur : seuls/)).toBeNull()
  })

  it('montre les lignes, leur anomalie et la note sur la règle provisoire', async () => {
    serveTimes([
      row(),
      row({ id: 'a2', anomaly: 'long_break', officialEnd: '2026-10-30T13:00:00+00:00', durationMinutes: 240 }),
      row({ id: 'a3', anomaly: null, type: 'waiting', tourNumber: null, providerName: null }),
    ])

    renderWithProviders(<DriverTimesPage />, { membership: withPermissions(ALL) })

    const table = await screen.findByRole('table')
    expect(await within(table).findAllByText('Ali Ben Salah')).toHaveLength(3)
    expect(within(table).getByText('Ouverte la nuit')).toBeInTheDocument()
    expect(within(table).getByText('Pause longue')).toBeInTheDocument()
    expect(within(table).getAllByText('T-100')).toHaveLength(2)
    expect(within(table).getAllByText('Transports Atlas')).toHaveLength(2)
    expect(await within(table).findByText('Attente')).toBeInTheDocument()
    expect(within(table).getByText('4 h')).toBeInTheDocument()
    expect(screen.getByText('Règle opérationnelle provisoire, paramétrable : elle ne vaut pas validation de conformité légale.')).toBeInTheDocument()
  })

  it('demande une période par défaut, et lit les filtres de l’URL', async () => {
    const calls = serveTimes()

    const { unmount } = renderWithProviders(<DriverTimesPage />, { membership: withPermissions(ALL) })
    await screen.findByText('Ali Ben Salah')
    expect(lastCall(calls).searchParams.get('from')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(lastCall(calls).searchParams.get('to')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(lastCall(calls).searchParams.has('anomaly')).toBe(false)
    unmount()

    renderWithProviders(<DriverTimesPage />, {
      membership: withPermissions(ALL),
      route: `/driver-times?from=2026-10-01&to=2026-10-31&driverId=${DRIVER_ID}&providerId=${PROVIDER_ID}&tourId=${TOUR_ID}&type=break&anomaly=1&page=2`,
    })

    await waitFor(() => expect(lastCall(calls).searchParams.get('from')).toBe('2026-10-01'))
    expect(Object.fromEntries(lastCall(calls).searchParams)).toMatchObject({
      to: '2026-10-31', driverId: DRIVER_ID, providerId: PROVIDER_ID, tourId: TOUR_ID, type: 'break', anomaly: '1', page: '2',
    })
    expect(screen.getByRole('checkbox', { name: 'Anomalies seulement' })).toBeChecked()
  })

  it('filtre par chauffeur, fournisseur, tournée, type, période et anomalies, en revenant à la première page', async () => {
    const calls = serveTimes()
    renderWithProviders(<DriverTimesPage />, { membership: withPermissions(ALL), route: '/driver-times?from=2026-10-01&to=2026-10-31&page=3' })

    await screen.findByText('Ali Ben Salah')
    await pick(/Chauffeur/, /Ali Ben Salah/)
    await waitFor(() => expect(lastCall(calls).searchParams.get('driverId')).toBe(DRIVER_ID))
    expect(lastCall(calls).searchParams.has('page') ? lastCall(calls).searchParams.get('page') : '1').toBe('1')

    await pick(/Fournisseur/, /Transports Atlas/)
    await waitFor(() => expect(lastCall(calls).searchParams.get('providerId')).toBe(PROVIDER_ID))

    await pick(/Tournée/, /T-100/)
    await waitFor(() => expect(lastCall(calls).searchParams.get('tourId')).toBe(TOUR_ID))

    await pick(/^Type/, /Attente/)
    await waitFor(() => expect(lastCall(calls).searchParams.get('type')).toBe('waiting'))

    fireEvent.change(screen.getByLabelText('Du'), { target: { value: '2026-10-05' } })
    await waitFor(() => expect(lastCall(calls).searchParams.get('from')).toBe('2026-10-05'))

    await userEvent.click(screen.getByRole('checkbox', { name: 'Anomalies seulement' }))
    await waitFor(() => expect(lastCall(calls).searchParams.get('anomaly')).toBe('1'))

    await pick(/Chauffeur/, /Tous/)
    await waitFor(() => expect(lastCall(calls).searchParams.has('driverId')).toBe(false))
  })

  it('n’interroge pas ce que le compte n’a pas le droit de lire : tournées et fournisseurs', async () => {
    const seen: string[] = []
    serveTimes()
    server.use(
      http.get(`${API}/providers`, ({ request }) => {
        seen.push(request.url)
        return new HttpResponse(null, { status: 403 })
      }),
      http.get(`${API}/tours`, ({ request }) => {
        seen.push(request.url)
        return new HttpResponse(null, { status: 403 })
      }),
    )

    renderWithProviders(<DriverTimesPage />, { membership: withPermissions(['drivers.view']) })

    await screen.findByText('Ali Ben Salah')
    expect(screen.queryByRole('combobox', { name: /Fournisseur/ })).toBeNull()
    expect(screen.queryByRole('combobox', { name: /Tournée/ })).toBeNull()
    expect(seen).toEqual([])
  })

  it('n’offre l’ajout et la correction qu’avec `drivers.correct_activities`', async () => {
    serveTimes()
    const { unmount } = renderWithProviders(<DriverTimesPage />, { membership: withPermissions(['drivers.view']) })

    await screen.findByText('Ali Ben Salah')
    expect(screen.queryByRole('button', { name: 'Ajouter une activité' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Consulter' }))
    await screen.findByRole('dialog')
    await screen.findByText('Nadia Responsable')
    expect(screen.queryByRole('button', { name: 'Corriger les heures' })).toBeNull()
    unmount()

    renderWithProviders(<DriverTimesPage />, { membership: withPermissions(['drivers.view', 'drivers.correct_activities']) })
    await screen.findByText('Ali Ben Salah')
    expect(screen.getByRole('button', { name: 'Ajouter une activité' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Consulter' }))
    expect(await screen.findByRole('button', { name: 'Corriger les heures' })).toBeInTheDocument()
  })

  it('dit quand rien ne correspond, et affiche le refus du serveur avec une reprise', async () => {
    server.use(...references, http.get(`${API}/driver-activities`, () => HttpResponse.json(paginated([]))))
    const { unmount } = renderWithProviders(<DriverTimesPage />, { membership: withPermissions(ALL) })
    expect(await screen.findByText('Aucune activité sur cette période.')).toBeInTheDocument()
    unmount()

    server.use(http.get(`${API}/driver-activities`, () => HttpResponse.json({
      message: 'La période ne peut pas dépasser 31 jours.', errors: { to: ['La période ne peut pas dépasser 31 jours.'] },
    }, { status: 422 })))
    renderWithProviders(<DriverTimesPage />, { membership: withPermissions(ALL), route: '/driver-times?from=2026-01-01&to=2026-10-31' })

    expect(await screen.findByText('La période ne peut pas dépasser 31 jours.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
  })
})
