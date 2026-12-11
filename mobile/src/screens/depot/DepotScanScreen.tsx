import { type Href, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'

import { lookupCode } from '@/depot/scan/lookup'
import { destinationHref, orientScan, type ScanDestination, type ScanOutcome } from '@/depot/scan/orient'
import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { Button, type ButtonVariant, EmptyState, type IconName, ScanViewfinder, Screen } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { DepotPicker, useDepotAccess, useDepotChoice } from './DepotPicker'
import { ScanDock, type ScanNotice } from './ScanDock'

const { scanScreen: text } = fr
const t = fr.depot.scan

/** Ce qu'un code répond à l'agent, selon ce qu'il est. Vert jamais : rien n'est écrit ici. */
function noticeOf(outcome: ScanOutcome): ScanNotice {
  const { kind, code } = outcome
  const title = t.titles[kind]
  if (kind === 'location') return { tone: 'info', title, code: outcome.locationCode ?? code, message: outcome.destinations.length === 0 ? t.locationOnly : null }
  if (kind === 'package') return { tone: 'info', title, code }
  if (kind === 'ambiguous') return { tone: 'warning', title, code, message: t.ambiguous }
  if (kind === 'inTruck') return { tone: 'warning', title, code, message: t.inTruck(outcome.tours ?? []) }
  if (kind === 'handled') return { tone: 'info', title, code, message: t.handled }
  return { tone: 'danger', title, code, message: t.unknown }
}

function gesture(destination: ScanDestination): { label: string; icon: IconName } {
  switch (destination.kind) {
    case 'store': return { label: t.action.store(destination.code), icon: 'mapPin' }
    case 'check': return { label: t.action.check(destination.number), icon: 'inbox' }
    case 'confirm': return { label: t.action.confirm(destination.number), icon: 'undo' }
    case 'prepare': return { label: t.action.prepare(destination.number), icon: 'clipboard' }
    case 'package': return { label: t.action.package, icon: 'package' }
    case 'search': return { label: t.action.search, icon: 'search' }
  }
}

const hrefOf = (destination: ScanDestination) => destinationHref(destination) as Href

/**
 * Le scanner du dépôt : il lit un code, dit ce qu'il est, et mène au bon écran selon ce que l'agent peut faire. Il
 * n'écrit rien : la confirmation, la préparation, le rangement restent à l'écran d'arrivée. Un seul geste possible
 * s'ouvre directement ; plusieurs, ils s'offrent sous le pouce.
 */
export function DepotScanScreen() {
  const router = useRouter()
  const services = useServices()
  const access = useDepotAccess()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)
  const [focusToken, setFocusToken] = useState(0)

  // De retour d'un écran d'arrivée, le champ reprend le focus pour le code suivant.
  useFocusEffect(useCallback(() => { setFocusToken((token) => token + 1) }, []))

  async function scanned(code: string) {
    if (depotId === null) return
    setFailed(null)
    try {
      const found = orientScan(code, depotId, await lookupCode(services, depotId, code, access), access)
      setOutcome(found)
      if (found.direct) router.push(hrefOf(found.destinations[0]))
    } catch {
      setOutcome(null)
      setFailed(code)
    }
  }

  const onCode = (code: string) => { void scanned(code) }
  const notice: ScanNotice | null = failed !== null ? { tone: 'danger', code: failed, message: t.failed } : outcome ? noticeOf(outcome) : null
  const variant = (index: number): ButtonVariant => (index === 0 ? 'primary' : 'secondary')

  return (
    <Screen
      title={text.title}
      subtitle={depot?.name ?? null}
      brand
      footer={depotId === null ? null : (
        <ScanDock
          notice={notice}
          onCode={onCode}
          onCamera={() => setCamera(true)}
          cameraTestID="scan-camera"
          focusToken={focusToken}
          noticeTestID="scan-feedback"
          actions={outcome && outcome.destinations.length > 0 ? outcome.destinations.map((destination, index) => (
            <Button key={String(hrefOf(destination))} {...gesture(destination)} variant={variant(index)} size="sm" onPress={() => router.push(hrefOf(destination))} testID={`scan-go-${destination.kind}`} />
          )) : undefined}
        />
      )}
    >
      {depotId === null ? <EmptyState icon="warehouse" title={text.noDepot} testID="scan-no-depot" /> : (
        <>
          <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
          {notice === null ? <ScanViewfinder label={text.camera} hint={t.hint} onPress={() => setCamera(true)} testID="scan-camera-start" /> : null}
        </>
      )}
      <CameraScanner visible={camera} onCode={onCode} onClose={() => setCamera(false)} />
    </Screen>
  )
}
