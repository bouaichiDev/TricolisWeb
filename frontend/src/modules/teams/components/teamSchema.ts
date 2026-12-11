import { z } from 'zod'

import type { TeamMember, TeamRole } from '../types/team'

/** Contraintes reprises de `StoreTeamRequest` ; les règles de composition restent au serveur. */
export const teamSchema = z.object({
  code: z.string().min(1, 'validation.required').max(64, 'validation.max'),
  name: z.string().min(1, 'validation.required').max(255, 'validation.max'),
  status: z.string().min(1, 'validation.required'),
  members: z.array(z.object({ driverId: z.string(), role: z.enum(['lead', 'member']) })),
})

export type TeamFormValues = z.infer<typeof teamSchema>

export type MemberEntry = { driverId: string; role: TeamRole }

/** Le responsable en tête, comme le serveur les rend. */
export const fromMembers = (members: TeamMember[] = []): MemberEntry[] =>
  [...members]
    .sort((a, b) => Number(b.role === 'lead') - Number(a.role === 'lead'))
    .map(({ driverId, role }) => ({ driverId, role }))

/** Tous les messages posés par le serveur sur `members`, ou sur l'une de ses lignes. */
export function memberMessages(error: unknown): string[] {
  if (typeof error !== 'object' || error === null) return []

  const node = error as { message?: unknown } & Record<string, unknown>
  const own = typeof node.message === 'string' && node.message !== '' ? [node.message] : []

  return [...own, ...Object.entries(node).filter(([key]) => key !== 'ref' && key !== 'message' && key !== 'type').flatMap(([, child]) => memberMessages(child))]
}
