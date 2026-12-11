import type { SessionState } from '@/auth/session'
import type { Referentials } from '@/offline/transport'

/**
 * Le fuseau de l'organisation, tel que le serveur le donne : dans les référentiels
 * (`settings.timezone`), à défaut dans le profil de la session, déjà là hors ligne dès le démarrage.
 * Rien de servi : `null`, l'affichage reste sur le fuseau de l'appareil.
 */
export function organizationTimeZone(referentials: Referentials | null, session: SessionState): unknown {
  return referentials?.settings.timezone ?? (session.status === 'signedIn' ? session.profile.organization.timezone : null) ?? null
}
