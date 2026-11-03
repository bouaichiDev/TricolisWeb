import { useState } from 'react'
import { Text } from 'react-native'

import type { StockLocationRow } from '@/depot/stock/types'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { storageMessage } from '@/runtime/storageMessage'
import { Banner, Button, ListScreen, usePalette } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { ScanField } from './ScanField'

type Notice = { tone: 'danger' | 'info'; message: string }

/**
 * Ranger au dépôt : on scanne l'emplacement, puis les colis à la suite, sans
 * toucher l'écran. Scanner un autre emplacement change de destination. Chaque
 * colis part en opération `package.store` (hors ligne compris).
 */
export function StoreScreen({ depotId }: { depotId: string }) {
  const { stock } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const [location, setLocation] = useState<StockLocationRow | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [stored, setStored] = useState<string[]>([])
  const [camera, setCamera] = useState(false)

  async function scanned(code: string) {
    const place = await stock.repository.findLocation(depotId, code)
    if (place !== null || location === null) {
      setLocation(place ?? location)
      setNotice(place === null ? { tone: 'danger', message: fr.stock.store.unknownLocation(code) } : null)
      return
    }

    const found = await stock.repository.findPackages(depotId, code)
    if (found.length !== 1) return setNotice({ tone: 'danger', message: found.length === 0 ? fr.stock.notInDepot(code) : fr.stock.store.ambiguous(code) })
    const pkg = found[0]

    const shown = pkg.local?.kind === 'pending' ? pkg.local.locationId : pkg.locationId
    if (shown === location.id) return setNotice({ tone: 'info', message: fr.stock.store.already(pkg.barcode ?? code) })

    await stock.commands.store(depotId, pkg, location)
    setStored((codes) => [...codes.filter((known) => known !== (pkg.barcode ?? pkg.id)), pkg.barcode ?? pkg.id])
    setNotice(null)
    await runner.refresh()
    runner.syncSoon()
  }

  function onScan(code: string) {
    // Disque plein ou base occupée : l'agent doit savoir que ce rangement n'est pas enregistré.
    scanned(code).catch((error: unknown) => setNotice({ tone: 'danger', message: storageMessage(error) }))
  }

  return (
    <ListScreen
      title={fr.stock.store.title}
      footer={location !== null ? <Button label={fr.stock.store.change} variant="secondary" onPress={() => setLocation(null)} testID="change-location" /> : null}
      header={(
        <>
          <Text style={{ color: palette.text, fontWeight: '600' }}>{location === null ? fr.stock.store.scanLocation : fr.stock.store.location(location.code)}</Text>
          <ScanField onCode={onScan} />
          <Button label={fr.receptions.scanCamera} variant="secondary" onPress={() => setCamera(true)} />
          {notice ? <Banner tone={notice.tone} message={notice.message} testID="scan-notice" /> : null}
          {stored.length > 0 ? <Text style={{ color: palette.warning }}>{fr.stock.store.queued(stored.length)}</Text> : null}
        </>
      )}
      data={stored}
      keyExtractor={(code) => code}
      renderItem={(code) => <Text style={{ color: palette.text }}>{code}</Text>}
    >
      <CameraScanner visible={camera} onCode={(code) => { setCamera(false); onScan(code) }} onClose={() => setCamera(false)} />
    </ListScreen>
  )
}
