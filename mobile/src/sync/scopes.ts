import type { SessionState } from '@/auth/session'

/** Les périmètres à synchroniser pour la session : un par dépôt, plus la tournée. */
export function scopesFor(state: SessionState): string[] {
  if (state.status !== 'signedIn') return []
  const { profile } = state

  return [
    ...(profile.spaces.includes('depot') ? profile.depots.map((depot) => `depot:${depot.id}`) : []),
    ...(profile.spaces.includes('driver') ? ['driver'] : []),
  ]
}
