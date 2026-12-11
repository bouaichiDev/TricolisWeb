/**
 * Repères où se tiennent les personnages (chauffeurs, magasiniers…).
 * `vehicle:<id>` signifie « dans la cabine » : le personnage est masqué
 * et suit le véhicule.
 */
import type { Vec3 } from './places'

export const SPOTS: Record<string, Vec3> = {
  'shipper-office': [-38.5, 0, -12.5],
  'shipper-dock': [-32.2, 0, -10.6],
  'shipper-dock-out': [-30.4, 0, -8.4],
  'planning-office': [-8.4, 0, -21.3],
  'depotA-reception': [-1.8, 0, -10.6],
  'depotA-control': [-3.4, 0, -14.6],
  'depotA-waiting': [-5.6, 0, -19.4],
  'depotA-palletizing': [3.2, 0, -14.4],
  'depotA-racks': [2.2, 0, -19.6],
  'depotA-returns': [10.4, 0, -19.6],
  'depotA-prep': [10.8, 0, -14.6],
  'depotA-dispatch': [7.4, 0, -10.6],
  'depotA-dock-out': [11.6, 0, -7.4],
  'depotA-counter-in': [12.2, 0, -20.2],
  'depotA-counter-out': [12.2, 0, -16.6],
  'depotA-entrance': [15.6, 0, -16.6],
  'depotA-backoffice': [-9.6, 0, -21],
  'customer-door': [32.9, 0, -9.3],
  'customer-porch': [33.6, 0, -10.0],
  'customer-inside': [34, 0, -14],
  'customer-curb': [32.2, 0, -5.2],
  'depotB-reception': [26, 0, 13.4],
  'depotB-racks': [24, 0, 17.6],
}
