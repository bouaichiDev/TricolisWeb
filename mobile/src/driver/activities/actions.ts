import type { ActivityState, ActivityView } from './types'

export type ActivityRole = 'work' | 'break' | 'other'

/** Un geste proposé au chauffeur : commencer un type, ou terminer une activité ouverte. */
export type ActivityAction =
  | { kind: 'start'; code: string; label: string; role: ActivityRole; disabled: boolean }
  | { kind: 'end'; code: string; label: string; role: ActivityRole; view: ActivityView }

/**
 * Les gestes de l'instant : terminer ce qui est ouvert (toujours possible, même
 * une pause oubliée la veille ou un type retiré depuis), prendre son service ;
 * en service, pause et attente, indisponibles pendant qu'une autre exclusive
 * est ouverte (le serveur le refuserait). Le rappel de pause n'en retire aucun.
 */
export function activityActions({ settings, open }: ActivityState): ActivityAction[] {
  const role = (code: string): ActivityRole => (code === settings.work ? 'work' : code === settings.break ? 'break' : 'other')
  const isOpen = (code: string) => open.some((view) => view.type === code)
  const ends = open.map((view): ActivityAction => ({ kind: 'end', code: view.type, label: view.label, role: role(view.type), view }))
  const onDuty = settings.work !== null && isOpen(settings.work)
  const exclusiveOpen = open.some((view) => settings.types.find((type) => type.code === view.type)?.exclusive === true)

  const starts = settings.types.filter((type) => !isOpen(type.code)).flatMap((type): ActivityAction[] => {
    if (type.code === settings.work) return [{ kind: 'start', code: type.code, label: type.label, role: 'work', disabled: false }]
    if (!type.exclusive || !onDuty) return []
    return [{ kind: 'start', code: type.code, label: type.label, role: role(type.code), disabled: exclusiveOpen }]
  })

  return [...ends, ...starts]
}
