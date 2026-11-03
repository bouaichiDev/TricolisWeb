import { ReceptionRepository } from '@/depot/receptions/repository'
import { StockRepository } from '@/depot/stock/repository'
import { Backoff } from '@/offline/backoff'
import { EntityCache } from '@/offline/cache'
import { TransportError } from '@/offline/transport'
import { fieldDevice, killable } from '@/testing/fieldDevice'
import { PagedServer, parcelRow } from '@/testing/pagedServer'

const SCOPE = 'depot:D1'
const PAGE = 500
const LIMIT_PER_MINUTE = 60

/** Mesure en clair sur Node et une vraie SQLite, jamais un appareil : `SCENARIO_TIMINGS=1` l'écrit. */
function note(label: string, value: number, unit: string): void {
  if (process.env.SCENARIO_TIMINGS) process.stdout.write(`[mesure Node] ${label} : ${value.toFixed(0)} ${unit}\n`)
}
const mb = (bytes: number) => bytes / (1024 * 1024)
const id = (n: number) => `P${String(n).padStart(7, '0')}`

/**
 * Un gros dépôt, pages de 500, tout ce qui peut arriver pendant le téléchargement : une
 * coupure, une réponse perdue, deux arrêts de l'application (la nouvelle instance
 * rouvre la même base), des 429 en série à 60 pages par minute, et le serveur qui écrit entre
 * les pages (ajouts avant et après le jeton, mises à jour, suppressions de part et d'autre).
 */
async function download(total: number) {
  const server = new PagedServer(total, PAGE)
  const clock = { ms: 0 }
  // 60 pages par minute : un appareil rapide bute forcément sur le débit, à 300 ms la page.
  const elapse = (ms: number) => { clock.ms += ms }
  server.rateLimit = { perMinute: LIMIT_PER_MINUTE, now: () => clock.ms }
  const pagesTotal = Math.ceil(total / PAGE)
  const at = (share: number) => Math.floor(pagesTotal * share)
  const stops = { cut: at(0.1), lost: at(0.25), killed: at(0.5) }
  const fired = new Set<string>()
  const once = (name: string) => !fired.has(name) && Boolean(fired.add(name))

  const { control, guard } = killable()
  let device = await fieldDevice(server, { scopes: [SCOPE], wrap: guard })
  let lost = false
  const replayed: (string | null)[] = []
  const wire = () => {
    device.network.before = (call) => { if (call === 'bootstrap') elapse(300) }
    device.network.after = (call) => {
      if (call !== 'bootstrap') return
      if (lost) {
        lost = false
        replayed.push(server.served.at(-1) as string)
        throw new TransportError('network', 'réponse perdue')
      }
    }
  }
  wire()

  server.beforePage = (_after, served) => {
    if (served === stops.cut && once('cut')) throw new TransportError('network', 'coupure')
    if (served === stops.lost && once('lost')) lost = true
    if (served === stops.killed && once('kill')) {
      replayed.push(_after)
      control.kill()
    }
  }
  server.afterPage = (served) => {
    if (served === at(0.2)) {
      server.write(parcelRow(`${id(1)}-avant-le-jeton`))
      server.remove(id(5))
      server.remove(id(total - 5))
      server.touch(id(7))
      server.touch(id(total - 7))
    }
    if (served === at(0.6)) server.write(parcelRow('Z-apres-le-jeton'))
  }

  const backoff = new Backoff()
  let peak = 0
  let passes = 0
  let restarts = 0
  const started = performance.now()
  let finished = false
  while (!finished && passes < 2000) {
    passes++
    const report = await device.engine.run().catch(() => null)
    peak = Math.max(peak, process.memoryUsage().rss)
    if (report === null) {
      // L'application est morte en plein passage : elle redémarre, sur la même base.
      restarts++
      control.killed = false
      device = await device.restart()
      wire()
      continue
    }
    // Le délai de reprise du `SyncRunner`, sur l'horloge du débit du serveur.
    if (report.error !== null) elapse(backoff.fail())
    else backoff.succeed()
    finished = report.error === null
  }

  const seconds = (performance.now() - started) / 1000
  return { server, device, passes, restarts, seconds, peak, replayed }
}

describe.each([30_000, 50_000])('scénario : téléchargement reprenable de %d colis', (total) => {
  it('union exacte, aucune page redemandée sauf la dernière non confirmée, balayage correct, écrans utilisables', async () => {
    const before = process.memoryUsage().rss
    const { server, device, passes, restarts, seconds, peak, replayed } = await download(total)
    const cache = new EntityCache(device.db)

    // Le dernier passage a fini le téléchargement avec le curseur de sa première page ; le suivant rattrape depuis lui.
    expect((await device.db.first<{ cursor: string }>('SELECT cursor FROM sync_state WHERE scope = ?', [SCOPE]))?.cursor).toBe(`c${total}`)
    await device.engine.run()
    const shown = await cache.inScope<{ id: string; version: number }>('package', SCOPE)

    expect(shown.map((row) => row.id)).toEqual(server.ids())
    expect(shown.find((row) => row.id === id(7))?.version).toBe(2)
    expect(shown.find((row) => row.id === id(total - 7))?.version).toBe(2)
    expect(shown.map((row) => row.id)).not.toContain(id(5))
    expect(shown.map((row) => row.id)).not.toContain(id(total - 5))
    expect(shown.map((row) => row.id)).toEqual(expect.arrayContaining([`${id(1)}-avant-le-jeton`, 'Z-apres-le-jeton']))
    expect(await device.db.first('SELECT COUNT(*) AS total FROM bootstrap_checkpoints')).toEqual({ total: 0 })

    // Chaque jeton servi une fois, la page 1 comprise, sauf celles dont la réponse n'a jamais été confirmée.
    const counts = new Map<string | null, number>()
    server.served.forEach((token) => counts.set(token, (counts.get(token) ?? 0) + 1))
    const twice = [...counts].filter(([, count]) => count > 1).map(([token]) => token).sort()
    expect(counts.get(null)).toBe(1)
    expect(twice).toEqual([...new Set(replayed)].sort())
    expect(twice.length).toBeLessThanOrEqual(2)
    // À 60 pages par minute, le débit a bien bloqué le téléchargement, plusieurs fois de suite.
    expect(server.refused.length).toBeGreaterThanOrEqual(3)
    expect(restarts).toBeGreaterThanOrEqual(1)

    note(`${total} colis, téléchargement complet avec pannes (${server.served.length} pages servies, ${server.refused.length} refus 429, ${passes} passages, ${restarts} redémarrage)`, seconds * 1000, 'ms')
    note(`${total} colis, mémoire résidente au pic`, mb(peak), 'Mo')
    note(`${total} colis, mémoire résidente ajoutée`, mb(peak - before), 'Mo')

    const stock = new StockRepository(device.db)
    const receptions = new ReceptionRepository(device.db)
    const timed = async (label: string, read: () => Promise<unknown>) => {
      const start = performance.now()
      await read()
      note(`${total} colis, ${label}`, performance.now() - start, 'ms')
    }
    await timed('recherche d’un colis (écran du stock)', () => stock.search('D1', id(total - 10)))
    await timed('liste du stock sans filtre, 50 lignes', () => stock.search('D1', ''))
    await timed('scan d’un code-barres', () => stock.findPackages('D1', `BC-${id(total - 10)}`))
    await timed('fiche d’un colis', () => stock.detail(id(total - 10), 'D1'))
    await timed('liste des réceptions', () => receptions.list('D1'))

    const found = await stock.findPackages('D1', `BC-${id(total - 10)}`)
    expect(found.map((row) => row.id)).toEqual([id(total - 10)])
    device.close()
  }, 300_000)
})

describe('scénario : le dernier retéléchargement interrompu ne touche à rien', () => {
  it('coupé à plusieurs pages différentes, rien n’est balayé tant qu’il n’est pas complet', async () => {
    const server = new PagedServer(3000, PAGE)
    const device = await fieldDevice(server, { scopes: [SCOPE] })
    const cache = new EntityCache(device.db)
    await device.engine.run()
    await device.db.run('UPDATE sync_state SET cursor = NULL')
    server.forget(id(10))
    server.served.length = 0

    for (const pages of [2, 3, 5]) {
      let done = false
      server.beforePage = (_after, served) => {
        if (!done && served === pages) {
          done = true
          throw new TransportError('network', 'coupure')
        }
      }
      await device.engine.run()
      expect(server.served).toHaveLength(pages)
      expect(await cache.get('package', id(10), SCOPE)).not.toBeNull()
    }

    server.beforePage = null
    await device.engine.run()
    expect(server.served).toHaveLength(6)
    expect((await cache.inScope('package', SCOPE)).map((row) => row.id)).toEqual(server.ids())
    device.close()
  }, 60_000)
})
