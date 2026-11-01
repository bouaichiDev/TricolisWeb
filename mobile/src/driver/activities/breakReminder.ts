import { elapsedMs, localDay } from './time'
import type { ActivitySettings, ActivityView, BreakSettings, Reminder } from './types'
import { workSessions } from './workSessions'

/** Les pauses closes trop courtes pour remettre le compteur à zéro (`BreakRule::shortBreaks`) ; une pause ouverte n'en est pas une. */
export function shortBreaks(views: ActivityView[], breaks: BreakSettings, breakType: string, now: Date): ActivityView[] {
  return views.filter((view) => view.type === breakType && view.end !== null && elapsedMs(view, now) < breaks.durationMinutes * 60_000)
}

/** Un service et ce qu'il contient, évalué comme le serveur (`BreakRule::evaluate`) ; sans service, tout est à zéro. */
function evaluate(session: ActivityView[], breaks: BreakSettings, workType: string, breakType: string, now: Date): Reminder {
  const work = session.filter((view) => view.type === workType)
  const pauses = session.filter((view) => view.type === breakType)

  const resets = pauses.filter((pause) => pause.end !== null && elapsedMs(pause, now) >= breaks.durationMinutes * 60_000)
    .map((pause) => Date.parse(pause.end!)).filter(Number.isFinite)
  const reset = resets.length === 0 ? null : new Date(Math.max(...resets))
  const sum = (list: ActivityView[]) => list.reduce((total, view) => total + elapsedMs(view, now, reset), 0)
  const worked = Math.max(0, sum(work) - sum(pauses))
  const short = shortBreaks(session, breaks, breakType, now)

  return {
    afterMinutes: breaks.afterMinutes,
    durationMinutes: breaks.durationMinutes,
    workedWithoutBreakMinutes: Math.round(worked / 60_000),
    shortBreakMinutes: Math.round(sum(short) / 60_000),
    due: work.length > 0 && pauses.every((pause) => pause.end !== null) && worked >= breaks.afterMinutes * 60_000,
    provisional: session.some((view) => view.provisional),
  }
}

/** Le jour de travail en cours : celui du service encore ouvert (service de nuit), sinon aujourd'hui. */
function workingDay(views: ActivityView[], workType: string, now: Date): string {
  const open = views.filter((view) => view.type === workType && view.end === null).map((view) => Date.parse(view.start))
  return localDay(open.length === 0 ? now : new Date(Math.max(...open)))
}

/**
 * Le rappel de pause, calculé sur l'appareil comme le serveur le fait
 * (`BreakRule`, `breakRule` de `DriverDay`) : un rappel, jamais un blocage, d'une
 * règle provisoire qui ne vaut pas validation de conformité légale. Les réglages viennent du référentiel
 * en cache : un changement de règle s'applique à la synchronisation suivante.
 *
 * Il porte sur le dernier service de `day` (par défaut le jour de travail en
 * cours) et ce que ce service contient : une pause oubliée la veille, hors de
 * lui, ne fait pas taire le rappel d'aujourd'hui. Le compteur « travaillé sans
 * pause » repart à la fin de la dernière pause close d'au moins
 * `durationMinutes` ; il compte le service depuis, moins les pauses plus courtes
 * prises entre-temps, comptées à part (`shortBreakMinutes` ; l'attente reste du
 * travail). Une pause ouverte, même toute la nuit, ne remet rien à zéro ; une fois
 * close, une pause anormalement longue le fait, comme au serveur : seule la
 * correction rétablit sa vraie durée. La pause est due quand il atteint
 * `afterMinutes` et qu'aucune pause n'est en cours ; pour un service passé, `due`
 * dit qu'il s'est terminé au-delà du seuil. Sans service ce jour-là, tout est à
 * zéro. `null` : règle ou types pas servis, aucun rappel.
 */
export function breakReminder(views: ActivityView[], settings: ActivitySettings, now: Date, day?: string): Reminder | null {
  const { breaks, work: workType, break: breakType } = settings
  if (breaks === null || workType === null || breakType === null) return null

  const last = workSessions(views, settings).ofDay(day ?? workingDay(views, workType, now)).at(-1) ?? []
  return evaluate(last, breaks, workType, breakType, now)
}
