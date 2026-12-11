import { closedStop, completionDb as setup } from '@/testing/completionDb'
import { activityRow } from '@/testing/driverDb'

describe('récapitulatif de clôture, calculé sur l’appareil', () => {
  it('compte les issues, le camion, le retour et ce qui attend l’envoi', async () => {
    const f = await setup()
    const summary = await f.summary()

    expect(summary.outcomes).toEqual([{ code: 'delivered', count: 1 }, { code: 'refused', count: 1 }, { code: 'not_delivered', count: 1 }])
    expect(summary.anomalies).toEqual({ on_truck: ['R-1'], refused: ['R-2', 'R-3'], return_not_submitted: ['T-RETOUR'] })
    expect(summary).toMatchObject({ returnStep: 'open', pendingOperations: 0, blocking: [], requiresReason: true, openStops: [] })
  })

  it('n’a aucune anomalie quand le camion est vide et rien n’est commencé', async () => {
    const f = await setup()
    for (const code of ['R-1', 'R-2', 'R-3']) await f.line(code, 'delivered')

    expect(await f.summary()).toMatchObject({ anomalies: {}, requiresReason: false, blocking: [] })
  })

  it('bloque sur un arrêt ouvert et le nomme ; un arrêt passé ou terminé en attente d’envoi ne retient plus', async () => {
    const f = await setup()
    await f.cache.put(undefined, 'tour_stop', closedStop({ status: 'arrived', can: { arrive: false, complete: true, skip: true } }), 'driver', 'T2')

    expect(await f.summary()).toMatchObject({ blocking: ['open_stops'], openStops: [{ id: 'S-T2', sequence: 1, name: 'Mme Dupont' }] })

    await f.delivery.commands.skip((await f.delivery.repository.stop('T2', 'S-T2'))!, 'Route barrée')
    expect(await f.summary()).toMatchObject({ blocking: [], openStops: [], pendingOperations: 1 })
  })

  it('lit les arrêts fermés dans les réglages servis, pas dans le code', async () => {
    const f = await setup()
    await f.settings((settings) => { settings.completion = { ...(settings.completion as object), closedStops: ['skipped'] } })

    expect(await f.summary()).toMatchObject({ blocking: ['open_stops'] })
  })

  it('lit les issues de livraison dans les réglages servis', async () => {
    const f = await setup()
    await f.settings((settings) => { settings.delivery = { delivered: 'delivered', outcomes: ['delivered', 'refused'] } })
    const summary = await f.summary()

    expect(summary.outcomes.map((outcome) => outcome.code)).toEqual(['delivered', 'refused'])
    expect(summary.anomalies).toMatchObject({ on_truck: ['R-1', 'R-3'], refused: ['R-2'] })
  })

  it('refuse d’emblée les anomalies si les règles les interdisent, ne demande pas de motif si elles ne l’exigent pas', async () => {
    const f = await setup()
    await f.settings((settings) => { settings.completion = { ...(settings.completion as object), requireReason: false } })
    expect(await f.summary()).toMatchObject({ blocking: [], requiresReason: false })

    await f.settings((settings) => { settings.completion = { ...(settings.completion as object), allowWithAnomalies: false } })
    expect(await f.summary()).toMatchObject({ blocking: ['anomalies_forbidden'] })
  })

  it('bloque tant que les règles ne sont pas téléchargées', async () => {
    const f = await setup()
    await f.settings((settings) => { delete settings.completion })

    expect(await f.summary()).toMatchObject({ blocking: ['not_configured'] })
  })

  it('suit les transitions servies : sans transition vers la cible, pas de clôture ; un départ en attente compte', async () => {
    const f = await setup()
    const referentials = (await f.cache.referential())!
    await f.db.transaction((tx) => f.cache.saveReferential(tx, { ...referentials, transitions: referentials.transitions.filter((edge) => edge.to !== 'completed') }))
    expect(await f.summary()).toMatchObject({ blocking: ['no_transition'] })

    await f.db.transaction((tx) => f.cache.saveReferential(tx, referentials))
    await f.tour('T2', { status: 'planned', actualStartAt: null })
    expect((await f.completion()).offered).toBe(false)

    await f.commands.depart(await f.view('T2'), false, null)
    expect(await f.completion()).toMatchObject({ offered: true, summary: { blocking: [] } })
  })

  it('compte les services sans issue : ni une issue en attente, ni un statut réglé', async () => {
    const f = await setup()
    const service = (id: string, status: string) => ({ ...closedStop().services[0], id, number: id, status })
    await f.cache.put(undefined, 'tour_stop', closedStop({ services: [service('OPEN', 'planned'), service('DONE', 'failed'), service('OFF', 'cancelled'), service('LATER', 'in_progress')] }), 'driver', 'T2')

    expect((await f.summary()).anomalies.open_services).toEqual(['LATER', 'OPEN'])

    const stop = (await f.delivery.repository.stop('T2', 'S-T2'))!
    await f.delivery.commands.closeService(stop, stop.services[0], 'completed', null)
    expect((await f.summary()).anomalies.open_services).toEqual(['LATER'])
  })

  it('compte les activités ouvertes liées à la tournée, pas les autres', async () => {
    const f = await setup()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { driverActivities: [
      activityRow('a1', 'waiting', '2026-11-01T08:00:00Z', null, { tourId: 'T2' }),
      activityRow('a2', 'break', '2026-11-01T08:00:00Z', null),
    ] }, 'driver'))

    expect((await f.summary()).anomalies.open_activities).toEqual(['Attente'])
  })

  it('ne dit plus « retour non déclaré » quand la fin du déchargement est en attente d’envoi', async () => {
    const f = await setup()
    await f.returns.commands.submit((await f.returns.repository.inventory('T2'))!, 'Gardés pour demain')

    const summary = await f.summary()
    expect(summary.returnStep).toBe('pending')
    expect(summary.anomalies.return_not_submitted).toBeUndefined()
  })

  it('un colis d’un retour clos n’est plus dans le camion : il n’est pas retrouvé', async () => {
    const f = await setup()
    await f.tour('T2', { return: { submittedAt: '2026-11-01T08:00:00Z', reconciledAt: '2026-11-01T09:00:00Z' } })

    const { anomalies } = await f.summary()
    expect(anomalies).toEqual({ missing: ['R-1', 'R-2', 'R-3', 'R-6'] })
  })
})
