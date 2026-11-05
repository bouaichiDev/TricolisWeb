import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native'

import { DraftStore } from '@/driver/resume/drafts'
import { ResumeRepository } from '@/driver/resume/repository'
import { bootTarget } from '@/driver/resume/resumable'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { StopScreen } from '../StopScreen'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(async () => 'file:///tmp/signature.png') }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn(async () => ({ path: 'file:///docs/sig.png', sha256: 'a'.repeat(64) })) }))

const OWNER = { userId: 'U1', organizationId: 'O1' }
const DRIVER = profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] })

/** Un lancement de l'application : de nouveaux services sur le même fichier SQLite, comme après une fermeture complète. Aucun réseau. */
async function launch(db: Db, driver: Awaited<ReturnType<typeof driverDb>>, account = DRIVER) {
  const drafts = new DraftStore(db)
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: account }],
    driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery,
    referentials: await new EntityCache(db).referential(),
    drafts, resume: new ResumeRepository(db, drafts),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return fake
}

async function startAndType(db: Db, driver: Awaited<ReturnType<typeof driverDb>>) {
  const first = await launch(db, driver)
  await render(<AppProvider services={first.services}><StopScreen tourId="T1" stopId="S-T1" /></AppProvider>)
  await fireEvent.press(await screen.findByTestId('stop-arrive'))
  await fireEvent.press(await screen.findByTestId('start-SV2'))
  await fireEvent.press(await screen.findByTestId('end-SV2'))
  await fireEvent.changeText(await screen.findByTestId('item-L1-done'), '1')
  await fireEvent.changeText(screen.getByTestId('item-L1-missing'), '1')
  await fireEvent.changeText(screen.getByTestId('item-L1-reason'), 'Une porte manque')
  // L'écriture du brouillon est faite avant la fermeture : c'est elle que l'on attend, pas un délai.
  await waitFor(async () => expect((await new DraftStore(db).get(OWNER, 'execution', 'SV2'))?.data).toMatchObject({ items: { L1: { done: '1', missing: '1', reason: 'Une porte manque' } } }))
  await act(async () => { await screen.unmount() })
}

describe('reprise après une fermeture complète', () => {
  it('retrouve la prestation, son début et la saisie en cours, sans réseau', async () => {
    const db = openNodeDb()
    const driver = await driverDb(db)
    await startAndType(db, driver)

    const second = await launch(db, driver)
    const plan = await second.services.resume.plan(OWNER)
    expect(plan.activities).toHaveLength(1)
    expect(plan.activities[0]).toMatchObject({ serviceId: 'SV2', sheet: 'execution', provisional: true })
    expect(bootTarget(plan)).toBe('/driver/stop/S-T1?tour=T1&service=SV2&sheet=execution')

    await render(<AppProvider services={second.services}><StopScreen tourId="T1" stopId="S-T1" resume={{ serviceId: 'SV2', sheet: 'execution' }} /></AppProvider>)

    expect(await screen.findByTestId('item-L1-done')).toHaveDisplayValue('1')
    expect(screen.getByTestId('item-L1-missing')).toHaveDisplayValue('1')
    expect(screen.getByTestId('item-L1-reason')).toHaveDisplayValue('Une porte manque')
    // Sous la feuille, la prestation reste en cours, chronométrée depuis le début enregistré, provisoire tant qu'elle n'est pas envoyée.
    const running = within(screen.getByTestId('running-SV2'))
    expect(running.getByText('Début enregistré sur l’appareil, en attente d’envoi')).toBeOnTheScreen()
    expect(running.getByTestId('chrono-SV2')).toHaveProp('accessibilityLabel', expect.stringMatching(/^Temps écoulé : \d+ min$/))
  })

  it('le début enregistré n’est écrit qu’une fois, même après un second appui ou un redémarrage', async () => {
    const db = openNodeDb()
    const driver = await driverDb(db)
    await startAndType(db, driver)
    const stop = (await driver.delivery.repository.stop('T1', 'S-T1'))!

    await driver.delivery.commands.startService(stop, stop.services.find((service) => service.id === 'SV2')!)

    const starts = (await new Outbox(db).forTarget(undefined, { type: 'tour', id: 'T1' }, ['pending'])).filter((operation) => operation.type === 'tour.service.start')
    expect(starts).toHaveLength(1)
  })

  it('enregistrer la fin efface le brouillon : rien n’est rouvert au lancement suivant', async () => {
    const db = openNodeDb()
    const driver = await driverDb(db)
    await startAndType(db, driver)

    const second = await launch(db, driver)
    await render(<AppProvider services={second.services}><StopScreen tourId="T1" stopId="S-T1" resume={{ serviceId: 'SV2', sheet: 'execution' }} /></AppProvider>)
    await screen.findByTestId('item-L1-done')
    await fireEvent.changeText(screen.getByTestId('item-L1-done'), '2')
    await fireEvent.changeText(screen.getByTestId('item-L1-missing'), '0')
    await fireEvent.changeText(screen.getByTestId('item-L2-done'), '1')
    await fireEvent.press(screen.getByTestId('execution-save'))
    await waitFor(async () => expect(await new DraftStore(db).get(OWNER, 'execution', 'SV2')).toBeNull())

    expect((await second.services.resume.plan(OWNER)).activities).toEqual([])
  })

  it('un autre compte ne voit ni ne rouvre l’activité d’un autre', async () => {
    const db = openNodeDb()
    const driver = await driverDb(db)
    await startAndType(db, driver)

    expect(await new DraftStore(db).list({ userId: 'U2', organizationId: 'O1' })).toEqual([])
    expect(await new DraftStore(db).list({ userId: 'U1', organizationId: 'O2' })).toEqual([])
  })
})
