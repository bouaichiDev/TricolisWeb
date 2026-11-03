import type { Referentials } from '@/offline/transport'

interface Line {
  shown: string
  replanned?: boolean
}

interface ReloadSettings {
  loading?: { loaded?: string }
  delivery?: { outcomes?: string[] }
  returns?: { unloaded?: string; returned?: string; terminalTourStatuses?: string[] }
}

const settingsOf = (referentials: Referentials | null | undefined) => (referentials?.settings ?? {}) as ReloadSettings

/**
 * Un colis qu'on peut encore charger une fois la tournée partie : pas déjà chargé,
 * ni livré, refusé, déchargé ou retourné (codes servis), pas replanifié ailleurs.
 * Le dépôt hors ligne peut avoir préparé un colis que le serveur disait « pas prêt » :
 * le serveur juge à nouveau sur son état courant, l'appareil ne présume de rien.
 * Sans les codes servis (référentiel ancien), rien ne se recharge.
 */
export function reloadable(line: Line, referentials: Referentials | null | undefined): boolean {
  const { loading, delivery, returns } = settingsOf(referentials)
  if (!loading?.loaded || !returns?.unloaded || !returns.returned || line.replanned === true) return false
  return ![loading.loaded, returns.unloaded, returns.returned, ...(delivery?.outcomes ?? [])].includes(line.shown)
}

interface Tour {
  actualStartAt?: string | null
  returnOnly?: boolean
  status: string
  departing: boolean
  closing: boolean
  lines: Line[]
}

/** Le scan reste ouvert après le départ tant qu'un colis peut encore monter : pas en retour seul, pas une fois la clôture écrite ou la tournée terminée. */
export function reloadCount(tour: Tour, referentials: Referentials | null | undefined): number {
  const departed = tour.actualStartAt != null || tour.departing
  const terminal = settingsOf(referentials).returns?.terminalTourStatuses ?? []
  if (!departed || tour.returnOnly === true || tour.closing || terminal.includes(tour.status)) return 0
  return tour.lines.filter((line) => reloadable(line, referentials)).length
}
