import { File, Paths } from 'expo-file-system'
import { printAsync } from 'expo-print'

export interface LabelPrinter {
  /** Télécharge l'étiquette PDF du colis et l'ouvre dans l'impression du système. */
  print(packageId: string, depotId: string): Promise<void>
}

/**
 * Réimpression d'étiquette : en ligne seulement (le serveur produit le PDF
 * et audite l'impression). Le fichier passe par le cache de l'application,
 * jamais par un stockage partagé ; le jeton ne quitte pas l'en-tête.
 */
export function labelPrinter(baseUrl: string, token: () => Promise<string | null>): LabelPrinter {
  return {
    async print(packageId, depotId) {
      const bearer = await token()
      if (bearer === null) throw new Error('Session expirée : reconnectez-vous.')

      const url = `${baseUrl}/api/v1/mobile/packages/${encodeURIComponent(packageId)}/label?format=pdf&depotId=${encodeURIComponent(depotId)}`
      const target = new File(Paths.cache, `etiquette-${packageId}.pdf`)
      if (target.exists) target.delete()

      const file = await File.downloadFileAsync(url, target, { headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/pdf' } })
      try {
        await printAsync({ uri: file.uri })
      } finally {
        if (file.exists) file.delete()
      }
    },
  }
}
