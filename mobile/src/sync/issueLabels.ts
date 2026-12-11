import { fr } from '@/i18n/fr'
import type { OperationContext } from '@/offline/operationContext'
import type { Issue } from '@/offline/outboxIssues'
import type { Referentials } from '@/offline/transport'

const STATUS_FIELDS = ['status', 'preparation']

/** Ce que l'opération concerne, en clair : « Colis B-1 · Tournée T-MOI · Arrêt 3 ». */
export function issueSubject(context: OperationContext): string {
  const { parts } = fr.issues
  return [
    context.parcel ? parts.parcel(context.parcel) : null,
    context.order ? parts.order(context.order) : null,
    context.customer ?? null,
    context.tour ? parts.tour(context.tour) : null,
    context.stop !== undefined ? parts.stop(context.stop) : null,
    context.reception ? parts.reception(context.reception) : null,
  ].filter((part) => part !== null).join(' · ')
}

function describe(values: unknown, referentials: Referentials | null): string {
  if (typeof values !== 'object' || values === null) return ''
  const label = (field: string, value: string) => (STATUS_FIELDS.includes(field)
    ? referentials?.statuses.find((status) => status.code === value)?.label ?? value
    : value)

  return Object.entries(values as Record<string, unknown>)
    .filter(([field, value]) => fr.issues.fields[field] !== undefined && value !== null && value !== '' && (typeof value === 'string' || typeof value === 'number'))
    .map(([field, value]) => `${fr.issues.fields[field]} ${label(field, String(value))}`)
    .join(' · ')
}

/** Les valeurs à comparer, seulement les champs qu'un agent peut lire (ni identifiants ni empreintes). */
export function issueValues(issue: Pick<Issue, 'current' | 'payload'>, referentials: Referentials | null): { server: string; local: string } {
  return { server: describe(issue.current, referentials), local: describe(issue.payload, referentials) }
}
