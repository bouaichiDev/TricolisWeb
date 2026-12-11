import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { PalletCommands } from '@/depot/pallets/commands'
import { PalletRepository } from '@/depot/pallets/repository'
import { DepotClaimCommands } from '@/depot/claims/commands'
import { ReceptionCommands } from '@/depot/receptions/commands'
import { ReceptionRepository } from '@/depot/receptions/repository'
import { StockCommands } from '@/depot/stock/commands'
import { StockRepository } from '@/depot/stock/repository'
import { TourCommands } from '@/depot/tours/commands'
import { TourRepository } from '@/depot/tours/repository'
import { DeliveryCommands } from '@/driver/delivery/commands'
import { DeliveryRepository } from '@/driver/delivery/repository'
import { DriverCommands } from '@/driver/tours/commands'
import { DriverRepository } from '@/driver/tours/repository'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { OutboxIssues } from '@/offline/outboxIssues'
import { type FileSystem, SecureFiles } from '@/offline/secureFiles'
import { SyncEngine } from '@/offline/syncEngine'
import { openNodeDb } from '@/offline/testing/nodeDb'
import type { SyncTransport } from '@/offline/transport'
import { TransportError } from '@/offline/transport'
import { MediaVault } from '@/offline/vault'

/** Un réseau qu'on coupe : hors ligne, tout échoue comme un vrai réseau, et chaque appel passe par `before`. */
export class SwitchableNetwork implements SyncTransport {
  online = true
  /** Appelé avant chaque demande ; peut lever pour simuler une coupure à cet instant. */
  before: ((call: 'push' | 'media' | 'bootstrap' | 'changes', detail?: string) => void) | null = null
  /** Appelé après chaque demande réussie côté serveur, avant que la réponse arrive. */
  after: ((call: 'push' | 'media' | 'bootstrap' | 'changes') => void) | null = null

  constructor(private readonly server: SyncTransport) {}

  private check(call: 'push' | 'media' | 'bootstrap' | 'changes', detail?: string): void {
    if (!this.online) throw new TransportError('network', 'mode avion')
    this.before?.(call, detail)
  }

  async push(...args: Parameters<SyncTransport['push']>) {
    this.check('push')
    const answer = await this.server.push(...args)
    this.after?.('push')
    return answer
  }

  async uploadMedia(...args: Parameters<SyncTransport['uploadMedia']>) {
    this.check('media', args[0].sha256)
    const answer = await this.server.uploadMedia(...args)
    this.after?.('media')
    return answer
  }

  async bootstrap(...args: Parameters<SyncTransport['bootstrap']>) {
    this.check('bootstrap')
    const answer = await this.server.bootstrap(...args)
    this.after?.('bootstrap')
    return answer
  }

  async changes(...args: Parameters<SyncTransport['changes']>) {
    this.check('changes')
    const answer = await this.server.changes(...args)
    this.after?.('changes')
    return answer
  }
}

/** Le disque de l'appareil : survit au redémarrage, comme la base. */
export function memoryDisk() {
  const files = new Map<string, Uint8Array>()
  const disk: FileSystem & { files: Map<string, Uint8Array>; deleted: string[] } = {
    files,
    deleted: [],
    read: async (path) => { const bytes = files.get(path); if (!bytes) throw new Error(`absent : ${path}`); return bytes },
    write: async (path, bytes) => { files.set(path, bytes) },
    move: async (from, to) => { files.set(to, files.get(from)!); files.delete(from) },
    remove: async (path) => { if (files.delete(path) && path.includes('/media/')) disk.deleted.push(path) },
    exists: async (path) => files.has(path),
    list: async (directory) => [...files.keys()].filter((path) => path.startsWith(`${directory}/`)).map((path) => ({ path, modifiedAt: 0 })),
  }
  return disk
}

const digest = async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const DIRS = { media: 'docs/media', temp: 'cache/upload' }

interface DeviceOptions {
  file?: string
  scopes?: string[]
  disk?: ReturnType<typeof memoryDisk>
  keys?: { value: string | null }
  /** Une base qu'on peut « tuer » (`killable`) : les écritures s'arrêtent net, comme un arrêt brutal. */
  wrap?: (db: Db) => Db
}

/**
 * Un appareil complet pour les scénarios : une vraie base sur fichier, les vraies
 * commandes et lectures, le vrai moteur, le vrai coffre sur un disque en mémoire.
 * `restart` ferme la base et rouvre le même fichier : ce qui n'est pas écrit est perdu.
 */
export async function fieldDevice(server: SyncTransport, options: DeviceOptions = {}) {
  const file = options.file ?? join(mkdtempSync(join(tmpdir(), 'tricolis-')), 'device.db')
  const raw = openNodeDb(file)
  await migrate(raw)
  const db = options.wrap ? options.wrap(raw) : raw
  const network = new SwitchableNetwork(server)
  const state = { scopes: options.scopes ?? ['driver'] }
  const disk = options.disk ?? memoryDisk()
  const keys = options.keys ?? { value: null }
  const secure = new SecureFiles(
    disk,
    new MediaVault({ get: async () => keys.value, set: async (value) => { keys.value = value } }, (size) => new Uint8Array(randomBytes(size))),
    digest, DIRS,
  )

  return {
    file, db, network, state, disk, keys, secure,
    outbox: new Outbox(db), media: new MediaStore(db), cache: new EntityCache(db), issues: new OutboxIssues(db),
    engine: new SyncEngine({
      db, transport: network, scopes: () => state.scopes,
      fileExists: (path) => secure.exists(path), deleteFile: (path) => secure.remove(path), openMedia: (path) => secure.open(path),
    }),
    driver: { repository: new DriverRepository(db), commands: new DriverCommands(db) },
    delivery: { repository: new DeliveryRepository(db), commands: new DeliveryCommands(db) },
    stock: { repository: new StockRepository(db), commands: new StockCommands(db) },
    tours: { repository: new TourRepository(db), commands: new TourCommands(db) },
    receptions: { repository: new ReceptionRepository(db), commands: new ReceptionCommands(db), claims: new DepotClaimCommands(db) },
    pallets: { repository: new PalletRepository(db), commands: new PalletCommands(db) },
    close: () => raw.close(),
    restart: () => {
      raw.close()
      return fieldDevice(server, { file, scopes: state.scopes, disk, keys })
    },
  }
}

/** Un arrêt brutal : passé `kill`, plus rien n'atteint la base. */
export function killable() {
  const control = { killed: false, kill: () => { control.killed = true } }
  const dead = () => Promise.reject(new Error('application tuée'))
  const guard = (db: Db): Db => ({
    exec: (sql) => (control.killed ? dead() : db.exec(sql)),
    run: (sql, params) => (control.killed ? dead() : db.run(sql, params)),
    all: (sql, params) => (control.killed ? dead() : db.all(sql, params)),
    first: (sql, params) => (control.killed ? dead() : db.first(sql, params)),
    transaction: (work) => (control.killed ? dead() : db.transaction((tx) => work(guard(tx)))),
  })
  return { control, guard }
}

/** Les réglages de chargement et de retour servis par le serveur. */
export const driverSettings = {
  loading: { ready: 'prepared', loaded: 'loaded' }, departure: { target: 'in_progress' }, preparation: { pending: 'pending', ready: 'prepared' },
  delivery: { delivered: 'delivered', outcomes: ['delivered', 'refused', 'not_delivered'], serviceOutcomes: [], serviceFinal: [] },
  returns: { returnable: ['loaded', 'refused', 'not_delivered'], unloaded: 'unloaded', returned: 'returned', terminalTourStatuses: ['completed', 'cancelled'], departedTourStatuses: ['in_progress', 'completed'], conditions: [] },
}

/** Mesure en clair sur Node, jamais un appareil : `SCENARIO_TIMINGS=1` les écrit. */
export async function timed<T>(label: string, work: () => Promise<T>): Promise<T> {
  const started = performance.now()
  const result = await work()
  if (process.env.SCENARIO_TIMINGS) process.stdout.write(`[mesure Node] ${label} : ${(performance.now() - started).toFixed(0)} ms\n`)
  return result
}
