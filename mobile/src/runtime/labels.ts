import { File, Paths } from 'expo-file-system'
import { printAsync } from 'expo-print'

/** Une photo d'un colis, lisible par `Image` : l'adresse et l'en-tête qui l'autorise (jamais une URL publique). */
export interface PackagePhoto {
  id: string
  takenAt: string | null
  source: { uri: string; headers: Record<string, string> }
}

/** Ce qui se lit en ligne sur un colis du dépôt : son étiquette, ses photos. */
export interface LabelPrinter {
  /** Télécharge l'étiquette PDF du colis et l'ouvre dans l'impression du système. */
  print(packageId: string, depotId: string): Promise<void>
  /** Les photos des constats et des préparations du colis (`GET packages/{id}/photos`). */
  photos(packageId: string, depotId: string): Promise<PackagePhoto[]>
}

/**
 * Réimpression d'étiquette et photos du colis : en ligne seulement (le serveur produit le PDF
 * et audite l'impression). Le fichier passe par le cache de l'application,
 * jamais par un stockage partagé ; le jeton ne quitte pas l'en-tête.
 */
export function labelPrinter(baseUrl: string, token: () => Promise<string | null>): LabelPrinter {
  return {
    async photos(packageId, depotId) {
      const bearer = await token()
      if (bearer === null) throw new Error('Session expirée : reconnectez-vous.')
      const headers = { Authorization: `Bearer ${bearer}`, Accept: 'application/json' }
      const response = await fetch(`${baseUrl}/api/v1/mobile/packages/${encodeURIComponent(packageId)}/photos?depotId=${encodeURIComponent(depotId)}`, { headers })
      if (!response.ok) throw new Error(`Photos indisponibles (${response.status}).`)
      const body = (await response.json()) as { data: { id: string; takenAt: string | null; url: string }[] }
      return body.data.map((photo) => ({ id: photo.id, takenAt: photo.takenAt, source: { uri: `${baseUrl}${photo.url}`, headers: { Authorization: `Bearer ${bearer}` } } }))
    },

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
