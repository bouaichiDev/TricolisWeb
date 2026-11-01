import type { Db } from '@/offline/db'
import { newOperationId } from '@/offline/ids'
import { Outbox } from '@/offline/outbox'

import { END, START, TARGET } from './overlay'
import { conflict } from './settings'
import type { ActivityState, ActivityView } from './types'

const idOf = (payload: Record<string, unknown>) => String(payload.activityId ?? '').toLowerCase()

/**
 * Les déclarations du chauffeur, écrites sur l'appareil puis envoyées dans
 * l'ordre : début d'une activité (clé client tirée ici, UUID en minuscules),
 * fin. Rien n'est appliqué au cache : le serveur retient les heures
 * officielles. Refusé localement, comme le serveur le ferait : une seconde
 * activité ouverte du même type, une exclusive pendant une autre exclusive.
 */
export class ActivityCommands {
  private readonly outbox: Outbox

  /** `now` : l'horloge de l'appareil, qui date chaque déclaration (injectée dans les tests). */
  constructor(private readonly db: Db, now?: () => Date) {
    this.outbox = new Outbox(db, now)
  }

  /** Commencer une activité ; un double appui rend l'opération déjà écrite, sans doublon. */
  async start(state: ActivityState, type: string, tourId: string | null = null): Promise<string> {
    const { settings } = state
    const known = settings.types.find((entry) => entry.code === type)
    if (known === undefined) throw new Error('Ce type d’activité n’est pas proposé : synchronisez.')
    const same = state.open.find((view) => view.type === type)
    if (same) throw new Error(`« ${known.label} » est déjà en cours.`)
    const blocking = state.open.find((view) => conflict(settings, type, view.type))
    if (blocking) throw new Error(`Terminez d’abord « ${blocking.label} ».`)

    return this.db.transaction(async (tx) => {
      const operations = await this.outbox.ofTypes(tx, [START, END], ['pending'])
      const ended = new Set(operations.filter((operation) => operation.type === END).map((operation) => idOf(operation.payload)))
      const open = operations.filter((operation) => operation.type === START && !ended.has(idOf(operation.payload)))
      const twin = open.find((operation) => operation.payload.type === type)
      if (twin) return twin.operationId
      // L'écran peut être en retard d'un appui : la base, elle, sait ce qui vient d'être commencé.
      const clash = open.find((operation) => conflict(settings, type, String(operation.payload.type)))
      if (clash) throw new Error(`Terminez d’abord « ${settings.types.find((entry) => entry.code === clash.payload.type)?.label ?? String(clash.payload.type)} ».`)

      // Après la fin en attente d'une activité qui se gêne avec celle-ci : jamais appliquée avant elle (chevauchement),
      // sans lier leur sort : une fin refusée laisse celle-ci passer. `operations` n'a que celles encore en attente.
      const typeOf = (id: string) => state.activities.find((view) => view.activityId === id)?.type
        ?? operations.find((operation) => operation.type === START && idOf(operation.payload) === id)?.payload.type
      const before = operations.filter((operation) => operation.type === END && conflict(settings, type, String(typeOf(idOf(operation.payload)))))
      return this.outbox.enqueue(tx, {
        type: START, target: TARGET, waitsFor: before.map((operation) => operation.operationId),
        payload: { activityId: newOperationId().toLowerCase(), type, ...(tourId ? { tourId } : {}) },
      })
    })
  }

  /** Terminer une activité ouverte : après son début s'il attend encore l'envoi. */
  async end(view: ActivityView): Promise<string> {
    if (view.end !== null) throw new Error('Cette activité est déjà terminée.')

    return this.db.transaction(async (tx) => {
      const operations = (await this.outbox.ofTypes(tx, [START, END], ['pending'])).filter((operation) => idOf(operation.payload) === view.activityId)
      const already = operations.find((operation) => operation.type === END)
      if (already) return already.operationId
      return this.outbox.enqueue(tx, {
        type: END, target: TARGET, dependsOn: operations.filter((operation) => operation.type === START).map((operation) => operation.operationId),
        payload: { activityId: view.activityId },
      })
    })
  }
}
