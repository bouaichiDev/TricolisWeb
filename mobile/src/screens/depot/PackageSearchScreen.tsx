import { useRouter } from 'expo-router'
import { useState } from 'react'

import { usePackageSearch } from '@/depot/stock/useStock'
import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { Button, EmptyState, ListScreen, LoadingSkeleton, PackageCard, Screen, TextField } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { DepotPicker, useDepotAccess, useDepotChoice } from './DepotPicker'
import { ScanDock, type ScanNotice } from './ScanDock'

/** Ce que la recherche sert au plus (`StockRepository.search`) : au-delà, elle se précise. */
const SEARCH_LIMIT = 50

/**
 * Les colis du dépôt, lus sur l'appareil : un scan ouvre la fiche du colis,
 * la recherche porte sur code, référence, commande et client.
 */
export function PackageSearchScreen({ initialQuery = '' }: { initialQuery?: string }) {
  const router = useRouter()
  const { stock } = useServices()
  const access = useDepotAccess()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const [query, setQuery] = useState(initialQuery)
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [camera, setCamera] = useState(false)
  const { data: packages, loading } = usePackageSearch(access.stock ? depotId : null, query)

  if (!access.stock) return <Screen title={fr.stock.title} brand><EmptyState icon="lock" title={fr.depot.noAccess.stock} message={fr.depot.noAccess.message} testID="stock-no-access" /></Screen>

  const open = (id: string) => router.push(`/depot/packages/${id}?depot=${depotId}`)

  async function scanned(code: string) {
    if (depotId === null) return
    const found = await stock.repository.findPackages(depotId, code)
    setNotice(found.length === 0
      ? { tone: 'danger', title: fr.scanScreen.notFound, code, message: fr.stock.notInDepot(code) }
      : found.length > 1 ? { tone: 'warning', title: fr.scanScreen.ambiguous, code, message: fr.stock.ambiguous(code) } : null)
    if (found.length === 1) open(found[0].id)
    if (found.length > 1) setQuery(code)
  }

  return (
    <ListScreen
      manifest
      title={fr.stock.title}
      subtitle={depot?.name ?? null}
      brand
      footer={access.store && depotId !== null
        ? <Button label={fr.stock.store.open} icon="mapPin" onPress={() => router.push(`/depot/store?depot=${depotId}`)} testID="open-store" />
        : null}
      header={(
        <>
          <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
          {/* Parcourir le stock n'ouvre pas le clavier d'office : il prendrait la barre et la liste. */}
          <ScanDock notice={notice} onCode={(code) => { void scanned(code) }} onCamera={() => setCamera(true)} cameraTestID="stock-camera" autoFocus={false} />
          <TextField label={fr.stock.search} icon="search" value={query} onChangeText={setQuery} autoCorrect={false} hint={packages.length >= SEARCH_LIMIT ? fr.depot.store.limit : null} testID="package-search" />
          {loading ? <LoadingSkeleton variant="card" rows={3} /> : null}
        </>
      )}
      empty={loading ? null : <EmptyState icon="boxes" title={fr.stock.empty} testID="stock-empty" />}
      data={packages}
      keyExtractor={(pkg) => pkg.id}
      renderItem={(pkg) => (
        <PackageCard
          barcode={pkg.barcode ?? pkg.id}
          subtitle={fr.stock.order(pkg.order.number, pkg.order.customer.name)}
          details={[{ text: fr.stock.location(pkg.locationCode), icon: 'mapPin' }]}
          stage={pkg.local?.kind === 'pending' ? 'device' : null}
          stageLabel={pkg.local?.kind === 'pending' ? fr.stock.pending(pkg.local.locationCode) : undefined}
          tone={pkg.local?.kind === 'conflict' ? 'warning' : undefined}
          onPress={() => open(pkg.id)}
          testID={`package-${pkg.barcode}`}
        />
      )}
    >
      <CameraScanner visible={camera} onCode={(code) => { void scanned(code) }} onClose={() => setCamera(false)} />
    </ListScreen>
  )
}
