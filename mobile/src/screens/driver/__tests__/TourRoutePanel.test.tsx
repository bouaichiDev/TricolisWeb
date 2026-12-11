import { render, screen } from '@testing-library/react-native'

import type { StopView } from '@/driver/delivery/types'
import type { RouteFacts } from '@/driver/tours/route'

import { TourRoutePanel } from '../TourRoutePanel'

const stop = (id: string, sequence: number, legDistanceMeters: number | null, legSeconds: number | null, arrivalAt: string | null = null) => ({
  id, sequence, address: { name: `Client ${sequence}`, latitude: 46.5 + sequence / 100, longitude: 6.6 },
  estimate: { arrivalAt, departureAt: null, legDistanceMeters, legSeconds, waitingSeconds: 0, late: false },
}) as unknown as StopView

const ROUTE: RouteFacts = {
  computedAt: '2026-11-06T07:00:00Z', expiresAt: '2026-11-07T07:00:00Z', provider: 'tomtom', distanceMeters: 42_500, drivingSeconds: 3_600, serviceSeconds: 5_400,
  waitingSeconds: 0, breakSeconds: 0, totalSeconds: 9_000, endAt: '2026-11-06T16:30:00Z', start: { name: 'Dépôt', lat: 46.5, lng: 6.6 }, end: { name: 'Dépôt', lat: 46.5, lng: 6.6 },
  geometry: [[46.5, 6.6], [46.51, 6.6], [46.52, 6.6]], complete: true,
}

describe('itinéraire de la tournée, hors ligne', () => {
  it('donne le total, le restant, le prochain arrêt et l’heure du calcul', async () => {
    await render(<TourRoutePanel route={ROUTE} stops={[stop('A', 1, 10_000, 900), stop('B', 2, 20_000, 1_800, '2026-11-06T09:30:00Z')]} done={new Set(['A'])} nextId="B" />)

    expect(screen.getByTestId('tour-route-distance')).toHaveTextContent('42,5 kmDistance totale')
    expect(screen.getByTestId('tour-route-left-distance')).toHaveTextContent('20 kmDistance restante')
    expect(screen.getByTestId('tour-route-left-duration')).toHaveTextContent('30 minTrajet restant')
    expect(screen.getByTestId('tour-route-next')).toHaveTextContent(/^Prochain : arrêt 2 \(Client 2\), arrivée prévue à \d{2}:\d{2}, 30 min de route$/)
    expect(screen.getByTestId('tour-route-computed')).toHaveTextContent(/^Estimations calculées le /)
  })

  it('sans itinéraire calculé, le dit au lieu d’inventer', async () => {
    await render(<TourRoutePanel route={null} stops={[stop('A', 1, null, null)]} done={new Set()} nextId="A" />)

    expect(screen.getByTestId('tour-route-none')).toBeOnTheScreen()
  })
})
