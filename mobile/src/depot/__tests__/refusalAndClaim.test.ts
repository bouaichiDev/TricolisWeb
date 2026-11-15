import { DEPOT_CLAIM, claimTypes } from '@/depot/claims/commands'
import { CHECK } from '@/depot/receptions/overlay'
import { refusalCauses, refusalProblem } from '@/depot/receptions/refusalReasons'
import { receptionRows } from '@/depot/receptions/selectors'
import { depotAccess } from '@/depot/access'
import { MediaStore } from '@/offline/media'
import type { Referentials } from '@/offline/transport'
import { receptionDb } from '@/testing/receptionDb'

const referentials = (settings: Record<string, unknown>): Referentials => ({ statuses: [], transitions: [], settings })
const refused = (extra: { causeCode?: string | null; comment?: string | null } = {}) => ({ presence: 'received' as const, condition: 'refused' as const, comment: null, ...extra })
const photo = { sha256: 'a'.repeat(64), path: '/p/a.jpg' }

describe('refus d’un colis présenté', () => {
  it('n’ouvre le refus qu’avec `receptions.refuse` en plus du constat', () => {
    expect(depotAccess(['receptions.view', 'receptions.check']).refuse).toBe(false)
    expect(depotAccess(['receptions.view', 'receptions.check', 'receptions.refuse']).refuse).toBe(true)
    expect(depotAccess(['receptions.view', 'receptions.refuse']).refuse).toBe(false)
  })

  it('exige le motif écrit, et le motif codé quand la liste en propose', () => {
    const causes = refusalCauses(referentials({ receptions: { refusalCauses: [{ code: 'wrong_customer', label: 'Client erroné' }, { label: 'sans code' }] } }))

    expect(causes).toEqual([{ code: 'wrong_customer', label: 'Client erroné' }])
    expect(refusalProblem(refused())).toBe('Indiquez le motif du refus (3 caractères au moins).')
    expect(refusalProblem(refused({ comment: 'Éventré' }))).toBeNull()
    expect(refusalProblem(refused({ comment: 'Éventré' }), causes)).toBe('Choisissez le motif du refus.')
    expect(refusalProblem(refused({ comment: 'Éventré', causeCode: 'wrong_customer' }), causes)).toBeNull()
    expect(refusalProblem({ presence: 'received', condition: 'intact', comment: null }, causes)).toBeNull()
  })

  it('envoie le refus avec son motif, et le range parmi les problèmes', async () => {
    const { commands, repository, outbox, view } = await receptionDb()

    await expect(commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, refused())).rejects.toThrow('Indiquez le motif du refus')
    await commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, refused({ comment: 'Éventré', causeCode: 'torn' }))

    const [operation] = await outbox.ofTypes(undefined, [CHECK], ['pending'])
    expect(operation?.payload).toMatchObject({ receptionPackageId: 'PB-1', condition: 'refused', comment: 'Éventré', causeCode: 'torn' })
    expect(receptionRows((await view()).packages, 'issues').map((pkg) => pkg.barcode)).toEqual(['B-1'])
  })
})

describe('réclamation au dépôt', () => {
  it('lit les types servis', () => {
    expect(claimTypes(referentials({ claims: { types: [{ code: 'damaged', label: 'Article abîmé' }, { label: 'x' }] } }))).toEqual([{ code: 'damaged', label: 'Article abîmé' }])
    expect(claimTypes(null)).toEqual([])
  })

  it('écrit une opération qui porte ses photos, chaque média lié à elle', async () => {
    const { db, claims, outbox } = await receptionDb()

    await expect(claims.create('D1', 'PKG-1', { claimType: 'damaged', description: ' ', photos: [] })).rejects.toThrow('Décrivez le problème')
    const id = await claims.create('D1', 'PKG-1', { claimType: 'damaged', description: ' Carton écrasé ', photos: [photo, photo] })

    const [operation] = await outbox.ofTypes(undefined, [DEPOT_CLAIM], ['pending'])
    expect(operation?.operationId).toBe(id)
    expect(operation?.payload).toEqual({ depotId: 'D1', packageId: 'PKG-1', claimType: 'damaged', description: 'Carton écrasé', photoSha256s: [photo.sha256] })
    expect((await new MediaStore(db).due(new Date())).map((media) => media.operationId)).toEqual([id])
  })
})
