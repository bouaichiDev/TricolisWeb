import type { Referentials } from '@/offline/transport'

import type { ServiceView } from './types'

interface Context {
  reached: boolean
  /** La clôture de la tournée attend l'envoi : plus de fin de prestation ni de réclamation à saisir. */
  locked: boolean
  referentials: Referentials | null
  /** Les issues servies (`settings.delivery.serviceOutcomes`). */
  outcomes: readonly string[]
}

export interface ServiceState {
  /** Le statut affiché : l'issue en attente, sinon « en cours » dès que démarrée, l'attente de l'appareil comprise. */
  shown: string
  final: boolean
  offered: string[]
  startedAt: string | null
  endedAt: string | null
  /** Durée réelle en minutes, une fois terminée. */
  duration: number | null
  /** Le geste à proposer d'abord ; les autres restent secondaires. */
  main: 'start' | 'end' | 'close' | null
  canClose: boolean
  noOutcome: boolean
}

const minutes = (from: string, to: string) => Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60_000)

/**
 * Un service à l'arrêt : chronométrage pour une prestation, issues que le référentiel
 * permet depuis son état (sans transition configurée, rien n'est proposé). Démarrer si elle
 * attend, terminer si elle est en cours, l'issue ensuite : ce sont les mêmes règles, classées.
 */
export function serviceState(service: ServiceView, { reached, locked, referentials, outcomes }: Context): ServiceState {
  const codes = referentials?.settings.delivery as { serviceStarted?: string; serviceFinal?: string[] } | undefined
  const allowed = (from: string, to: string) => referentials?.transitions.some((edge) => edge.source === 'order_service' && edge.from === from && edge.to === to) ?? false
  const status = service.pendingStart && codes?.serviceStarted && allowed(service.status ?? '', codes.serviceStarted) ? codes.serviceStarted : (service.status ?? '')
  const shown = service.pendingStatus ?? status
  const final = (codes?.serviceFinal ?? []).includes(shown)
  const offered = outcomes.filter((to) => allowed(shown, to))
  const startedAt = service.execution?.startedAt ?? service.pendingStart ?? service.answeredStart ?? null
  const endedAt = service.execution?.endedAt ?? service.pendingEnd ?? service.answeredEnd ?? null
  const known = service.execution?.durationMinutes ?? null
  const duration = !endedAt ? null : known ?? (startedAt ? minutes(startedAt, endedAt) : null)
  const open = reached && service.pendingStatus === null
  const canClose = open && offered.length > 0
  const canStart = service.timed && reached && !startedAt && !final
  const canEnd = service.timed && Boolean(startedAt) && !endedAt && !locked

  return {
    shown, final, offered, startedAt, endedAt, duration, canClose,
    noOutcome: open && offered.length === 0,
    main: canStart ? 'start' : canEnd ? 'end' : canClose ? 'close' : null,
  }
}
