import type { Referentials } from '@/offline/transport'

import type { ServiceView, StopView } from '../delivery/types'

import type { ActivityDraft, DraftKind } from './drafts'

/** Une activité à reprendre : une prestation en cours, ou un formulaire laissé ouvert. */
export interface ResumableActivity {
  tourId: string
  tourNumber: string
  stopId: string
  stopName: string | null
  stopSequence: number
  serviceId: string
  serviceName: string | null
  orderNumber: string | null
  /** Le début de la prestation, si elle a commencé : c'est de lui que se recalcule le temps écoulé. */
  startedAt: string | null
  /** Le début attend encore l'envoi : provisoire, pas confirmé par le serveur. */
  provisional: boolean
  /** Le formulaire à rouvrir. */
  sheet: DraftKind | null
}

export interface ResumePlan {
  activities: ResumableActivity[]
  /** Brouillons d'une prestation qui n'est plus sur ses tournées (réaffectée, tournée close) : gardés jusqu'à ce qu'il décide. */
  stale: ActivityDraft[]
  /** Brouillons que le geste enregistré a rendus sans objet (arrêt brutal entre les deux) : à retirer sans rien demander. */
  settled: ActivityDraft[]
}

interface TourStops {
  tourId: string
  tourNumber: string
  stops: StopView[]
}

const startOf = (service: ServiceView) => service.execution?.startedAt ?? service.pendingStart ?? service.answeredStart ?? null

const isRunning = (service: ServiceView, final: readonly string[]) => {
  const started = startOf(service)
  const ended = service.execution?.endedAt ?? service.pendingEnd ?? service.answeredEnd
  return Boolean(started) && !ended && !final.includes(service.status ?? '')
}

/** Le geste enregistré a-t-il déjà eu lieu ? Alors son brouillon ne doit pas le rejouer. */
function settledBy(draft: ActivityDraft, service: ServiceView): boolean {
  if (draft.kind === 'execution') return Boolean(service.execution?.endedAt ?? service.pendingEnd ?? service.answeredEnd)
  if (draft.kind === 'proof') return service.proof !== null
  return false
}

/**
 * Ce qu'il y a à reprendre, à partir de ce qui est sur l'appareil, sans réseau. Les prestations d'abord : c'est leur début qui fait foi, pas un écran mémorisé ;
 * une prestation finie ou réaffectée depuis un autre appareil n'est donc jamais rouverte.
 */
export function resumePlan(tours: readonly TourStops[], drafts: readonly ActivityDraft[], referentials: Referentials | null): ResumePlan {
  const final = (referentials?.settings.delivery as { serviceFinal?: string[] } | undefined)?.serviceFinal ?? []
  const located = new Map<string, { tour: TourStops; stop: StopView; service: ServiceView }>()
  for (const tour of tours) {
    for (const stop of tour.stops) {
      for (const service of stop.services) located.set(service.id, { tour, stop, service })
    }
  }

  const stale: ActivityDraft[] = []
  const settled: ActivityDraft[] = []
  const open = new Map<string, DraftKind>()
  for (const draft of drafts) {
    const found = located.get(draft.serviceId)
    if (found === undefined) stale.push(draft)
    else if (settledBy(draft, found.service)) settled.push(draft)
    else if (!open.has(draft.serviceId)) open.set(draft.serviceId, draft.kind)
  }

  const activities: ResumableActivity[] = []
  for (const { tour, stop, service } of located.values()) {
    const running = isRunning(service, final)
    const sheet = open.get(service.id) ?? null
    if (!running && sheet === null) continue
    activities.push({
      tourId: tour.tourId, tourNumber: tour.tourNumber, stopId: stop.id, stopName: stop.address.name, stopSequence: stop.sequence, serviceId: service.id, serviceName: service.name,
      orderNumber: (service.order as { number?: string | null } | null | undefined)?.number ?? null,
      startedAt: running ? startOf(service) : null,
      provisional: running && service.pendingStart !== null,
      sheet,
    })
  }

  return { activities: activities.sort((a, b) => Number(b.startedAt !== null) - Number(a.startedAt !== null) || (a.startedAt ?? '').localeCompare(b.startedAt ?? '')), stale, settled }
}

/** L'écran d'une activité, avec le formulaire à rouvrir. */
export function activityHref(activity: Pick<ResumableActivity, 'stopId' | 'tourId' | 'serviceId' | 'sheet'>): string {
  const sheet = activity.sheet === null ? '' : `&sheet=${activity.sheet}`
  return `/driver/stop/${activity.stopId}?tour=${activity.tourId}&service=${activity.serviceId}${sheet}`
}

/**
 * Où ouvrir l'application, au-dessus de l'accueil du chauffeur : l'activité s'il n'y en a qu'une, le choix s'il y en a plusieurs. `null` : rien à reprendre.
 * Un brouillon sans objet n'interrompt jamais l'arrivée.
 */
export function bootTarget(plan: Pick<ResumePlan, 'activities'>): string | null {
  if (plan.activities.length === 0) return null
  return plan.activities.length === 1 ? activityHref(plan.activities[0]) : '/driver/resume'
}
