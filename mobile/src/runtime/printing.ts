import { printAsync } from 'expo-print'

import { bluetoothAdapter, networkAdapter, type PrinterAdapter, systemAdapter } from '@/labels/adapters'
import { LABEL_FORMATS } from '@/labels/document'

/**
 * Les destinations d'impression de l'appareil : l'impression Android (toujours disponible, elle passe par le service
 * d'impression du système et les imprimantes qu'il connaît), puis le Bluetooth et le réseau directs, déclarés
 * indisponibles tant que le modèle d'imprimante n'est pas communiqué.
 */
export function printers(): PrinterAdapter[] {
  return [
    systemAdapter(async (html) => { await printAsync({ html }) }, LABEL_FORMATS),
    bluetoothAdapter,
    networkAdapter,
  ]
}
