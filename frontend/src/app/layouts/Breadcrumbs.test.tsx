import { screen } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { Breadcrumbs } from './Breadcrumbs'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

/**
 * Une page rangée sous un groupe du menu (`/billing/collections`) se nomme comme dans le menu :
 * « Facturation / Encaissements », pas les segments bruts de l'URL.
 */
describe('fil d’Ariane', () => {
  it('nomme le groupe et la page d’après le menu livré', async () => {
    server.use(http.get(`${API}/menu`, () => HttpResponse.json({ data: [] })))
    renderWithProviders(<Breadcrumbs />, { route: '/billing/collections' })

    const trail = await screen.findByRole('navigation', { name: 'fil d’Ariane' })
    expect(trail).toHaveTextContent('Facturation/Encaissements')
  })

  it('garde un libellé générique pour un identifiant sous une page nommée', async () => {
    server.use(http.get(`${API}/menu`, () => HttpResponse.json({ data: [] })))
    renderWithProviders(<Breadcrumbs />, { route: '/billing/collections/01M7B5ER8M21RS6TVTZAK47TJS' })

    const trail = await screen.findByRole('navigation', { name: 'fil d’Ariane' })
    expect(trail).toHaveTextContent(/^Facturation\/Encaissements\/Détail$/)
  })
})
