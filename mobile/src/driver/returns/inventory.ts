import { matchesCode } from '@/offline/codes'
import type { Referentials } from '@/offline/transport'

import { isStranded } from '../tours/custody'

import type { GroupKey, ReturnCodes, ReturnCondition, ScanResult, TruckInventory, TruckLine } from './types'

const list = (value: unknown): string[] => (Array.isArray(value) ? value : [])

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

/** Les codes du retour lus dans les référentiels en cache ; absents (référentiel ancien), rien ne se décharge. */
export function returnCodes(referentials: Referentials | null): ReturnCodes {
  const settings = referentials?.settings ?? {}
  const returns = (settings.returns ?? {}) as Partial<{ returnable: string[]; unloaded: string; returned: string; conditions: ReturnCondition[]; departedTourStatuses: string[]; terminalTourStatuses: string[] }>
  const loading = (settings.loading ?? {}) as Record<string, unknown>
  const preparation = (settings.preparation ?? {}) as Record<string, unknown>
  const unloaded = text(returns.unloaded)
  const returned = text(returns.returned)

  return {
    returnable: list(returns.returnable),
    unloaded, returned,
    loaded: text(loading.loaded),
    delivered: text(((settings.delivery ?? {}) as Record<string, unknown>).delivered),
    conditions: Array.isArray(returns.conditions) ? returns.conditions : [],
    departedTourStatuses: list(returns.departedTourStatuses),
    terminalTourStatuses: list(returns.terminalTourStatuses),
    beforeLoading: [text(preparation.pending), text(preparation.ready), text(loading.ready)].filter((code) => code !== ''),
    known: unloaded !== '' && returned !== '',
  }
}

/** Une tournée est partie : une heure de départ est posée, ou son statut le dit à lui seul (comme `TourDeparture::hasDeparted`). */
export const hasDeparted = (tour: { actualStartAt?: string | null; status: string }, codes: ReturnCodes) =>
  tour.actualStartAt != null || codes.departedTourStatuses.includes(tour.status) || codes.terminalTourStatuses.includes(tour.status)

/** Ce qui a été constaté au déchargement : l'opération tant qu'elle attend l'envoi, ensuite la ligne du serveur (survit à la purge de l'outbox). */
const constat = (line: TruckLine) => (line.unload?.kind === 'pending' ? line.unload : { condition: line.unloadCondition ?? null, reason: line.unloadReason ?? null })

/** L'état constaté au déchargement. */
export function conditionOf(line: TruckLine, codes: ReturnCodes): ReturnCondition | null {
  const { condition: code } = constat(line)
  return code === null ? null : codes.conditions.find((condition) => condition.code === code) ?? null
}

/** Le motif constaté au déchargement. */
export const unloadReasonOf = (line: TruckLine) => constat(line).reason

/** Déchargé, sur l'appareil ou au serveur, ou déjà retourné : ne se décharge plus. */
export const isUnloaded = (line: TruckLine, codes: ReturnCodes) =>
  codes.known && (line.shown === codes.unloaded || line.shown === codes.returned || line.unload?.kind === 'pending')

/**
 * Range chaque colis dans un seul groupe : retourné ; déchargé (exception si
 * l'état constaté exige un motif, endommagé…) ; à livrer (chargé) ; à
 * retourner (refusé, non livré, ou chargé sans livraison possible : tournée en
 * retour seul, colis replanifié) ; exception de préparation (manquant,
 * endommagé…). Les colis livrés sont seulement comptés ; ceux jamais chargés
 * (à préparer, prêts) ne sont pas dans le camion, pas plus que ceux restés chez le chauffeur précédent.
 */
export function groupLines(lines: TruckLine[], codes: ReturnCodes, returnOnly = false) {
  const groups: Record<GroupKey, TruckLine[]> = { toDeliver: [], toReturn: [], exceptions: [], unloaded: [], returned: [] }
  const stranded: TruckLine[] = []
  let delivered = 0

  for (const line of lines) {
    if (isStranded(line)) stranded.push(line)
    else if (codes.known && line.shown === codes.returned) groups.returned.push(line)
    else if (isUnloaded(line, codes)) groups[conditionOf(line, codes)?.requiresReason ? 'exceptions' : 'unloaded'].push(line)
    else if (line.shown === codes.loaded && !returnOnly && line.replanned !== true) groups.toDeliver.push(line)
    else if (codes.returnable.includes(line.shown)) groups.toReturn.push(line)
    else if (line.shown === codes.delivered) delivered += 1
    else if (codes.known && !codes.beforeLoading.includes(line.shown)) groups.exceptions.push(line)
  }

  return { groups, remaining: [...groups.toDeliver, ...groups.toReturn], stranded, delivered }
}

/** Un colis du camion se décharge : chargé, refusé ou non livré, pas encore déchargé, et pas resté chez le chauffeur précédent. */
export const unloadable = (line: TruckLine, codes: ReturnCodes) => codes.known && !isStranded(line) && !isUnloaded(line, codes) && codes.returnable.includes(line.shown)

/** Ce qu'un code scanné désigne dans ce camion ; rien n'est écrit. */
export function findLine(inventory: TruckInventory, code: string): ScanResult {
  const found = code.trim() === '' ? [] : inventory.lines.filter((line) => matchesCode(line.package, code))
  if (found.length === 0) return { kind: 'unknown' }
  if (found.length > 1) return { kind: 'ambiguous' }

  const [line] = found
  if (isUnloaded(line, inventory.codes)) return { kind: 'already', line }
  return unloadable(line, inventory.codes) ? { kind: 'ok', line } : { kind: 'notInTruck', line }
}
