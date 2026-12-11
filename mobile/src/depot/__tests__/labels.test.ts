import { LocationRepository } from '@/depot/locations/repository'
import { PalletCommands } from '@/depot/pallets/commands'
import { PalletRepository } from '@/depot/pallets/repository'
import { ProvisionalCommands } from '@/depot/provisional/commands'
import { StockRepository } from '@/depot/stock/repository'
import { bluetoothAdapter, networkAdapter, systemAdapter } from '@/labels/adapters'
import { modules, printable } from '@/labels/code128'
import { LABEL_FORMATS, labelHtml, labelProblem } from '@/labels/document'
import { LABEL_PRINT, LabelHistory } from '@/labels/history'
import { labelContent } from '@/labels/sources'
import { Outbox } from '@/offline/outbox'
import { stockDb } from '@/testing/stockDb'

// Valeurs calculées par le serveur (`Code128::modules`) : l'appareil encode exactement pareil.
const SERVER_B1 = '11010010000100010110001001101110010011100110110010010001100011101011'
const SERVER_PROVISIONAL = '110100100001101110001011000101110100010001101001101110011101110110100110111001010001100010001011000100010001101001110011011001110010110010111001100100111011011100100110111001001100011101011'

describe('étiquettes', () => {
  it('encode le Code 128 comme le serveur, et refuse un code non imprimable', () => {
    expect(modules('B-1')).toBe(SERVER_B1)
    expect(modules('TRC-P-ABC12345')).toBe(SERVER_PROVISIONAL)
    expect(printable('B-1')).toBe(true)
    expect(printable('Colis-é')).toBe(false)
    expect(labelProblem({ kind: 'package', subjectId: 'x', code: 'é', title: '', lines: [] })).toMatch(/non imprimables/)
  })

  it('produit une étiquette HTML autonome, au format choisi, texte échappé', () => {
    const html = labelHtml({ kind: 'package', subjectId: 'KB-1', code: 'B-1', title: 'Colis', lines: ['<IKEA>'] }, '100x50')
    expect(html).toContain('size: 100mm 50mm')
    expect(html).toContain('<rect')
    expect(html).toContain('&#60;IKEA&#62;')
    // Aucune ressource distante (seul l'espace de noms SVG porte une URL, jamais chargée).
    expect(html).not.toMatch(/src=|url\(|<link|<script/)
  })

  it('lit le contenu d’un colis, d’une palette, d’un emplacement et d’un colis sans fiche, sans rien créer', async () => {
    const { db } = await stockDb()
    const sources = { stock: new StockRepository(db), pallets: new PalletRepository(db), locations: new LocationRepository(db), outbox: new Outbox(db) }
    const palletId = await new PalletCommands(db).create('D1')
    const { id, barcode } = await new ProvisionalCommands(db).create('D1', { condition: 'intact', reason: 'Sans fiche', externalCode: 'EXT-9' })

    expect(await labelContent('package', 'KB-1', 'D1', sources)).toMatchObject({ code: 'B-1', title: 'Colis', lines: expect.arrayContaining(['IKEA', 'Commande CMD-42']) })
    expect((await labelContent('pallet', palletId, 'D1', sources))?.code).toMatch(/^PAL-/)
    expect((await labelContent('location', 'L1', 'D1', sources))?.code).toBe('LOC-A01')
    expect(await labelContent('provisional', id, 'D1', sources)).toMatchObject({ code: barcode, lines: ['Code externe EXT-9'] })
    expect(await labelContent('package', 'inconnu', 'D1', sources)).toBeNull()
  })

  it('ne simule aucune impression matérielle : Bluetooth et réseau disent pourquoi ils sont indisponibles', async () => {
    expect(bluetoothAdapter.availability()).toMatchObject({ ok: false, reason: expect.stringMatching(/Modèle d’imprimante non communiqué/) })
    expect(networkAdapter.availability().ok).toBe(false)
    await expect(bluetoothAdapter.print('<html/>', '100x50')).rejects.toThrow(/Modèle/)
    const sent: string[] = []
    const system = systemAdapter(async (html) => { sent.push(html) }, LABEL_FORMATS)
    expect(await system.print('<html/>', '60x40')).toBe('dispatched')
    expect(sent).toEqual(['<html/>'])
  })

  it('trace chaque impression et chaque échec, sans toucher au colis', async () => {
    const { db } = await stockDb()
    const history = new LabelHistory(db)
    const content = { kind: 'package' as const, subjectId: 'KB-1', code: 'B-1', title: 'Colis', lines: [] }
    await history.record('D1', content, '100x50', 'damaged_barcode', 'system', 'dispatched')
    await history.record('D1', content, '100x50', 'reprint', 'bluetooth', 'failed', 'Modèle d’imprimante non communiqué')

    const operations = await new Outbox(db).ofTypes(undefined, [LABEL_PRINT], ['pending'])
    expect(operations.map((operation) => [operation.payload.reason, operation.payload.outcome])).toEqual([['damaged_barcode', 'dispatched'], ['reprint', 'failed']])
  })
})
