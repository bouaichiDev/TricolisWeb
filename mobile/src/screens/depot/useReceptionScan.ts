import { useRef, useState } from 'react'

import type { EntryMode, Photo } from '@/depot/entryMode'
import { findOrder, scanDecision } from '@/depot/receptions/selectors'
import type { Condition, Finding, PackageView, ReceptionView } from '@/depot/receptions/types'
import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { storageMessage } from '@/runtime/storageMessage'

import { describeFinding } from './PackageRow'
import type { ScanNotice } from './ScanDock'

const t = fr.depot.reception
const ex = fr.depotReception.exceptions
const RECEIVED: Finding = { presence: 'received', condition: 'intact', comment: null }
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export type ScanMode = 'fast' | 'detail'

/**
 * Le scan d'une réception. En scan rapide, un colis attendu se constate « reçu, intact » d'un geste, et le champ
 * garde le focus pour le suivant : c'est le même constat que celui de la fiche, écrit sur l'appareil puis parti à la
 * synchronisation. Un colis déjà constaté, en attente ou en conflit n'est jamais effacé par un scan.
 * « Avec constat » : chaque scan ouvre la fiche. Un numéro de commande de la réception filtre la liste (`onOrder`).
 * Un code inconnu n'est jamais créé : il se signale (`unknown`, puis `reportUnknown`). Chaque constat dit comment
 * son code a été saisi (`entryMode`) ; ouvert depuis la liste, c'est un choix à la main.
 */
export function useReceptionScan(reception: ReceptionView, afterWrite: () => Promise<void>, initialCode?: string, onOrder?: (orderId: string) => void) {
  const { receptions } = useServices()
  const [mode, setMode] = useState<ScanMode>('fast')
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [last, setLast] = useState<PackageView | null>(null)
  const [checking, setChecking] = useState<PackageView | null>(() => (initialCode ? receptions.repository.findByBarcode(reception, initialCode) : null))
  const [seed, setSeed] = useState<Condition>('intact')
  const [focusToken, setFocusToken] = useState(0)
  const [unknown, setUnknown] = useState<string | null>(null)
  const [reporting, setReporting] = useState<string | null>(null)
  const entry = useRef<EntryMode>('manual')
  // Un second scan avant la relecture de la liste : le même colis ne part pas deux fois.
  const writing = useRef(new Set<string>())

  async function receive(pkg: PackageView, code: string, entryMode: EntryMode) {
    writing.current.add(pkg.id)
    try {
      await receptions.commands.check(reception, pkg, RECEIVED, [], entryMode)
      setNotice({ tone: 'info', code, title: describeFinding(RECEIVED), stage: 'device' })
      await afterWrite()
    } catch (error) {
      // Disque plein ou base occupée : l'agent doit savoir que ce constat n'est pas enregistré.
      setNotice({ tone: 'danger', code, message: storageMessage(error) })
    } finally {
      writing.current.delete(pkg.id)
    }
  }

  function notFound(code: string) {
    const order = findOrder(reception.packages, code)
    if (order !== null && onOrder) {
      onOrder(order.id)
      return setNotice({ tone: 'info', code, message: fr.depotReception.orders.filtered(order.number) })
    }
    if (reception.exceptions.some((exception) => same(exception.code, code))) return setNotice({ tone: 'warning', title: t.unknownTitle, code, message: ex.already(code) })
    setUnknown(code)
    setNotice({ tone: 'danger', title: t.unknownTitle, code, message: fr.receptions.notInReception(code) })
  }

  function scanned(code: string, entryMode: EntryMode = 'manual') {
    const pkg = receptions.repository.findByBarcode(reception, code)
    setLast(pkg)
    setUnknown(null)
    if (pkg === null) return notFound(code)
    if (mode === 'detail') {
      setNotice(null)
      setSeed('intact')
      entry.current = entryMode
      return setChecking(pkg)
    }
    const shown = pkg.barcode ?? code
    if (scanDecision(pkg) === 'already' || writing.current.has(pkg.id)) {
      return setNotice({ tone: 'warning', title: t.alreadyTitle, code: shown, message: describeFinding(pkg.local?.kind === 'pending' ? pkg.local.proposed : pkg) })
    }
    void receive(pkg, shown, entryMode)
  }

  /** La fiche d'un colis, depuis la liste : part de son état ordinaire. */
  function open(pkg: PackageView) {
    setSeed('intact')
    entry.current = 'manual'
    setChecking(pkg)
  }

  /** Le dernier colis scanné a un problème : la fiche s'ouvre sur un colis abîmé ; déjà signalé, sur son état ordinaire pour le corriger. */
  function report() {
    const current = reception.packages.find((pkg) => pkg.id === last?.id)
    if (current === undefined) return
    setSeed(notice?.tone === 'warning' ? 'intact' : 'damaged')
    setChecking(current)
  }

  function closeSheet() {
    setChecking(null)
    setReporting(null)
    setFocusToken((token) => token + 1)
  }

  async function save(found: Finding, photos: Photo[]) {
    const code = checking!.barcode ?? checking!.id
    await receptions.commands.check(reception, checking!, found, photos, entry.current)
    const damaged = found.condition === 'damaged'
    setNotice({ tone: found.presence === 'missing' || damaged ? 'warning' : 'info', code, title: describeFinding(found), stage: 'device', ...(damaged ? { message: fr.depotReception.damage.anomalyQueued } : {}) })
    closeSheet()
    await afterWrite()
  }

  /** Signaler le dernier code inconnu : la fiche s'ouvre ; à l'enregistrement, l'opération part en file. */
  function reportUnknown() {
    if (unknown !== null) setReporting(unknown)
  }

  async function saveReport(comment: string | null, photo?: Photo) {
    const code = reporting!
    await receptions.commands.reportUnknown(reception, code, comment, photo)
    setUnknown(null)
    setNotice({ tone: 'info', code, title: t.unknownTitle, message: ex.queued, stage: 'device' })
    closeSheet()
    await afterWrite()
  }

  return { mode, setMode, notice, setNotice, checking, seed, focusToken, last, unknown, reporting, scanned, open, report, closeSheet, save, reportUnknown, saveReport }
}
