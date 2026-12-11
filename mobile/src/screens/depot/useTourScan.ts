import { useRef, useState } from 'react'

import type { EntryMode, Photo } from '@/depot/entryMode'
import type { prepareRules } from '@/depot/tours/prepareRules'
import type { LineView, TourView } from '@/depot/tours/types'
import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { storageMessage } from '@/runtime/storageMessage'

import type { ScanNotice } from './ScanDock'

const t = fr.depot.tour
const same = (a: string | null, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Préparer une tournée : scanner un colis le marque prêt d'un geste ; scanner un emplacement n'affiche que ses colis ;
 * toucher un colis ouvre sa fiche. Un colis figé (`frozenSources`) ne s'ouvre pas : le retour dit pourquoi.
 * Chaque préparation dit comment son code a été saisi (`entryMode`) ; ouverte depuis la liste, c'est un choix à la main.
 */
export function useTourScan(tour: TourView, rules: ReturnType<typeof prepareRules>, label: (code: string) => string, afterWrite: () => Promise<void>, initialCode?: string) {
  const { tours } = useServices()
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [filter, setFilter] = useState<string | null>(null)
  const [focusToken, setFocusToken] = useState(0)
  const [editing, setEditing] = useState<LineView | null>(null)
  const [initialDone, setInitialDone] = useState(initialCode === undefined)
  const entry = useRef<EntryMode>('manual')

  // Le code venu du scanner, une fois les règles lues : sa fiche s'ouvre, si la préparation peut encore y toucher.
  if (!initialDone && rules.known) {
    setInitialDone(true)
    const line = tour.lines.find((entry) => same(entry.package.barcode, initialCode ?? ''))
    if (line && !rules.frozen.includes(line.shown)) setEditing(line)
  }

  /** La fiche d'un colis, si la préparation peut encore y toucher. */
  function open(line: LineView, entryMode: EntryMode = 'manual') {
    entry.current = entryMode
    if (!rules.known) return setNotice({ tone: 'warning', message: fr.tours.notConfigured })
    const code = line.package.barcode ?? line.package.id
    if (rules.frozen.includes(line.shown)) return setNotice({ tone: 'warning', title: t.frozenTitle, code, message: fr.tours.frozen(code, label(line.shown)) })
    setNotice(null)
    setEditing(line)
  }

  async function scanned(code: string, entryMode: EntryMode) {
    const found = await tours.repository.findLines(tour, code)
    if (found.length > 1) return setNotice({ tone: 'warning', title: t.ambiguousTitle, code, message: fr.tours.ambiguous(code) })
    if (found.length === 1) {
      // Seul un colis encore à préparer se prépare d'un geste : une anomalie, un conflit ou un colis déjà prêt
      // s'ouvrent dans leur fiche — jamais effacés par un scan.
      if (rules.ready === null || found[0].shown !== rules.pending || found[0].local?.kind === 'conflict') return open(found[0], entryMode)
      await tours.commands.prepare(tour, found[0], rules.ready, null, [], entryMode)
      setNotice({ tone: 'info', code, title: t.done(label(rules.ready)), stage: 'device' })
      return afterWrite()
    }
    const place = tour.lines.find((line) => same(line.locationCode, code))
    if (place) {
      setNotice(null)
      return setFilter(place.locationCode)
    }
    const elsewhere = await tours.repository.elsewhere(tour.depotId, code, tour.id)
    setNotice(elsewhere.length > 0
      ? { tone: 'danger', title: t.otherTour, code, message: fr.tours.otherTour(code, elsewhere) }
      : { tone: 'danger', title: t.unknownTitle, code, message: fr.tours.unknown(code) })
  }

  function onScan(code: string, entryMode: EntryMode = 'manual') {
    // Disque plein ou base occupée : l'agent doit savoir que ce scan n'est pas enregistré.
    scanned(code, entryMode).catch((error: unknown) => setNotice({ tone: 'danger', code, message: storageMessage(error) }))
  }

  function closeSheet() {
    setEditing(null)
    setFocusToken((token) => token + 1)
  }

  async function save(status: string, comment: string | null, photos: Photo[]) {
    await tours.commands.prepare(tour, editing!, status, comment, photos, entry.current)
    setNotice({ tone: status === rules.ready ? 'info' : 'warning', code: editing!.package.barcode ?? editing!.package.id, title: t.done(label(status)), stage: 'device' })
    closeSheet()
    await afterWrite()
  }

  return { notice, filter, setFilter, focusToken, editing, open, onScan, closeSheet, save }
}
