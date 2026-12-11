/** Rôle d'une personne dans une équipe — au plus un responsable. */
export type TeamRole = 'lead' | 'member'

/** Personne d'une équipe — `TeamResource.members`. */
export interface TeamMember {
  driverId: string
  name?: string
  kind?: 'driver' | 'helper'
  role: TeamRole
}

/** Équipe — `TeamResource` ; `members` n'est rendu que s'ils sont chargés. */
export interface Team {
  id: string
  organizationId: string
  code: string
  name: string
  status: string
  members?: TeamMember[]
}

/** Création / modification — `members` absent à la modification les laisse en l'état. */
export interface TeamPayload {
  code: string
  name: string
  status: string
  members?: Array<{ driverId: string; role: TeamRole }>
}

export interface TeamFilters {
  page: number
  perPage: number
  search?: string
  status?: string
  sort?: string
  direction?: 'asc' | 'desc'
}
