import { fr } from '@/i18n/fr'
import { DiskFull } from '@/offline/mediaErrors'

import { failureMessage } from '../storageMessage'

describe('le message montré après un échec de saisie', () => {
  it.each([
    ['SQLite', new Error('database or disk is full')],
    ['fichier', new Error('ENOSPC: no space left on device')],
    ['photo', new DiskFull()],
  ])('disque plein (%s) : un message clair, jamais le texte technique', (_label, failure) => {
    expect(failureMessage(failure)).toBe(fr.storage.full)
  })

  it('une règle métier garde son message', () => {
    expect(failureMessage(new Error('Choisissez l’état du colis.'))).toBe('Choisissez l’état du colis.')
  })

  it('autre chose qu’une erreur : un message générique, jamais le texte brut', () => {
    expect(failureMessage('boom')).toBe(fr.storage.failed)
  })
})
