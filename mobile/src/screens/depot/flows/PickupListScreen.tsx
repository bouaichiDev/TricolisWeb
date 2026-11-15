import { useRouter } from 'expo-router'
import { useState } from 'react'

import { usePickups } from '@/depot/flows/useFlows'
import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { useReloadOnFocus } from '@/runtime/useReloadOnFocus'
import { Card, EmptyState, ListRow, ListScreen, StageBadge } from '@/ui'

import { useDepotChoice } from '../DepotPicker'
import { ScanDock, type ScanNotice } from '../ScanDock'

const t = fr.depotPickups

/** Les retraits client attendus au dépôt : ouvrir le bon par son n° de commande ou en scannant un de ses colis. */
export function PickupListScreen({ onBack }: { onBack?: () => void }) {
  const router = useRouter()
  const { pickups } = useServices()
  const { depotId } = useDepotChoice()
  const { data: list, reload } = usePickups(depotId)
  useReloadOnFocus(reload)
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const open = (id: string, code?: string) => router.push(`/depot/pickups/${id}?depot=${depotId}${code ? `&code=${encodeURIComponent(code)}` : ''}`)

  async function scanned(code: string) {
    if (depotId === null) return
    const found = await pickups.find(depotId, code)
    if (found === null) return setNotice({ tone: 'warning', code, message: t.notFound(code) })
    open(found.id, found.packages.some((pkg) => pkg.barcode === code) ? code : undefined)
  }

  return (
    <ListScreen
      title={t.title}
      onBack={onBack}
      data={list}
      keyExtractor={(pickup) => pickup.id}
      footer={<ScanDock notice={notice} onCode={(code) => { void scanned(code) }} />}
      empty={<EmptyState icon="package" title={t.empty} testID="pickups-empty" />}
      renderItem={(pickup) => (
        <Card flush>
          <ListRow
            icon="user"
            iconTone={pickup.problem ? 'danger' : pickup.packages.some((pkg) => !pkg.atDepot && !pkg.handedOver) ? 'warning' : undefined}
            title={[pickup.orderNumber, pickup.customerName].filter(Boolean).join(' · ')}
            subtitle={t.remaining(pickup.remaining.length, pickup.packages.length)}
            meta={pickup.contactName}
            trailing={pickup.waiting ? <StageBadge stage="device" label={t.waiting} /> : null}
            onPress={() => open(pickup.id)}
            testID={`pickup-${pickup.orderNumber ?? pickup.id}`}
          />
        </Card>
      )}
    />
  )
}
