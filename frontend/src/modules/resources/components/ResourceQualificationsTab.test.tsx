import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import type { ResourceType } from '../types/resource'
import { ResourceQualificationsTab } from './ResourceQualificationsTab'

const RESOURCE_ID = '01JQZ0000000000000DRIV01'

const qualification = (overrides: Record<string, unknown>) => ({
  id: 'q',
  code: 'q',
  name: 'q',
  kind: 'skill',
  target: 'person',
  maxLevel: null,
  valueUnitId: null,
  valueUnit: null,
  isSystem: false,
  status: 'active',
  ...overrides,
})

const permisC = qualification({ id: '01JQZ00000000000000QUAL01', code: 'permis_c', name: 'Permis C' })
const adr = qualification({ id: '01JQZ00000000000000QUAL02', code: 'adr', name: 'ADR', maxLevel: 3 })
const charge = qualification({
  id: '01JQZ00000000000000QUAL03',
  code: 'charge',
  name: 'Charge levée',
  valueUnitId: '01JQZ0000000000000UNIT01',
  valueUnit: { id: '01JQZ0000000000000UNIT01', code: 'kg', symbol: 'kg', name: 'Kilogramme' },
})
const hayon = qualification({ id: '01JQZ00000000000000QUAL04', code: 'hayon', name: 'Hayon élévateur', kind: 'equipment', target: 'transport' })

const grant = (overrides: Record<string, unknown>) => ({
  id: '01JQZ0000000000000GRNT01',
  resourceType: 'driver',
  resourceId: RESOURCE_ID,
  qualificationId: permisC.id,
  code: 'permis_c',
  name: 'Permis C',
  kind: 'skill',
  level: null,
  value: null,
  unit: null,
  validFrom: null,
  validTo: null,
  ...overrides,
})

/** Le serveur filtre sur `target` ; l’écran doit donc le demander. */
function render(permissions: string[], grants: unknown[] = [], type: ResourceType = 'driver') {
  const targets: (string | null)[] = []

  server.use(
    http.get(`${API}/resources/${type}/${RESOURCE_ID}/qualifications`, () => HttpResponse.json({ data: grants })),
    http.get(`${API}/qualifications`, ({ request }) => {
      const target = new URL(request.url).searchParams.get('target')
      targets.push(target)
      return HttpResponse.json(paginated([permisC, adr, charge, hayon].filter((item) => item.target === target)))
    }),
  )

  renderWithProviders(<ResourceQualificationsTab resourceType={type} resourceId={RESOURCE_ID} />, {
    membership: withPermissions(permissions),
  })

  return targets
}

const pick = async (name: RegExp) => {
  await userEvent.click(await screen.findByRole('combobox', { name: /Aptitude/ }))
  await userEvent.click(await screen.findByRole('option', { name }))
}

describe('aptitudes d’une ressource', () => {
  it('masque le niveau et la valeur quand l’aptitude n’en a pas', async () => {
    render(['resources.qualifications.grant'])

    await pick(/Permis C/)

    expect(screen.queryByLabelText(/Niveau/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Valeur/)).not.toBeInTheDocument()
  })

  it('propose le niveau d’une aptitude qui en a un, borné par son maximum', async () => {
    render(['resources.qualifications.grant'])

    await pick(/ADR/)

    expect(await screen.findByLabelText('Niveau (max 3)')).toBeInTheDocument()
  })

  it('propose la valeur avec le symbole de l’unité de l’aptitude', async () => {
    render(['resources.qualifications.grant'])

    await pick(/Charge levée/)

    expect(await screen.findByLabelText('Valeur (kg)')).toBeInTheDocument()
  })

  it('ne propose que les aptitudes de personne pour un chauffeur', async () => {
    const targets = render(['resources.qualifications.grant'])

    await userEvent.click(await screen.findByRole('combobox', { name: /Aptitude/ }))
    const options = await screen.findAllByRole('option')

    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining('Permis C'),
      expect.stringContaining('ADR'),
      expect.stringContaining('Charge levée'),
    ])
    expect(targets).toEqual(['person'])
  })

  it('ne propose que les aptitudes de transport pour un véhicule', async () => {
    const targets = render(['resources.qualifications.grant'], [], 'vehicle')

    await userEvent.click(await screen.findByRole('combobox', { name: /Aptitude/ }))
    const options = await screen.findAllByRole('option')

    expect(options).toHaveLength(1)
    expect(within(options[0]).getByText(/Hayon élévateur/)).toBeInTheDocument()
    expect(targets).toEqual(['transport'])
  })

  it('écrit « sans limite » quand la fin de validité est vide', async () => {
    render(['drivers.view'], [grant({}), grant({ id: '01JQZ0000000000000GRNT02', name: 'ADR', validTo: '2027-03-31' })])

    expect(await screen.findByText('Permis C')).toBeInTheDocument()
    expect(screen.getByText('sans limite')).toBeInTheDocument()
    expect(screen.getByText(/jusqu’au/)).toBeInTheDocument()
  })

  it('montre le niveau et la valeur attribués', async () => {
    render(['drivers.view'], [grant({ level: 2, value: '1500.000', unit: 'kg' })])

    expect(await screen.findByText(/niveau 2 · 1500\.000 kg/)).toBeInTheDocument()
  })

  it('n’offre ni attribution ni retrait sans la permission', async () => {
    render(['drivers.view'], [grant({})])

    await screen.findByText('Permis C')

    expect(screen.queryByRole('button', { name: 'Attribuer' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
  })

  it('envoie l’attribution et affiche tel quel le refus du serveur', async () => {
    let body: unknown = null
    render(['resources.qualifications.grant'])
    server.use(
      http.post(`${API}/resources/driver/${RESOURCE_ID}/qualifications`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(
          { message: 'The given data was invalid.', errors: { level: ['Le niveau dépasse le maximum de l’aptitude.'] } },
          { status: 422 },
        )
      }),
    )

    await pick(/ADR/)
    await userEvent.type(await screen.findByLabelText('Niveau (max 3)'), '2')
    await userEvent.click(screen.getByRole('button', { name: 'Attribuer' }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Le niveau dépasse le maximum de l’aptitude.'),
    )
    expect(body).toEqual({ qualificationId: adr.id, level: 2, value: null, validFrom: null, validTo: null })
  })
})
