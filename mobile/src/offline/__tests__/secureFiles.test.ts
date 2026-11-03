import { createHash, randomBytes } from 'node:crypto'

import { MediaKeyLost, MediaTemporarilyUnavailable, MediaTooLarge } from '../mediaErrors'
import { type FileSystem, MAX_MEDIA_BYTES, SecureFiles } from '../secureFiles'
import { type KeyStore, MediaVault } from '../vault'

const random = (size: number) => new Uint8Array(randomBytes(size))
const digest = async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const photo = new TextEncoder().encode('JFIF photo')

function memoryKeys(): KeyStore & { value: string | null } {
  const store = { value: null as string | null, get: async () => store.value, set: async (value: string) => { store.value = value } }
  return store
}

function memoryFs() {
  const files = new Map<string, Uint8Array>()
  const fs: FileSystem & { files: Map<string, Uint8Array>; failWrite: (path: string) => boolean; writes: string[] } = {
    files,
    failWrite: () => false,
    writes: [],
    read: async (path) => { const bytes = files.get(path); if (!bytes) throw new Error(`absent : ${path}`); return bytes },
    write: async (path, bytes) => {
      fs.writes.push(path)
      if (fs.failWrite(path)) {
        files.set(path, bytes.slice(0, 2)) // Disque plein : un fichier à moitié écrit.
        throw new Error('ENOSPC: no space left on device')
      }
      files.set(path, bytes)
    },
    move: async (from, to) => { files.set(to, files.get(from)!); files.delete(from) },
    remove: async (path) => { files.delete(path) },
    exists: async (path) => files.has(path),
    list: async (directory) => [...files.keys()].filter((path) => path.startsWith(`${directory}/`)).map((path) => ({ path, modifiedAt: 0 })),
  }
  return fs
}

function setup(dirs = { media: 'docs/media', temp: 'cache/upload' }, fs = memoryFs(), keys = memoryKeys()) {
  const vault = new MediaVault(keys, random, async () => (await fs.list(dirs.media)).some((file) => file.path.endsWith('.enc')))
  return { fs, keys, vault, files: new SecureFiles(fs, vault, digest, dirs) }
}

describe('écriture atomique d’un média', () => {
  it('passe par un fichier temporaire, déplacé une fois complet', async () => {
    const { fs, files } = setup()
    fs.files.set('cam/p.jpg', photo)

    const kept = await files.keep('cam/p.jpg', 'jpg')

    expect(fs.writes).toEqual([`${kept.path}.tmp`])
    expect([...fs.files.keys()]).toEqual([kept.path])
  })

  it('disque plein : aucun fichier à moitié écrit ne passe pour bon, et la photo d’origine reste', async () => {
    const { fs, files } = setup()
    fs.files.set('cam/p.jpg', photo)
    fs.failWrite = () => true
    const path = `docs/media/${await digest(photo)}.jpg.enc`

    await expect(files.keep('cam/p.jpg', 'jpg')).rejects.toThrow('ENOSPC')

    expect(await fs.exists(path)).toBe(false)
    expect(await fs.exists(`${path}.tmp`)).toBe(false)
    expect(await fs.exists('cam/p.jpg')).toBe(true)
  })

  it('refuse d’emblée un fichier au-delà de la limite du serveur', async () => {
    const { fs, files } = setup()
    fs.files.set('cam/big.jpg', new Uint8Array(MAX_MEDIA_BYTES + 1))

    await expect(files.keep('cam/big.jpg', 'jpg')).rejects.toBeInstanceOf(MediaTooLarge)
    expect(await fs.exists('cam/big.jpg')).toBe(true)
    expect(MAX_MEDIA_BYTES).toBe(10 * 1024 * 1024)
  })
})

describe('chemins après une mise à jour (iOS change le dossier de l’application)', () => {
  it('un média écrit dans l’ancien dossier se retrouve dans le dossier courant', async () => {
    const before = setup({ media: 'file:///old-uuid/Documents/media', temp: 'cache/upload' })
    before.fs.files.set('cam/p.jpg', photo)
    const kept = await before.files.keep('cam/p.jpg', 'jpg')
    const sealed = before.fs.files.get(kept.path)!

    const fs = memoryFs()
    fs.files.set(`file:///new-uuid/Documents/media/${kept.sha256}.jpg.enc`, sealed)
    const after = setup({ media: 'file:///new-uuid/Documents/media', temp: 'cache/upload' }, fs, before.keys)

    expect(await after.files.exists(kept.path)).toBe(true)
    const opened = await after.files.open(kept.path)
    expect(Buffer.from(fs.files.get(opened.uri)!).equals(Buffer.from(photo))).toBe(true)
    await opened.release()

    await after.files.remove(kept.path)
    expect(fs.files.size).toBe(0)
  })

  it('un chemin hors du dossier des médias ne bouge pas', () => {
    const { files } = setup({ media: 'file:///new/media', temp: 't' })

    expect(files.current('file:///cache/autre/a.jpg')).toBe('file:///cache/autre/a.jpg')
    expect(files.current('file:///old/media/a.jpg')).toBe('file:///new/media/a.jpg')
  })
})

describe('ouverture pour l’envoi', () => {
  it('rend la taille en clair, pour les compteurs', async () => {
    const { fs, files } = setup()
    fs.files.set('cam/p.jpg', photo)
    const kept = await files.keep('cam/p.jpg', 'jpg')

    expect((await files.open(kept.path)).size).toBe(photo.length)
  })

  it('disque plein à la copie en clair : panne passagère, jamais un fichier déclaré illisible', async () => {
    const { fs, files } = setup()
    fs.files.set('cam/p.jpg', photo)
    const kept = await files.keep('cam/p.jpg', 'jpg')
    fs.failWrite = () => true

    await expect(files.open(kept.path)).rejects.toBeInstanceOf(MediaTemporarilyUnavailable)
  })

  it('un fichier altéré reste une erreur qui le déclare illisible', async () => {
    const { fs, files } = setup()
    fs.files.set('cam/p.jpg', photo)
    const kept = await files.keep('cam/p.jpg', 'jpg')
    fs.files.get(kept.path)![20] ^= 1

    await expect(files.open(kept.path)).rejects.not.toBeInstanceOf(MediaTemporarilyUnavailable)
  })
})

describe('clé du coffre perdue', () => {
  async function withSealedFile() {
    const context = setup()
    context.fs.files.set('cam/p.jpg', photo)
    const kept = await context.files.keep('cam/p.jpg', 'jpg')
    return { ...context, kept }
  }

  it('ne crée pas une nouvelle clé en silence quand des fichiers chiffrés existent', async () => {
    const { fs, keys, kept } = await withSealedFile()
    keys.value = null
    const restarted = setup({ media: 'docs/media', temp: 'cache/upload' }, fs, keys)

    await expect(restarted.files.open(kept.path)).rejects.toBeInstanceOf(MediaKeyLost)
    fs.files.set('cam/q.jpg', new TextEncoder().encode('autre photo'))
    await expect(restarted.files.keep('cam/q.jpg', 'jpg')).rejects.toBeInstanceOf(MediaKeyLost)
    expect(keys.value).toBeNull()
    expect(await restarted.vault.keyLost()).toBe(true)
  })

  it('le choix explicite de repartir crée une nouvelle clé : les nouvelles photos passent, les anciennes restent illisibles', async () => {
    const { fs, keys, kept } = await withSealedFile()
    keys.value = null
    const restarted = setup({ media: 'docs/media', temp: 'cache/upload' }, fs, keys)

    await restarted.vault.renewKey()

    expect(await restarted.vault.keyLost()).toBe(false)
    fs.files.set('cam/q.jpg', new TextEncoder().encode('autre'))
    await expect(restarted.files.keep('cam/q.jpg', 'jpg')).resolves.toBeDefined()
    await expect(restarted.files.open(kept.path)).rejects.not.toBeInstanceOf(MediaTemporarilyUnavailable)
  })

  it('sans aucun fichier chiffré, la première clé se crée comme avant', async () => {
    const { fs, keys, files } = setup()
    fs.files.set('cam/p.jpg', photo)

    await files.keep('cam/p.jpg', 'jpg')

    expect(keys.value).not.toBeNull()
  })

  it('un trousseau indisponible est une panne passagère, jamais une clé perdue, et se rattrape', async () => {
    const { fs, keys, kept } = await withSealedFile()
    const stored = keys.value
    const locked = { get: async () => { if (fail) throw new Error('verrouillé'); return stored }, set: keys.set }
    let fail = true
    const vault = new MediaVault(locked, random, async () => true)
    const files = new SecureFiles(fs, vault, digest, { media: 'docs/media', temp: 'cache/upload' })

    await expect(files.open(kept.path)).rejects.toBeInstanceOf(MediaTemporarilyUnavailable)

    fail = false
    await expect(files.open(kept.path)).resolves.toBeDefined()
  })
})
