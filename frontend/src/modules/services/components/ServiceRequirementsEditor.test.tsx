import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import type { Service } from '../types/service'
import { ServiceRequirementsEditor } from './ServiceRequirementsEditor'

const SERVICE_ID = '01JQZ00000000000000SERV01'

const hayon = { id: '01JQZ00000000000000QUAL04', code: 'hayon', name: 'Hayon élévateur', target: 'transport', maxLevel: null, valueUnit: null }
const permisC = { id: '01JQZ00000000000000QUAL01', code: 'permis_c', name: 'Permis C', target: 'person', maxLevel: 3, valueUnit: null }
const charge = {
  id: '01JQZ00000000000000QUAL03',
  code: 'charge',
  name: 'Charge levée',
  target: 'transport',
  maxLevel: null,
  valueUnit: { id: '01JQZ0000000000000UNIT01', code: 'kg', symbol: 'kg', name: 'Kilogramme' },
}

const service = (requirements: Service['requirements'] = []) =>
  ({ id: SERVICE_ID, code: 'SRV-12', name: 'Livraison étage', requirements }) as unknown as Service

function render(permissions: string[], requirements: Service['requirements'] = []) {
  server.use(http.get(`${API}/qualifications`, () => HttpResponse.json(paginated([hayon, permisC, charge]))))

  renderWithProviders(<ServiceRequirementsEditor service={service(requirements)} />, {
    membership: withPermissions(permissions),
  })
}

describe('exigences d’un service', () => {
  it('envoie l’ensemble des exigences avec niveau et valeur selon l’aptitude', async () => {
    let body: unknown = null
    render(['services.update'])
    server.use(
      http.put(`${API}/services/${SERVICE_ID}/requirements`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: service() })
      }),
    )

    for (const name of [/Hayon élévateur/, /Permis C/, /Charge levée/]) {
      await userEvent.click(await screen.findByRole('combobox', { name: /Aptitude exigée/ }))
      await userEvent.click(await screen.findByRole('option', { name }))
      await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    }

    // Le hayon n’a ni niveau ni unité : aucun champ pour lui.
    expect(screen.getAllByLabelText(/Niveau minimal/)).toHaveLength(1)
    expect(screen.getAllByLabelText(/Valeur minimale/)).toHaveLength(1)

    await userEvent.type(screen.getByLabelText('Niveau minimal (max 3)'), '2')
    await userEvent.type(screen.getByLabelText('Valeur minimale (kg)'), '500')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() =>
      expect(body).toEqual({
        requirements: [
          { qualificationId: hayon.id, minLevel: null, minValue: null },
          { qualificationId: permisC.id, minLevel: 2, minValue: null },
          { qualificationId: charge.id, minLevel: null, minValue: 500 },
        ],
      }),
    )
  })

  it('se lit sans se modifier sans la permission', async () => {
    render(['services.view'], [{ qualificationId: hayon.id, code: 'hayon', name: 'Hayon élévateur', minLevel: null, minValue: null }])

    expect(await screen.findByText('Hayon élévateur')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})
