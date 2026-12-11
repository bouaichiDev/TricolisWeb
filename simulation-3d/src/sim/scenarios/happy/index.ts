import { addOrder, addPackage, addRecord } from '../../engine/world'
import { at } from '../../engine/ops'
import type { Scenario } from '../../model/types'
import { baseWorld, receptionRecord } from '../helpers'
import { part1 } from './part1'
import { part2, STOCK_NEIGHBOUR } from './part2'
import { part3 } from './part3'

export const happyFlow: Scenario = {
  id: 'happy',
  code: 'HF',
  title: 'Happy Flow — livraison réussie',
  short: 'Happy Flow',
  description: 'Cycle complet d’un colis : commande, enlèvement, transport, réception, palette, emplacement, préparation, chargement, départ, livraison et preuve.',
  focus: 'PKG-001',
  initial: () => {
    const w = baseWorld('16/11 · 16:00', { 'shp-paul': 'shipper-office', 'pln-ines': 'planning-office', 'rcp-client': 'customer-inside' })
    addOrder(w, 'MLU-2026-000133', 'ready', 'ready_to_plan')
    addRecord(w, receptionRecord('REC-0133', 'ML-ASN-0133', 'closed', 'Maison Lumière', 'DEP-LYS — Lyon-Est', '16/11'))
    const neighbour = addPackage(w, STOCK_NEIGHBOUR, at.place('depotA-palletizing', 3), { phase: 'checked' })
    neighbour.reception = { reception: 'REC-0133', presence: 'received', condition: 'intact', status: 'checked' }
    return w
  },
  steps: [...part1, ...part2, ...part3],
}
