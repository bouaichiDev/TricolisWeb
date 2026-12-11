import { useRouter } from 'expo-router'
import { useState } from 'react'

import type { EntryMode } from '@/depot/entryMode'
import type { PalletView } from '@/depot/pallets/types'
import { usePalletList } from '@/depot/pallets/usePallets'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { useReloadOnFocus } from '@/runtime/useReloadOnFocus'
import { Button, Card, EmptyState, ListRow, ListScreen, StageBadge } from '@/ui'

import { useDepotAccess, useDepotChoice } from './DepotPicker'
import { ScanDock, type ScanNotice } from './ScanDock'

const t = fr.depotPallets

/** Les palettes actives du dépôt : en créer une (hors ligne), en ouvrir une par son étiquette ou dans la liste. */
export function PalletListScreen({ onBack }: { onBack?: () => void }) {
  const router = useRouter()
  const { pallets } = useServices()
  const { runner } = useSync()
  const access = useDepotAccess()
  const { depotId } = useDepotChoice()
  const { data: list, reload } = usePalletList(depotId)
  useReloadOnFocus(reload)
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const open = (pallet: Pick<PalletView, 'id'>) => router.push(`/depot/pallets/${pallet.id}?depot=${depotId}`)

  async function create() {
    if (depotId === null) return
    const id = await pallets.commands.create(depotId)
    runner.syncSoon()
    open({ id })
  }

  async function scanned(code: string, _mode: EntryMode) {
    if (depotId === null) return
    const pallet = await pallets.repository.findByReference(depotId, code)
    if (pallet !== null) return open(pallet)
    setNotice({ tone: 'warning', code, message: t.notFound })
  }

  return (
    <ListScreen
      title={t.title}
      onBack={onBack}
      data={list}
      keyExtractor={(pallet) => pallet.id}
      header={access.pallets ? <Button label={t.create} icon="plus" onPress={() => { void create() }} testID="pallet-create" /> : null}
      footer={<ScanDock notice={notice} onCode={(code, mode) => { void scanned(code, mode) }} />}
      empty={<EmptyState icon="boxes" title={t.empty} testID="pallets-empty" />}
      renderItem={(pallet) => (
        <Card flush>
          <ListRow
            icon="boxes"
            iconTone={pallet.locationId === null ? 'warning' : undefined}
            title={pallet.reference}
            subtitle={[t.location(pallet.locationCode), t.packages(pallet.packageIds.length)].join(' · ')}
            meta={t.weight(pallet.weight, pallet.volume)}
            trailing={pallet.waiting > 0 ? <StageBadge stage="device" label={t.waiting(pallet.waiting)} /> : null}
            onPress={() => open(pallet)}
            testID={`pallet-${pallet.reference}`}
          />
        </Card>
      )}
    />
  )
}
