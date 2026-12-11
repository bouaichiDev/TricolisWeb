import type { LabelFormat } from './document'

/** Une destination d'impression et ce qu'elle sait faire. */
export interface PrinterAdapter {
  id: 'system' | 'bluetooth' | 'network'
  label: string
  /** Disponible sur cet appareil, ou pourquoi pas : aucune impression n'est simulée. */
  availability(): { ok: true } | { ok: false; reason: string }
  /**
   * Envoie l'étiquette. `dispatched` : remise au service d'impression d'Android (l'appareil ne peut pas savoir si le
   * papier est sorti) ; une erreur est levée sinon.
   */
  print(html: string, format: LabelFormat): Promise<'dispatched'>
}

/** Ce qu'il faut pour brancher une imprimante d'étiquettes directe (documenté : docs/depot/impression.md). */
const NEEDS_MODEL = 'Modèle d’imprimante non communiqué : protocole (ZPL, TSPL, ESC/POS) et module natif à choisir. Utilisez l’impression Android.'

/** Bluetooth direct : déclaré, non branché tant que le modèle n'est pas connu (aucun module Bluetooth installé). */
export const bluetoothAdapter: PrinterAdapter = {
  id: 'bluetooth', label: 'Bluetooth (imprimante d’étiquettes)',
  availability: () => ({ ok: false, reason: NEEDS_MODEL }),
  print: () => Promise.reject(new Error(NEEDS_MODEL)),
}

/** Réseau direct (port 9100) : idem, aucun module socket TCP installé ; l'adresse se réglera avec le modèle. */
export const networkAdapter: PrinterAdapter = {
  id: 'network', label: 'Réseau (imprimante d’étiquettes)',
  availability: () => ({ ok: false, reason: NEEDS_MODEL }),
  print: () => Promise.reject(new Error(NEEDS_MODEL)),
}

/** L'impression d'Android (service d'impression, imprimantes Wi-Fi ou partagées, PDF) à partir de l'étiquette HTML. */
export function systemAdapter(printHtml: (html: string, widthMm: number, heightMm: number) => Promise<void>, sizes: Record<LabelFormat, { width: number; height: number }>): PrinterAdapter {
  return {
    id: 'system', label: 'Impression Android',
    availability: () => ({ ok: true }),
    async print(html, format) {
      await printHtml(html, sizes[format].width, sizes[format].height)
      return 'dispatched'
    },
  }
}
