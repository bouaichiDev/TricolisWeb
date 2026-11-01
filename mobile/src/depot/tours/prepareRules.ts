import type { Referentials } from '@/offline/transport'

const SOURCE = 'order_service_package'
const list = (value: unknown): string[] => (Array.isArray(value) ? value : [])

/**
 * Ce que la préparation peut poser et ce qu'elle ne touche plus, servi par l'API
 * (`settings.prepare`). Sans ces réglages (cache d'avant cette version, en
 * attendant la prochaine synchronisation), rien n'est offert : le serveur
 * refuserait une part de ce qu'on offrirait.
 */
export function prepareRules(referentials: Referentials | null) {
  const settings = referentials?.settings ?? {}
  const served = settings.prepare as { targets?: unknown; frozenSources?: unknown } | undefined
  const { pending, ready } = (settings.preparation ?? {}) as { pending?: string; ready?: string }
  const targets = list(served?.targets)

  return {
    /** `settings.prepare` est servi : sinon, rien ne se prépare. */
    known: Array.isArray(served?.targets),
    /** Les états proposés dans la fiche : les cibles servies, sauf « à préparer » (état de départ, pas un constat). */
    statuses: (referentials?.statuses ?? []).filter((entry) => entry.source === SOURCE && targets.includes(entry.code) && entry.code !== pending),
    /** Les états d'où la préparation ne repart pas. */
    frozen: list(served?.frozenSources),
    pending: pending ?? null,
    /** Posé d'un geste par un scan, si c'est bien une cible. */
    ready: ready !== undefined && targets.includes(ready) ? ready : null,
  }
}
