import { type Href, useRouter } from 'expo-router'
import { useState } from 'react'

import { statusLabel } from '@/depot/receptions/useReceptions'
import { orientScan, scanRoute, type ScanTarget } from '@/driver/scan/orient'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { useServices } from '@/runtime/AppProvider'
import { Button, ScanFeedback, ScanViewfinder, Screen } from '@/ui'

import { CameraScanner } from '../depot/CameraScanner'
import { ScanField } from '../depot/ScanField'

const { scanScreen: common } = fr
const text = fr.driver.ui.scan

type Tone = 'success' | 'warning' | 'danger' | 'info'
interface Read { code: string; target: ScanTarget | null; referentials: Referentials | null }

function feedback({ target, referentials }: Read): { tone: Tone; title: string; detail?: string; action?: string } {
  if (target === null) return { tone: 'danger', title: text.readFailed }
  switch (target.kind) {
    case 'load': return { tone: 'info', title: target.transfer ? text.titles.transfer : text.titles.load, detail: target.transfer ? fr.driver.ui.custody.transfer : text.tour(target.tour.number), action: text.actions.load }
    case 'deliver': return { tone: 'info', title: text.titles.deliver, detail: text.stopDetail(target.tour.number, target.sequence), action: text.actions.deliver }
    case 'unload': return { tone: 'info', title: text.titles.unload, detail: text.tour(target.tour.number), action: text.actions.unload }
    case 'loaded': return { tone: 'info', title: text.titles.loaded, detail: text.tour(target.tour.number), action: text.actions.load }
    case 'notReady': return { tone: 'warning', title: text.titles.notReady, detail: statusLabel(referentials, 'order_service_package', target.line.shown), action: text.actions.load }
    case 'stranded': return { tone: 'warning', title: text.titles.stranded, detail: fr.driver.ui.custody.strandedHint }
    case 'settled': return { tone: 'info', title: text.titles.settled, detail: statusLabel(referentials, 'order_service_package', target.line.shown) }
    case 'restitution': return { tone: 'info', title: text.titles.restitution, action: text.actions.restitution }
    case 'restitutionDone': return { tone: 'info', title: text.titles.restitutionDone, action: text.actions.restitution }
    case 'ambiguous': return { tone: 'warning', title: common.ambiguous, detail: text.ambiguous(target.tours) }
    case 'unknown': return { tone: 'danger', title: common.notFound }
  }
}

/**
 * Le scanner : lit un code (douchette, caméra ou saisie) et dit tout de suite ce qu'il est et où aller,
 * selon l'état de sa tournée. Il n'écrit rien : le geste se fait à l'écran auquel il mène, avec sa commande et ses contrôles.
 */
export function DriverScanScreen() {
  const router = useRouter()
  const { driver, restitutions, referentials } = useServices()
  const [read, setRead] = useState<Read | null>(null)
  const [camera, setCamera] = useState(false)

  async function scanned(code: string) {
    try {
      const [tours, served] = await Promise.all([driver.repository.list(), referentials()])
      const view = await restitutions.repository.view().catch(() => null)
      setRead({ code, referentials: served, target: orientScan(code, { tours, referentials: served, restitution: view === null ? null : restitutions.repository.find(view, code) }) })
    } catch {
      setRead({ code, referentials: null, target: null })
    }
  }

  const shown = read === null ? null : feedback(read)
  const route = read?.target ? scanRoute(read.target) : null

  return (
    <Screen
      title={common.title}
      brand
      footer={(
        <>
          {read !== null && route !== null && shown?.action ? <Button label={shown.action} icon="navigation" onPress={() => router.push(route as Href)} testID="scan-go" /> : null}
          <ScanField onCode={(code) => { void scanned(code) }} autoFocus={false} />
        </>
      )}
    >
      <ScanViewfinder label={fr.driver.ui.load.camera} hint={fr.driver.ui.scan.empty} onPress={() => setCamera(true)} testID="scan-camera" />
      <CameraScanner visible={camera} onCode={(code) => { void scanned(code) }} onClose={() => setCamera(false)} />
      {read === null || shown === null ? null : <ScanFeedback tone={shown.tone} title={shown.title} code={read.code} detail={shown.detail} testID="scan-feedback" />}
      {read === null ? null : <Button label={common.openTours} icon="truck" variant="tertiary" inline onPress={() => router.push('/driver/tours')} testID="scan-open-tours" />}
    </Screen>
  )
}
