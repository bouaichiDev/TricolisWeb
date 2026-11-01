import type { TargetOperation } from '@/offline/outbox'

import type { ActivityRow, ActivitySettings, ActivityView } from './types'

export const START = 'driver.activity.start'
export const END = 'driver.activity.end'
/** La cible des déclarations : sans identifiant (la clé client tient dans la charge, pas dans `target.id`). */
export const TARGET = { type: 'driver_activity' }

const idOf = (operation: TargetOperation) => String(operation.payload.activityId ?? '').toLowerCase()
const refusal = (operation: TargetOperation | undefined) => operation?.status === 'rejected' || operation?.status === 'conflict'

function fromRow(row: ActivityRow, settings: ActivitySettings): ActivityView {
  const type = settings.types.find((entry) => entry.code === row.type)
  return {
    activityId: row.activityId.toLowerCase(), type: row.type, label: type?.label ?? row.type, exclusive: type?.exclusive === true,
    tourId: row.tourId, start: row.officialStart, end: row.officialEnd, pendingStart: false, pendingEnd: false, provisional: false,
    officialMinutes: row.officialEnd === null ? null : row.durationMinutes, corrected: row.corrected, correctionReason: row.correctionReason,
    timeSource: row.timeSource, startOperationId: null,
  }
}

/**
 * Une réponse acceptée plus récente que le cache (synchronisation interrompue
 * entre l'envoi et le téléchargement). Absente du cache, elle n'est reprise
 * que faite dans la fenêtre servie (`since`) : plus ancienne, le serveur l'a
 * sortie de la liste, elle n'y revient pas.
 */
function answered(rows: Map<string, ActivityRow>, operations: TargetOperation[], since: string) {
  for (const operation of operations.filter((entry) => entry.status === 'accepted')) {
    const data = operation.result?.data as ActivityRow | undefined
    if (typeof data?.activityId !== 'string' || typeof data.officialStart !== 'string') continue
    const known = rows.get(data.activityId.toLowerCase())
    if (known === undefined ? operation.occurredAt >= since : (data.version ?? 0) > known.version) rows.set(data.activityId.toLowerCase(), data)
  }
}

/**
 * Les activités vues de l'appareil : les lignes officielles du serveur (et
 * les réponses acceptées pas encore redescendues), recouvertes des débuts et
 * fins en attente d'envoi, à l'heure de l'appareil. Une activité commencée
 * hors ligne existe tout de suite, « en attente d'envoi » ; une fin en
 * attente la ferme localement. Rien n'est confirmé localement : une
 * déclaration refusée laisse l'état du serveur.
 */
export function activityViews(rows: ActivityRow[], operations: TargetOperation[], settings: ActivitySettings, since = ''): ActivityView[] {
  const served = new Map(rows.map((row) => [row.activityId.toLowerCase(), row]))
  answered(served, operations, since)
  const views = new Map([...served].map(([id, row]) => [id, fromRow(row, settings)]))

  for (const operation of operations.filter((entry) => entry.status === 'pending')) {
    const id = idOf(operation)
    if (operation.type === START && !views.has(id)) {
      const code = String(operation.payload.type)
      const type = settings.types.find((entry) => entry.code === code)
      views.set(id, {
        activityId: id, type: code, label: type?.label ?? code, exclusive: type?.exclusive === true,
        tourId: (operation.payload.tourId as string | undefined) ?? null, start: operation.occurredAt, end: null,
        pendingStart: true, pendingEnd: false, provisional: true, officialMinutes: null, corrected: false, correctionReason: null,
        timeSource: null, startOperationId: operation.operationId,
      })
    }
    const view = views.get(id)
    if (operation.type === END && view !== undefined && view.end === null) {
      views.set(id, { ...view, end: operation.occurredAt, pendingEnd: true, provisional: true, officialMinutes: null })
    }
  }

  return [...views.values()].sort((a, b) => a.start.localeCompare(b.start) || a.activityId.localeCompare(b.activityId))
}

/**
 * Le message de la dernière déclaration si le serveur l'a refusée (aucune
 * autre ne l'a suivie). Refusée parce que celle dont elle dépend l'a été : le
 * message utile est celui de cette dernière.
 */
export function lastRefusal(operations: TargetOperation[]): string | null {
  const last = operations.at(-1)
  if (!refusal(last)) return null
  const cause = operations.filter((operation) => refusal(operation) && operation.result?.code !== 'dependency_failed').at(-1)
  return (last!.result?.code === 'dependency_failed' ? cause?.result?.message : last!.result?.message) ?? ''
}
