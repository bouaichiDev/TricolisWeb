import { issueSubject, issueValues } from '../issueLabels'

const referentials = { statuses: [{ source: 's', code: 'pending', label: 'À préparer', position: 1, requiresReason: false }], transitions: [], settings: {} }

describe('libellés de l’écran « à traiter »', () => {
  it('dit de quoi il s’agit, sans rien inventer', () => {
    expect(issueSubject({ parcel: 'B-1', tour: 'T-MOI', stop: 3 })).toBe('Colis B-1 · Tournée T-MOI · Arrêt 3')
    expect(issueSubject({ reception: 'IKEA-1', parcel: 'RB-1' })).toBe('Colis RB-1 · Réception IKEA-1')
    expect(issueSubject({})).toBe('')
  })

  it('traduit les codes d’état par le référentiel, et n’affiche ni identifiant ni empreinte', () => {
    const { server, local } = issueValues({
      current: { id: '01J', preparation: 'pending', version: 9, updatedAt: '2026' },
      payload: { tourId: 'T1', servicePackageId: 'OSP1', status: 'inconnu', mediaSha256: 'abc', recipientName: 'Anne', photoSha256s: ['x'] },
    }, referentials)

    expect(server).toBe('État À préparer')
    expect(local).toBe('État inconnu · Destinataire Anne')
  })

  it('un serveur qui n’a rien donné : rien à montrer', () => {
    expect(issueValues({ current: null, payload: {} }, null)).toEqual({ server: '', local: '' })
  })
})
