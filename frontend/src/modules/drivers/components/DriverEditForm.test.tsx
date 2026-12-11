import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api/client'
import { renderWithProviders } from '@/test/renderWithProviders'
import { API, server } from '@/test/server'

import type { Driver } from '../types/driver'
import { DriverEditForm } from './DriverEditForm'

const driver = {
  id: '01JQZ0000000000000DRIV01',
  providerId: null,
  kind: 'driver',
  code: 'CH2',
  name: 'Alex Nalex',
  status: 'active',
  startDepotId: null,
  endDepotId: null,
} as unknown as Driver

describe('modification d’une personne', () => {
  /** Le serveur refuse le passage en aide-chauffeur : le motif s’affiche sous le champ « type », pas en silence. */
  it('montre sous le champ le refus du serveur sur le type de personne', async () => {
    server.use(http.get(`${API}/*`, () => HttpResponse.json({ data: [], meta: { total: 0 } })))
    const message = 'Cette personne est chauffeur principal de la tournée T-0001 : elle ne peut pas devenir aide-chauffeur.'
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(422, 'Les données fournies sont invalides.', { kind: [message] }))
    renderWithProviders(<DriverEditForm driver={driver} isPending={false} onSubmit={onSubmit} onCancel={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(onSubmit).toHaveBeenCalledOnce()
  })
})
