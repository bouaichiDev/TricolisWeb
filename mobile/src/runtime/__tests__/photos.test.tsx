import { DiskFull, MediaTooLarge } from '@/offline/mediaErrors'

import { storePhoto } from '../photos'

const mockKeep = jest.fn(async (uri: string) => ({ path: `kept:${uri}`, sha256: 'sha' }))
const mockFile = { exists: true, delete: jest.fn() }
const mockSpace = { available: 1024 * 1024 * 1024 }
const mockImage = { width: 4032, height: 3024, saveAsync: jest.fn(async () => ({ uri: 'file:///cache/small.jpg' })) }
const mockContext = { resize: jest.fn(), renderAsync: jest.fn(async () => mockImage) }

jest.mock('../secureMedia', () => ({ secureMedia: () => ({ keep: mockKeep }) }))
jest.mock('expo-file-system', () => ({
  File: jest.fn(() => mockFile),
  Directory: jest.fn(),
  Paths: { get availableDiskSpace() { return mockSpace.available }, document: {} },
}))
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: () => mockContext }, SaveFormat: { JPEG: 'jpeg' } }))

describe('ranger une photo', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockSpace.available = 1024 * 1024 * 1024
    mockImage.width = 4032
    mockImage.height = 3024
    mockContext.renderAsync.mockImplementation(async () => mockImage)
  })

  it('réduit à 2048 px au plus et recompresse avant l’empreinte, et efface l’original', async () => {
    await storePhoto('file:///camera/p.jpg')

    expect(mockContext.resize).toHaveBeenCalledWith({ width: 2048 })
    expect(mockImage.saveAsync).toHaveBeenCalledWith({ compress: 0.7, format: 'jpeg' })
    expect(mockKeep).toHaveBeenCalledWith('file:///cache/small.jpg', 'jpg')
    expect(mockFile.delete).toHaveBeenCalled()
  })

  it('une photo déjà petite n’est pas recompressée une seconde fois', async () => {
    mockImage.width = 1600
    mockImage.height = 1200

    await storePhoto('file:///camera/p.jpg')

    expect(mockContext.resize).not.toHaveBeenCalled()
    expect(mockKeep).toHaveBeenCalledWith('file:///camera/p.jpg', 'jpg')
  })

  it('une réduction qui échoue garde la photo d’origine : une preuve lourde vaut mieux qu’une preuve perdue', async () => {
    mockContext.renderAsync.mockRejectedValue(new Error('natif'))

    await storePhoto('file:///camera/p.jpg')

    expect(mockKeep).toHaveBeenCalledWith('file:///camera/p.jpg', 'jpg')
  })

  it('une photo qui ne peut pas être gardée ne laisse aucune copie en clair : rien ne la cite, et l’écran dit de la reprendre', async () => {
    mockSpace.available = 1024

    await expect(storePhoto('file:///camera/p.jpg')).rejects.toBeInstanceOf(DiskFull)

    expect(mockKeep).not.toHaveBeenCalled()
    expect(mockFile.delete).toHaveBeenCalledTimes(1)
  })

  it('un coffre qui échoue efface aussi la photo réduite', async () => {
    mockKeep.mockRejectedValueOnce(new Error('coffre'))

    await expect(storePhoto('file:///camera/p.jpg')).rejects.toThrow('coffre')

    // L'original après la réduction, puis la copie réduite.
    expect(mockFile.delete).toHaveBeenCalledTimes(2)
  })

  it('une signature en PNG n’est ni réduite ni recompressée', async () => {
    await storePhoto('file:///cache/sig.png', 'png')

    expect(mockContext.renderAsync).not.toHaveBeenCalled()
    expect(mockKeep).toHaveBeenCalledWith('file:///cache/sig.png', 'png')
  })

  it('presque plus de place : le dit avant d’écrire', async () => {
    mockSpace.available = 1024

    await expect(storePhoto('file:///camera/p.jpg')).rejects.toBeInstanceOf(DiskFull)
    expect(mockKeep).not.toHaveBeenCalled()
  })

  it('laisse remonter une photo trop lourde', async () => {
    mockKeep.mockRejectedValueOnce(new MediaTooLarge(11))

    await expect(storePhoto('file:///camera/p.jpg')).rejects.toBeInstanceOf(MediaTooLarge)
  })
})
