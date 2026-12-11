import { depotReturnsDb } from '@/testing/depotReturnsDb'
import { receptionDb } from '@/testing/receptionDb'
import { toursDb } from '@/testing/toursDb'

import { summarize } from '../dashboard/summary'

const reception = (patch: object) => ({ closedAt: null, progress: { total: 3, received: 0, missing: 0, damaged: 0, waiting: 0, conflicts: 0 }, ...patch })

describe('le tableau de bord du dépôt', () => {
  it('une lecture absente (pas le droit, panne) ne donne aucun compteur : jamais un zéro inventé', () => {
    expect(summarize({ receptions: null, tours: null, returns: null })).toEqual({ receptions: null, tours: null, returns: null, anomalies: [] })
  })

  it('réceptions en cours : les ouvertes, leurs colis à constater ; une clôturée ne compte pas', () => {
    const summary = summarize({
      receptions: [
        reception({ progress: { total: 3, received: 1, missing: 1, damaged: 1, waiting: 1, conflicts: 0 } }),
        reception({ closedAt: '2026-10-31T10:00:00Z', progress: { total: 9, received: 0, missing: 9, damaged: 0, waiting: 0, conflicts: 0 } }),
      ],
      tours: null, returns: null,
    })

    expect(summary.receptions).toEqual({ open: 1, toCheck: 1 })
    expect(summary.anomalies).toEqual([{ kind: 'receptions', count: 2 }])
  })

  it('sur une vraie base : tournées à préparer et colis restants, un colis signalé n’est plus à préparer', async () => {
    const { repository, commands, view } = await toursDb()
    await commands.prepare(await view(), (await view()).lines[0], 'damaged', 'Carton éventré')

    const summary = summarize({ receptions: null, tours: await repository.list('D1'), returns: null })

    expect(summary.tours).toEqual({ toPrepare: 2, remaining: 3 })
    expect(summary.anomalies).toEqual([{ kind: 'tours', count: 1 }])
  })

  it('une tournée entièrement prête n’est plus à préparer', async () => {
    const { repository, commands, view } = await toursDb()
    for (const line of (await view()).lines) await commands.prepare(await view(), line, 'prepared', null)

    expect(summarize({ receptions: null, tours: await repository.list('D1'), returns: null }).tours).toEqual({ toPrepare: 1, remaining: 1 })
  })

  it('sur une vraie base : retours à confirmer, une confirmation en attente n’est plus à faire, les écarts sont des anomalies', async () => {
    const { repository, commands } = await depotReturnsDb()
    const before = summarize({ receptions: null, tours: null, returns: await repository.list('D1') })
    expect(before.returns).toEqual({ toHandle: 2, toConfirm: 4 })
    expect(before.anomalies).toEqual([{ kind: 'returns', count: 1 }])

    const view = (await repository.detail('T5'))!
    await commands.confirm(view, view.groups.toConfirm[0], { condition: 'ok', reason: null, locationCode: null, photos: [] })

    expect(summarize({ receptions: null, tours: null, returns: await repository.list('D1') }).returns).toEqual({ toHandle: 2, toConfirm: 3 })
  })

  it('une réception dont aucun colis n’est à constater reste en cours tant qu’elle n’est pas clôturée', async () => {
    const { repository } = await receptionDb()
    expect(summarize({ receptions: await repository.list('D1'), tours: null, returns: null }).receptions).toEqual({ open: 2, toCheck: 3 })
  })
})
