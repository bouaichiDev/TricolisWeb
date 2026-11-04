import { useRouter } from 'expo-router'
import { useState } from 'react'

import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { Button, EmptyState, ScanFeedback, Screen } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { DepotPicker, useDepotChoice } from './DepotPicker'
import { ScanField } from './ScanField'

const { scanScreen: text } = fr

type Result = { kind: 'missing' | 'ambiguous'; code: string }

/**
 * Provisoire : la lecture de `PackageSearchScreen`, seule : un code du dépôt ouvre la fiche du
 * colis. Il n'écrit rien ; l'orientation vers la réception ou la préparation viendra ensuite.
 */
export function DepotScanScreen() {
  const router = useRouter()
  const { stock } = useServices()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const [result, setResult] = useState<Result | null>(null)
  const [camera, setCamera] = useState(false)

  async function scanned(code: string) {
    if (depotId === null) return
    const found = await stock.repository.findPackages(depotId, code)
    setResult(found.length === 0 ? { kind: 'missing', code } : found.length > 1 ? { kind: 'ambiguous', code } : null)
    if (found.length === 1) router.push(`/depot/packages/${found[0].id}?depot=${depotId}`)
  }

  const onCode = (code: string) => { void scanned(code) }

  return (
    <Screen title={text.title} subtitle={depot?.name ?? null} brand>
      {depotId === null ? <EmptyState icon="warehouse" title={text.noDepot} testID="scan-no-depot" /> : (
        <>
          <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
          <ScanField onCode={onCode} />
          <Button label={text.camera} icon="camera" variant="secondary" inline onPress={() => setCamera(true)} testID="scan-camera" />
          {result === null ? <EmptyState icon="barcode" title={text.emptyTitle} message={text.depotEmpty} testID="scan-empty" /> : null}
          {result?.kind === 'missing' ? <ScanFeedback tone="danger" title={text.notFound} detail={fr.stock.notInDepot(result.code)} testID="scan-feedback" /> : null}
          {result?.kind === 'ambiguous' ? <ScanFeedback tone="warning" title={text.ambiguous} detail={text.ambiguousDetail(result.code)} testID="scan-feedback" /> : null}
        </>
      )}
      <CameraScanner visible={camera} onCode={onCode} onClose={() => setCamera(false)} />
    </Screen>
  )
}
