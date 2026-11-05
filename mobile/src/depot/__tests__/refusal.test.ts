import { fr } from '@/i18n/fr'

import { refusalText } from '../refusal'

describe('le texte d’un refus du serveur', () => {
  it('`too_old` : un libellé clair, quel que soit le message servi', () => {
    expect(refusalText({ code: 'too_old', message: 'Cette opération est trop ancienne.' })).toBe(fr.depot.refusal.tooOld)
    expect(refusalText({ code: 'too_old' })).toBe(fr.depot.refusal.tooOld)
  })

  it('sinon le message du serveur, ou rien', () => {
    expect(refusalText({ code: 'forbidden', message: 'Non.' })).toBe('Non.')
    expect(refusalText({ code: 'forbidden' })).toBeNull()
    expect(refusalText(undefined)).toBeNull()
  })
})
