import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { TourCreatePage } from './TourCreatePage'

const AGENCY_ID = '01JQZ0000000000000AGEN01'

/** Le serveur refuse l'affectation : l'écran doit montrer sa phrase, au champ fautif. */
async function submitRefused(errors: Record<string, string[]>) {
  server.use(
    http.get(`${API}/agencies`, () => HttpResponse.json(paginated([{ id: AGENCY_ID, code: 'AG-01', name: 'Casablanca' }]))),
    http.get(`${API}/agencies/${AGENCY_ID}/depots`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/providers`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/drivers`, () => HttpResponse.json(paginated([{ id: '01JQZ0000000000000DRIV01', code: 'CH-01', name: 'Youssef Alami' }]))),
    http.get(`${API}/vehicles`, () => HttpResponse.json(paginated([]))),
    http.post(`${API}/tours`, () =>
      HttpResponse.json({ message: 'The given data was invalid.', errors }, { status: 422 }),
    ),
  )

  renderWithProviders(<TourCreatePage />, { membership: withPermissions(['tours.view', 'tours.create']) })

  fireEvent.change(await screen.findByLabelText(/^Début prévu/), { target: { value: '2026-09-01T06:30' } })
  await userEvent.click(screen.getByRole('combobox', { name: /Agence/ }))
  await userEvent.click(await screen.findByRole('option', { name: /Casablanca/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
}

describe('refus d’éligibilité à la création d’une tournée', () => {
  it('montre le message du serveur sous le chauffeur', async () => {
    await submitRefused({ driverId: ['Le chauffeur n’a pas le permis C exigé par ce véhicule.'] })

    await waitFor(() =>
      expect(screen.getByText('Le chauffeur n’a pas le permis C exigé par ce véhicule.')).toBeInTheDocument(),
    )
  })

  it('montre le message du serveur sur le véhicule', async () => {
    await submitRefused({ vehicleId: ['Le véhicule est déjà pris sur la tournée T-12 ce jour-là.'] })

    await waitFor(() =>
      expect(screen.getByText('Le véhicule est déjà pris sur la tournée T-12 ce jour-là.')).toBeInTheDocument(),
    )
  })

  it('porte l’erreur sur la date de la tournée par le départ prévu', async () => {
    await submitRefused({ tourDate: ['Le chauffeur est déjà sur la tournée T-12 ce jour-là.'] })

    await waitFor(() =>
      expect(screen.getByText('Le chauffeur est déjà sur la tournée T-12 ce jour-là.')).toBeInTheDocument(),
    )
  })
})
