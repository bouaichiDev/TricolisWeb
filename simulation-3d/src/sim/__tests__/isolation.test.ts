/**
 * Le simulateur ne doit écrire dans aucune donnée métier : il ne contient
 * aucun appel réseau (fetch, XHR, WebSocket, client HTTP) ni d'URL d'API.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(import.meta.dirname, '../..')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return name === '__tests__' ? [] : files(full)
    return /\.(ts|tsx)$/.test(name) ? [full] : []
  })
}

describe('isolement des données de production', () => {
  const sources = files(SRC).map((f) => ({ f, text: readFileSync(f, 'utf8') }))

  it.each([
    ['fetch(', /\bfetch\s*\(/],
    ['XMLHttpRequest', /XMLHttpRequest/],
    ['WebSocket', /new\s+WebSocket/],
    ['axios', /from\s+['"]axios['"]/],
    ['sendBeacon', /sendBeacon/],
    ['URL d’API', /\/api\/v1/],
  ])('aucun appel %s dans le code du simulateur', (_label, pattern) => {
    const offenders = sources.filter(({ text }) => pattern.test(text)).map(({ f }) => path.relative(SRC, f))
    expect(offenders).toEqual([])
  })

  it('reste sous 200 lignes par fichier', () => {
    const long = sources.filter(({ text }) => text.split('\n').length > 200).map(({ f }) => path.relative(SRC, f))
    expect(long).toEqual([])
  })
})
