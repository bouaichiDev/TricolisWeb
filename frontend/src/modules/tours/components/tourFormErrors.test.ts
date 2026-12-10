import { describe, expect, it } from 'vitest'

import { ApiError } from '@/shared/api/client'

import { withFormFieldNames } from './tourFormErrors'

const refusal = (errors: Record<string, string[]>) => withFormFieldNames(new ApiError(422, 'Invalid', errors)) as ApiError

describe('refus du serveur sur une tournée', () => {
  it('réunit tous les refus de disponibilité d’un même champ', () => {
    const error = refusal({
      driverId: ['Marc n’est pas disponible : congé (08:00–12:00).', 'Marc n’est pas disponible : tournée T-0042 (13:00–17:00).'],
    })

    expect(error.errors.driverId).toEqual([
      'Marc n’est pas disponible : congé (08:00–12:00). Marc n’est pas disponible : tournée T-0042 (13:00–17:00).',
    ])
  })

  it('laisse un message unique et reporte la date sur le départ prévu', () => {
    const error = refusal({ vehicleId: ['Camion n’est pas disponible : panne (09:00–18:00).'], tourDate: ['Déjà pris ce jour-là.'] })

    expect(error.errors.vehicleId).toEqual(['Camion n’est pas disponible : panne (09:00–18:00).'])
    expect(error.errors.plannedStartAt).toEqual(['Déjà pris ce jour-là.'])
    expect(error.errors.tourDate).toBeUndefined()
  })
})
