import i18n from '@/app/i18n'

import { formatMoment, formatWallClock } from './timeZone'

/**
 * Dates.
 *
 * L'API renvoie de l'ISO 8601 en UTC ; l'affichage suit la locale active et le fuseau de
 * l'organisation (`timeZone.ts`), pas ceux du navigateur. Une date pure ne se décale jamais.
 */
export function formatDateTime(value: string | null | undefined): string {
  return formatMoment(value, i18n.language, { dateStyle: 'short', timeStyle: 'short' }) ?? ''
}

export function formatDate(value: string | null | undefined): string {
  return formatMoment(value, i18n.language, { dateStyle: 'medium' }) ?? ''
}

/** Une heure planifiée, stockée comme heure du lieu : montrée telle quelle (`formatWallClock`). */
export function formatPlannedDateTime(value: string | null | undefined): string {
  return formatWallClock(value, i18n.language, { dateStyle: 'short', timeStyle: 'short' }) ?? ''
}

/**
 * Taille de fichier lisible ; le serveur renvoie des octets.
 *
 * Partagée entre l'onglet Documents d'une commande et les preuves de livraison,
 * qui affichent la même métadonnée pour la signature et la photo.
 */
export function formatBytes(size: number): string {
  if (size < 1024) return `${size} o`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} Ko`

  return `${(size / (1024 * 1024)).toFixed(1)} Mo`
}

/**
 * Montants.
 *
 * L'API rend les décimaux en chaînes, et c'est voulu : un `2108.10` passé en
 * flottant se relit `2108.1000000000001`. La conversion n'a lieu qu'ici, pour
 * l'affichage — jamais avant de renvoyer une valeur au serveur.
 *
 * Une devise inconnue retombe sur un simple nombre : mieux vaut un montant nu
 * qu'un symbole faux sur une facture.
 */
export function formatMoney(value: string | number, currency?: string | null): string {
  const amount = typeof value === 'number' ? value : Number.parseFloat(value)
  if (Number.isNaN(amount)) return ''

  const options: Intl.NumberFormatOptions =
    currency && /^[A-Za-z]{3}$/.test(currency)
      ? { style: 'currency', currency: currency.toUpperCase() }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 }

  return new Intl.NumberFormat(i18n.language, options).format(amount)
}

/**
 * Montant d'un taux, de deux à quatre décimales.
 *
 * Le serveur garde quatre décimales sur les coûts de ressource : `formatMoney`
 * arrondirait un `0.0125` en `0,01 €` et ferait perdre le taux saisi.
 */
export function formatRate(value: string | number, currency?: string | null): string {
  const amount = typeof value === 'number' ? value : Number.parseFloat(value)
  if (Number.isNaN(amount)) return ''

  const options: Intl.NumberFormatOptions = { minimumFractionDigits: 2, maximumFractionDigits: 4 }
  if (currency && /^[A-Za-z]{3}$/.test(currency)) {
    options.style = 'currency'
    options.currency = currency.toUpperCase()
  }

  return new Intl.NumberFormat(i18n.language, options).format(amount)
}
