/** D'où viennent les heures officielles : `device_corrected`, l'heure de l'appareil corrigée de son écart. */
export type TimeSource = 'backoffice' | 'device' | 'device_corrected' | 'server'

/** Une activité du chauffeur telle que le serveur la sert (`driverActivities`) ; dates ISO-8601 UTC. */
export interface ActivityRow {
  [key: string]: unknown
  id: string
  /** La clé tirée sur l'appareil (UUID en minuscules) : rejeu sans doublon. */
  activityId: string
  type: string
  tourId: string | null
  startedAtDevice: string | null
  startedAt: string
  endedAtDevice: string | null
  endedAt: string | null
  /** Les heures retenues par le serveur (appareil si plausibles, sinon serveur, ou back-office). */
  officialStart: string
  officialEnd: string | null
  timeSource: TimeSource
  /** L'écart connu de l'horloge de l'appareil (secondes ajoutées à ses heures) ; nul s'il n'y en a pas. */
  clockOffsetSeconds?: number | null
  /** Nulle tant que l'activité est ouverte. */
  durationMinutes: number | null
  source: 'device' | 'backoffice'
  corrected: boolean
  correctionReason: string | null
  version: number
}

/** Un type d'activité servi (`settings.activities`) ; les exclusifs (pause, attente) ne s'ouvrent pas ensemble. */
export interface ActivityType {
  code: string
  label: string
  exclusive: boolean
  /** Lequel est le service, lequel est la pause (servi par le serveur) ; `null` pour les autres. */
  role: 'work' | 'break' | null
}

/** La règle de pause servie (`settings.breaks`) : `durationMinutes` de pause après `afterMinutes` de travail. */
export interface BreakSettings {
  afterMinutes: number
  durationMinutes: number
}

/**
 * Les réglages des activités, lus dans les référentiels en cache — aucun
 * code n'est écrit en dur. `work` et `break` sont déduits des types servis
 * (voir `activitySettings`) ; `null` quand ils ne se déduisent pas.
 */
export interface ActivitySettings {
  types: ActivityType[]
  work: string | null
  break: string | null
  breaks: BreakSettings | null
  /** Le seuil de l'alerte de pause longue (`settings.anomalies`) ; `null` tant qu'il n'est pas servi. */
  longBreakMinutes: number | null
}

/**
 * Une activité vue de l'appareil : la ligne officielle du serveur, recouverte
 * des débuts et fins pas encore accusés. `provisional` : une heure vient de
 * l'appareil et n'est pas confirmée — sa durée n'est jamais officielle.
 */
export interface ActivityView {
  activityId: string
  type: string
  label: string
  exclusive: boolean
  tourId: string | null
  start: string
  end: string | null
  pendingStart: boolean
  pendingEnd: boolean
  provisional: boolean
  /** La durée officielle (serveur, activité close sans fin en attente) ; sinon nulle. */
  officialMinutes: number | null
  corrected: boolean
  correctionReason: string | null
  /** D'où viennent les heures officielles ; nul pour une activité pas encore reçue par le serveur. */
  timeSource: TimeSource | null
  /** L'opération de début en attente d'envoi, dont la fin dépendra. */
  startOperationId: string | null
}

/** Le temps d'une prestation exécutée (exécutions servies avec les arrêts). */
export interface ServiceTime {
  startedAt: string
  durationMinutes: number
}

/** Ce que l'appareil sait des activités du chauffeur. */
export interface ActivityState {
  settings: ActivitySettings
  activities: ActivityView[]
  open: ActivityView[]
  services: ServiceTime[]
  /** La dernière déclaration refusée par le serveur (son message), tant qu'aucune autre ne l'a suivie. */
  refused: string | null
}

export interface Reminder {
  afterMinutes: number
  durationMinutes: number
  workedWithoutBreakMinutes: number
  /** Les pauses closes trop courtes pour remettre à zéro, déduites du compteur en cours. */
  shortBreakMinutes: number
  due: boolean
  /** Le compteur repose sur des heures de l'appareil pas encore confirmées. */
  provisional: boolean
}

export interface DaySummary {
  /** Le jour local, `AAAA-MM-JJ`. */
  day: string
  work: number
  breaks: number
  /** Dont pauses closes trop courtes pour remettre le compteur à zéro. */
  shortBreaks: number
  /** Les activités exclusives autres que la pause (attente…). */
  waiting: number
  service: number
  /** Conduite et autres : travail − pauses − attentes − prestations, déduit (jamais déclaré). */
  drivingAndOther: number
  /** Une durée du jour vient de l'appareil (en attente d'envoi) ou court encore : rien d'officiel. */
  provisional: boolean
  activities: ActivityView[]
}
