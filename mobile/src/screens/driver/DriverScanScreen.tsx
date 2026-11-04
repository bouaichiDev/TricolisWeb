import { useRouter } from 'expo-router'
import { useState } from 'react'

import { fr } from '@/i18n/fr'
import { Button, EmptyState, ScanFeedback, Screen } from '@/ui'

import { CameraScanner } from '../depot/CameraScanner'
import { ScanField } from '../depot/ScanField'

const { scanScreen: text } = fr

/**
 * Provisoire : lit un code (douchette ou caméra) et mène aux tournées. Il n'écrit rien ;
 * l'orientation selon ce qu'est le code viendra avec l'écran définitif.
 */
export function DriverScanScreen() {
  const router = useRouter()
  const [code, setCode] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)

  return (
    <Screen title={text.title} brand>
      <ScanField onCode={setCode} autoFocus={false} />
      <Button label={text.camera} icon="camera" variant="secondary" inline onPress={() => setCamera(true)} testID="scan-camera" />
      {code === null
        ? <EmptyState icon="barcode" title={text.emptyTitle} message={text.driverEmpty} testID="scan-empty" />
        : <ScanFeedback tone="info" title={text.read} code={code} detail={text.driverHint} testID="scan-feedback" />}
      {code === null ? null : <Button label={text.openTours} icon="truck" inline onPress={() => router.push('/driver/tours')} testID="scan-open-tours" />}
      <CameraScanner visible={camera} onCode={setCode} onClose={() => setCamera(false)} />
    </Screen>
  )
}
