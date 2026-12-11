import type { Referentials } from '@/offline/transport'
import type { Tone } from '@/ui'

interface Codes {
  loading?: { ready?: string; loaded?: string }
  preparation?: { pending?: string; ready?: string }
  delivery?: { delivered?: string; outcomes?: string[] }
  returns?: { unloaded?: string; returned?: string }
}

/**
 * Le ton d'un état de colis, par ce que le référentiel dit de lui, jamais par son nom. Le vert est
 * réservé au retour confirmé par le dépôt ; un colis livré reste en bleu : reçu, pas confirmé au dépôt.
 */
export function lineTone(code: string, referentials: Referentials | null): Tone {
  const { loading, preparation, delivery, returns } = (referentials?.settings ?? {}) as Codes
  if (code === returns?.returned) return 'success'
  if ([loading?.loaded, delivery?.delivered, returns?.unloaded].includes(code)) return 'info'
  if (code === preparation?.pending) return 'warning'
  if ([preparation?.ready, loading?.ready].includes(code)) return 'neutral'
  if (delivery?.outcomes?.includes(code)) return 'warning'
  return referentials === null ? 'neutral' : 'danger'
}
