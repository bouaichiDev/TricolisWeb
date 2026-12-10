import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'

import { paginated, withPermissions } from '@/test/fixtures'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import { HandlingEquipmentListPage } from './HandlingEquipmentListPage'

const equipment = {
  id: '01JQZ0000000000000HAND01',
  organizationId: '01JQZ0000000000000000ORG1',
  depotId: null,
  handlingTypeId: '01JQZ0000000000000ITEM01',
  code: 'TP-01',
  name: 'Transpalette électrique',
  serialNumber: null,
  weightKg: 180,
  occupiedVolumeM3: '0.5000',
  occupiedFloorM: '1.20',
  status: 'active',
  handlingType: { id: '01JQZ0000000000000ITEM01', code: 'transpalette', name: 'Transpalette' },
}

function render(permissions: string[]) {
  server.use(
    http.get(`${API}/statuses`, () => HttpResponse.json(paginated([]))),
    http.get(`${API}/handling-equipment`, () => HttpResponse.json(paginated([equipment]))),
  )

  renderWithProviders(<HandlingEquipmentListPage />, { membership: withPermissions(permissions) })
}

describe('liste des engins de manutention', () => {
  it('montre le code, le nom, le type et le poids', async () => {
    render(['handling_equipment.view'])

    expect(await screen.findByText('TP-01')).toBeInTheDocument()
    expect(screen.getByText('Transpalette électrique')).toBeInTheDocument()
    expect(screen.getByText('Transpalette')).toBeInTheDocument()
    expect(screen.getByText('180 kg')).toBeInTheDocument()
  })

  it('masque la création et la suppression sans la permission', async () => {
    render(['handling_equipment.view', 'handling_equipment.update'])

    await screen.findByText('TP-01')

    expect(screen.queryByRole('link', { name: /Ajouter un engin/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
  })

  it('supprime l’engin après confirmation', async () => {
    let deleted: string | null = null
    render(['handling_equipment.view', 'handling_equipment.delete'])
    server.use(
      http.delete(`${API}/handling-equipment/:id`, ({ params }) => {
        deleted = String(params.id)
        return new HttpResponse(null, { status: 204 })
      }),
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer' }))
    expect(deleted).toBeNull()

    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }))

    await waitFor(() => expect(deleted).toBe(equipment.id))
  })
})
