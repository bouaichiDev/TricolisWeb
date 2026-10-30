export type Space = 'depot' | 'driver'

export interface Organization {
  id: string
  name: string
}

/** Le profil servi par `auth/login` et `auth/me` : ce que la session ouvre. */
export interface Profile {
  user: { id: string; firstName: string | null; lastName: string | null; email: string }
  organization: { id: string; name: string | null }
  device: { id: string }
  spaces: Space[]
  depots: { id: string; name: string; code: string | null }[]
  driver: { id: string; name: string; code: string | null } | null
  permissions: string[]
}

export interface Credentials {
  email: string
  password: string
  organizationId?: string | null
}

/**
 * Réponse d'une tentative de connexion. `choose` : le compte travaille pour
 * plusieurs organisations, l'application renvoie la même demande avec le
 * choix. `refused` : le serveur a dit non, avec un message à afficher tel
 * quel. `offline` : rien n'est parti.
 */
export type LoginOutcome =
  | { kind: 'ok'; token: string; profile: Profile }
  | { kind: 'choose'; organizations: Organization[] }
  | { kind: 'refused'; message: string }
  | { kind: 'offline' }
