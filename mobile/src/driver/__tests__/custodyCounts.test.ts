import { openNodeDb } from '@/offline/testing/nodeDb'
import { completionDb } from '@/testing/completionDb'
import { driverDb } from '@/testing/driverDb'
import { tourLine } from '@/testing/toursDb'

/**
 * `tourPackages.custody`, servi au nouveau chauffeur d'une tournée réaffectée (`DriverLines`, `TruckCustody`) :
 * `stranded`, le colis est resté chez le précédent ; `transfer`, même camion, à scanner pour le reprendre.
 */
const STRANDED = { preparation: 'loaded', custody: 'stranded' }
const TRANSFER = { preparation: 'loaded', custody: 'transfer' }

async function withLines(lines: ReturnType<typeof tourLine>[]) {
  const f = await completionDb(openNodeDb())
  await f.db.transaction((tx) => f.cache.applyRows(tx, { tourPackages: lines }, 'driver'))
  return f
}

describe('un colis resté chez le chauffeur précédent', () => {
  it('n’entre dans aucun compte du manifeste ; un colis à transférer compte comme chargé', async () => {
    const driver = await driverDb(openNodeDb())
    await driver.db.transaction((tx) => driver.cache.applyRows(tx, { tourPackages: [tourLine('OSP8', 'T1', 'B-8', STRANDED), tourLine('OSP9', 'T1', 'B-9', TRANSFER)] }, 'driver'))

    expect((await driver.view()).manifest).toMatchObject({ total: 4, loaded: 2, toLoad: 1, notReady: 1, stranded: 1 })
  })

  it('n’est ni à livrer, ni à décharger, ni parmi ceux qui restent dans le camion', async () => {
    const f = await withLines([tourLine('OSP8', 'T2', 'R-8', STRANDED), tourLine('OSP9', 'T2', 'R-9', TRANSFER)])
    const inventory = (await f.returns.repository.inventory('T2'))!
    const codes = (lines: typeof inventory.lines) => lines.map((line) => line.package.barcode)

    expect(codes(inventory.stranded)).toEqual(['R-8'])
    expect(codes(inventory.groups.toDeliver)).toEqual(['R-1', 'R-9'])
    expect(codes(inventory.remaining)).not.toContain('R-8')
    expect(f.returns.repository.find(inventory, 'R-8').kind).toBe('notInTruck')
    expect(f.returns.repository.find(inventory, 'R-9').kind).toBe('ok')
  })

  it('ne figure pas dans les anomalies de la clôture', async () => {
    const f = await withLines([tourLine('OSP8', 'T2', 'R-8', STRANDED)])

    expect((await f.summary()).anomalies.on_truck).toEqual(['R-1'])
  })

  it('n’est pas dit « non retrouvé » une fois le retour clos', async () => {
    const f = await withLines([tourLine('OSP8', 'T2', 'R-8', STRANDED)])
    await f.tour('T2', { return: { submittedAt: '2026-10-31T18:00:00Z', reconciledAt: '2026-10-31T18:30:00Z' } })

    expect((await f.summary()).anomalies.missing).not.toContain('R-8')
  })
})
