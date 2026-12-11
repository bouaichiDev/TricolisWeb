import { ApiError } from '@/shared/api/client'

/**
 * Le message à montrer d'un refus du serveur : celui du premier champ fautif, tel
 * quel — c'est lui qui connaît la règle —, sinon le message général.
 */
export function apiMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback

  const first = Object.values(error.errors).flat()[0]
  return first ?? error.message
}
