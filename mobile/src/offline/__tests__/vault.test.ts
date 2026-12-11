import { createHash, randomBytes } from 'node:crypto'

import { type FileSystem, SecureFiles } from '../secureFiles'
import { type KeyStore, MediaVault } from '../vault'

const random = (size: number) => new Uint8Array(randomBytes(size))
const digest = async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

function memoryKeys(): KeyStore & { value: string | null } {
  const store = { value: null as string | null, get: async () => store.value, set: async (value: string) => { store.value = value } }
  return store
}

function memoryFs(): FileSystem & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>()
  return {
    files,
    read: async (path) => { const bytes = files.get(path); if (!bytes) throw new Error(`absent : ${path}`); return bytes },
    write: async (path, bytes) => { files.set(path, bytes) },
    move: async (from, to) => { files.set(to, files.get(from)!); files.delete(from) },
    remove: async (path) => { files.delete(path) },
    exists: async (path) => files.has(path),
    list: async () => [],
  }
}

const photo = new TextEncoder().encode('JFIF photo du constat — données personnelles du destinataire')

describe('la première clé du coffre', () => {
  it('deux chiffrements simultanés partagent une seule clé : aucun fichier scellé par une clé perdue', async () => {
    const keys = memoryKeys()
    const writes: string[] = []
    const store: KeyStore = { get: keys.get, set: async (value) => { writes.push(value); await keys.set(value) } }
    const vault = new MediaVault(store, random)
    const [a, b] = await Promise.all([vault.encrypt(new Uint8Array([1])), vault.encrypt(new Uint8Array([2]))])

    expect(writes).toHaveLength(1)
    const again = new MediaVault(store, random)
    expect([...await again.decrypt(a)]).toEqual([1])
    expect([...await again.decrypt(b)]).toEqual([2])
  })

  it('une lecture en panne du trousseau n’est pas retenue : le geste suivant la retente', async () => {
    const keys = memoryKeys()
    let down = true
    const vault = new MediaVault({ get: async () => { if (down) throw new Error('verrouillé'); return keys.get() }, set: keys.set }, random)

    await expect(vault.encrypt(new Uint8Array([1]))).rejects.toThrow('Trousseau indisponible')
    down = false
    await expect(vault.encrypt(new Uint8Array([1]))).resolves.toBeInstanceOf(Uint8Array)
  })
})

describe('chiffrement local des photos et signatures', () => {
  it('chiffre en AES-GCM : rien en clair, un nonce neuf à chaque fois, et retrouve l’original', async () => {
    const vault = new MediaVault(memoryKeys(), random)

    const [first, second] = [await vault.encrypt(photo), await vault.encrypt(photo)]

    expect(Buffer.from(first).includes(Buffer.from('destinataire'))).toBe(false)
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(false)
    expect(Buffer.from(await vault.decrypt(first)).equals(Buffer.from(photo))).toBe(true)
  })

  it('refuse un fichier altéré, et un fichier chiffré avec une autre clé', async () => {
    const vault = new MediaVault(memoryKeys(), random)
    const sealed = await vault.encrypt(photo)
    sealed[sealed.length - 1] ^= 0x01

    await expect(vault.decrypt(sealed)).rejects.toThrow()
    await expect(new MediaVault(memoryKeys(), random).decrypt(await vault.encrypt(photo))).rejects.toThrow()
  })

  it('crée la clé une seule fois et la retrouve après un redémarrage', async () => {
    const keys = memoryKeys()
    const sealed = await new MediaVault(keys, random).encrypt(photo)
    const created = keys.value

    const afterRestart = new MediaVault(keys, random)

    expect(Buffer.from(await afterRestart.decrypt(sealed)).equals(Buffer.from(photo))).toBe(true)
    expect(keys.value).toBe(created)
  })

  it('ne garde sur l’appareil que la version chiffrée, et efface la copie en clair d’envoi', async () => {
    const fs = memoryFs()
    const files = new SecureFiles(fs, new MediaVault(memoryKeys(), random), digest, { media: 'docs/media', temp: 'cache/upload' })
    fs.files.set('cache/camera/photo.jpg', photo)

    const kept = await files.keep('cache/camera/photo.jpg', 'jpg')

    expect(kept.sha256).toBe(await digest(photo))
    expect([...fs.files.keys()]).toEqual([`docs/media/${kept.sha256}.jpg.enc`])

    const opened = await files.open(kept.path)
    expect(Buffer.from(fs.files.get(opened.uri)!).equals(Buffer.from(photo))).toBe(true)
    await opened.release()
    expect([...fs.files.keys()]).toEqual([kept.path])
  })
})
