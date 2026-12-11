import { screen } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { TourCostCard } from './TourCostCard'

const TOUR_ID = '01JQZ00000000000000TOUR01'

const estimate = {
  total: '320.00',
  currency: 'EUR',
  revenue: '300.00',
  margin: '-20.00',
  lines: [
    { resourceType: 'driver', resourceId: 'd1', costType: 'per_day', quantity: '1.00', rate: '200.00', amount: '200.00' },
    { resourceType: 'vehicle', resourceId: 'v1', costType: 'per_km', quantity: null, rate: '0.45', amount: null },
  ],
  warnings: ['Distance inconnue : le coût au kilomètre est exclu du total.'],
}

function render(data: Record<string, unknown>, permissions = ['resources.costs.view']) {
  server.use(http.get(`${API}/tours/${TOUR_ID}/cost-estimate`, () => HttpResponse.json({ data })))
  renderWithProviders(<TourCostCard tourId={TOUR_ID} />, { membership: withPermissions(permissions) })
}

describe('carte coût et marge d’une tournée', () => {
  it('affiche une marge négative en rouge et l’avertissement de distance', async () => {
    render(estimate)

    const margin = await screen.findByTestId('tour-margin')
    expect(margin).toHaveTextContent('-20,00')
    expect(margin).toHaveClass('text-destructive')
    expect(screen.getByText(/Distance inconnue/)).toBeInTheDocument()
  })

  it('montre un tiret pour une quantité ou un montant exclus', async () => {
    render(estimate)

    await screen.findByTestId('tour-margin')
    const row = screen.getByText('Par km').closest('tr')
    expect(row).not.toBeNull()
    expect(row?.textContent?.match(/—/g)).toHaveLength(2)
  })

  it('montre le taux d’une ligne avec ses quatre décimales, comme le coût saisi', async () => {
    render({
      ...estimate,
      lines: [{ resourceType: 'vehicle', resourceId: 'v1', costType: 'per_km', quantity: '8.00', rate: '0.1250', amount: '1.00' }],
    })

    await screen.findByTestId('tour-margin')
    const row = screen.getByText('Par km').closest('tr')
    expect(row?.textContent).toMatch(/0,125\s€/)
  })

  it('montre un tiret quand le chiffre d’affaires est inconnu', async () => {
    render({ ...estimate, revenue: null, margin: null, warnings: [] })

    expect(await screen.findByTestId('tour-revenue')).toHaveTextContent('—')
    expect(screen.getByTestId('tour-margin')).toHaveTextContent('—')
    expect(screen.getByTestId('tour-margin')).not.toHaveClass('text-destructive')
  })

  it('est absente sans resources.costs.view', async () => {
    render(estimate, ['tours.view'])

    expect(screen.queryByText('Coût et marge')).not.toBeInTheDocument()
  })
})
