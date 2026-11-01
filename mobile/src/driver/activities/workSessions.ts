import { localDay } from './time'
import type { ActivitySettings, ActivityView } from './types'

const startOf = (view: ActivityView) => Date.parse(view.start)

/**
 * Les services (prise → fin) et le jour où compte chaque chose, comme au serveur
 * (`WorkSessions`) : un service compte le jour où il commence ; ce qui commence
 * pendant un service (pause, attente, prestation) compte le jour de ce service,
 * même après minuit ; le reste, le jour où il commence. Le début d'un service en
 * fait partie, sa fin non ; un service ouvert court jusqu'à maintenant, et
 * contient tout ce qui commence après lui.
 */
export function workSessions(views: ActivityView[], settings: ActivitySettings) {
  const isWork = (view: ActivityView) => view.type === settings.work
  const sessions = views.filter(isWork).sort((a, b) => startOf(a) - startOf(b))

  const containing = (at: number) => sessions.find((session) => startOf(session) <= at && (session.end === null || at < Date.parse(session.end))) ?? null
  const dayOf = (at: string) => localDay(new Date(containing(Date.parse(at))?.start ?? at))

  return {
    dayOf,
    dayOfActivity: (view: ActivityView) => (isWork(view) ? localDay(new Date(view.start)) : dayOf(view.start)),
    /** Les services qui commencent ce jour, chacun avec ce qu'il contient. */
    ofDay: (day: string) => sessions.filter((session) => localDay(new Date(session.start)) === day)
      .map((session) => [session, ...views.filter((view) => !isWork(view) && containing(startOf(view)) === session)]),
  }
}
