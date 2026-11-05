import { useRef, useState } from 'react'

import type { Photo } from '@/depot/receptions/commands'
import { scanDecision } from '@/depot/receptions/selectors'
import type { Condition, Finding, PackageView, ReceptionView } from '@/depot/receptions/types'
import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { storageMessage } from '@/runtime/storageMessage'

import { describeFinding } from './PackageRow'
import type { ScanNotice } from './ScanDock'

const t = fr.depot.reception
const RECEIVED: Finding = { presence: 'received', condition: 'intact', comment: null }

export type ScanMode = 'fast' | 'detail'

/**
 * Le scan d'une réception. En scan rapide, un colis attendu se constate « reçu, intact » d'un geste, et le champ
 * garde le focus pour le suivant : c'est le même constat que celui de la fiche, écrit sur l'appareil puis parti à la
 * synchronisation. Un colis déjà constaté, en attente ou en conflit n'est jamais effacé par un scan.
 * « Avec constat » : chaque scan ouvre la fiche.
 */
export function useReceptionScan(reception: ReceptionView, afterWrite: () => Promise<void>, initialCode?: string) {
  const { receptions } = useServices()
  const [mode, setMode] = useState<ScanMode>('fast')
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [last, setLast] = useState<PackageView | null>(null)
  const [checking, setChecking] = useState<PackageView | null>(() => (initialCode ? receptions.repository.findByBarcode(reception, initialCode) : null))
  const [seed, setSeed] = useState<Condition>('intact')
  const [focusToken, setFocusToken] = useState(0)
  // Un second scan avant la relecture de la liste : le même colis ne part pas deux fois.
  const writing = useRef(new Set<string>())

  async function receive(pkg: PackageView, code: string) {
    writing.current.add(pkg.id)
    try {
      await receptions.commands.check(reception, pkg, RECEIVED)
      setNotice({ tone: 'info', code, title: describeFinding(RECEIVED), stage: 'device' })
      await afterWrite()
    } catch (error) {
      // Disque plein ou base occupée : l'agent doit savoir que ce constat n'est pas enregistré.
      setNotice({ tone: 'danger', code, message: storageMessage(error) })
    } finally {
      writing.current.delete(pkg.id)
    }
  }

  function scanned(code: string) {
    const pkg = receptions.repository.findByBarcode(reception, code)
    setLast(pkg)
    if (pkg === null) return setNotice({ tone: 'danger', title: t.unknownTitle, code, message: fr.receptions.notInReception(code) })
    if (mode === 'detail') {
      setNotice(null)
      setSeed('intact')
      return setChecking(pkg)
    }
    const shown = pkg.barcode ?? code
    if (scanDecision(pkg) === 'already' || writing.current.has(pkg.id)) {
      return setNotice({ tone: 'warning', title: t.alreadyTitle, code: shown, message: describeFinding(pkg.local?.kind === 'pending' ? pkg.local.proposed : pkg) })
    }
    void receive(pkg, shown)
  }

  /** La fiche d'un colis, depuis la liste : part de son état ordinaire. */
  function open(pkg: PackageView) {
    setSeed('intact')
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
    setFocusToken((token) => token + 1)
  }

  async function save(found: Finding, photo?: Photo) {
    const code = checking!.barcode ?? checking!.id
    await receptions.commands.check(reception, checking!, found, photo)
    setNotice({ tone: found.presence === 'missing' || found.condition === 'damaged' ? 'warning' : 'info', code, title: describeFinding(found), stage: 'device' })
    closeSheet()
    await afterWrite()
  }

  return { mode, setMode, notice, setNotice, checking, seed, focusToken, last, scanned, open, report, closeSheet, save }
}
