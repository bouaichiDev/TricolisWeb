import i18n from 'i18next'
import { describe, expect, it } from 'vitest'

import '@/app/i18n'

import { rejectionMessage } from './rejectionMessage'

const t = i18n.t.bind(i18n)

describe('texte d’un refus de planification', () => {
  it('nomme les aptitudes manquantes et pourquoi', () => {
    const message = rejectionMessage(t, {
      orderServiceId: '01JQZ0000000000000OSRV01',
      reason: 'missing_qualification',
      missing: [
        { qualificationCode: 'hayon', name: 'Hayon élévateur', reason: 'absent' },
        { qualificationCode: 'adr', name: 'ADR', reason: 'level' },
      ],
    })

    expect(message).toContain('la tournée n’a pas l’aptitude')
    expect(message).toContain('Hayon élévateur (absente), ADR (niveau insuffisant)')
  })

  it('laisse le texte du motif seul quand rien ne manque', () => {
    expect(rejectionMessage(t, { orderServiceId: 'x', reason: 'no_address' })).toBe(
      'Service sans adresse : impossible de le placer.',
    )
  })
})
