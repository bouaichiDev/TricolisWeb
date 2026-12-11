import { shortBreaks } from './breakReminder'
import { waitingTypes } from './settings'
import { localDay, minutesOf, startOfDay } from './time'
import type { ActivitySettings, ActivityView, DaySummary, ServiceTime } from './types'
import { workSessions } from './workSessions'

function summarize(views: ActivityView[], settings: ActivitySettings, services: ServiceTime[], day: string, now: Date): DaySummary {
  const sessions = workSessions(views, settings)
  const activities = views.filter((view) => sessions.dayOfActivity(view) === day)
  const total = (codes: (string | null)[]) => activities.filter((view) => codes.includes(view.type)).reduce((sum, view) => sum + minutesOf(view, now), 0)

  const work = total([settings.work])
  const breaks = total([settings.break])
  const short = settings.break === null || settings.breaks === null ? [] : shortBreaks(activities, settings.breaks, settings.break, now)
  const waiting = total(waitingTypes(settings).map((type) => type.code))
  const service = services.filter((entry) => sessions.dayOf(entry.startedAt) === day).reduce((sum, entry) => sum + entry.durationMinutes, 0)

  return {
    day, work, breaks, waiting, service,
    shortBreaks: short.reduce((sum, view) => sum + minutesOf(view, now), 0),
    drivingAndOther: Math.max(0, work - breaks - waiting - service),
    provisional: activities.some((view) => view.provisional || view.end === null),
    activities,
  }
}

/**
 * Le résumé des derniers jours (aujourd'hui d'abord), par jour local : temps
 * de service, de pause, d'attente ; prestations exécutées (servies) ; conduite
 * et reste, déduits. Comme au serveur (`DriverDay`, `WorkSessions`), une activité
 * compte tout entière le jour où elle commence, et ce qui commence pendant un
 * service compte le jour de ce service : le résumé suit la journée de travail,
 * pas le calendrier. Un jour dont une durée vient de l'appareil ou court encore
 * est `provisional` : rien n'y est officiel.
 */
export function daySummaries(views: ActivityView[], settings: ActivitySettings, services: ServiceTime[], now: Date, days = 2): DaySummary[] {
  return Array.from({ length: days }, (_, index) => summarize(views, settings, services, localDay(startOfDay(now, -index)), now))
}
