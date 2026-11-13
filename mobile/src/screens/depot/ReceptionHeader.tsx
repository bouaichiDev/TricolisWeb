import { StyleSheet } from 'react-native'

import { orderGroups, type ReceptionFilter } from '@/depot/receptions/selectors'
import type { ReceptionView } from '@/depot/receptions/types'
import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { fr } from '@/i18n/fr'
import { Banner, Button, ProgressIndicator, Segmented, StageBadge, Text, type, usePalette } from '@/ui'

import { ReceptionExceptions } from './ReceptionExceptions'
import { ReceptionOrders } from './ReceptionOrders'
import type { ScanMode } from './useReceptionScan'

const t = fr.depot.reception
const FILTERS: ReceptionFilter[] = ['all', 'todo', 'issues']

interface ReceptionHeaderProps {
  reception: ReceptionView
  /** Le mode de scan, quand l'agent peut constater. */
  scan: { mode: ScanMode; setMode: (mode: ScanMode) => void } | null
  filter: ReceptionFilter
  onFilter: (filter: ReceptionFilter) => void
  orderId: string | null
  onOrder: (orderId: string | null) => void
  onKeepClose: (operationId: string) => void
}

/** L'en-tête du travail sur une réception : progression, ce qui attend, colis inconnus signalés, commandes, filtres. */
export function ReceptionHeader({ reception, scan, filter, onFilter, orderId, onOrder, onKeepClose }: ReceptionHeaderProps) {
  const palette = usePalette()
  const referentials = useReferentials()
  const { progress, closeConflict } = reception

  return (
    <>
      <ProgressIndicator value={progress.received + progress.missing} total={progress.total} label={t.progress} testID="progress" />
      {progress.waiting > 0 ? <StageBadge stage="device" label={fr.receptions.waiting(progress.waiting)} /> : null}
      {progress.conflicts > 0 ? <Banner tone="warning" message={fr.receptions.conflicts(progress.conflicts)} /> : null}
      {reception.closing ? <Banner tone="warning" message={fr.receptions.close.pending} /> : null}
      {closeConflict ? (
        <>
          <Banner tone="warning" message={closeConflict.message ?? fr.receptions.conflict.title} />
          <Text style={[styles.value, { color: palette.text }]}>{fr.receptions.close.server(statusLabel(referentials, 'reception', String(closeConflict.server.status ?? '')))}</Text>
          <Button label={fr.receptions.close.keep} icon="server" variant="secondary" onPress={() => onKeepClose(closeConflict.operationId)} testID="keep-close" />
        </>
      ) : null}
      <ReceptionExceptions exceptions={reception.exceptions} />
      {scan ? (
        <Segmented
          options={[
            { value: 'fast', label: t.modes.fast, icon: 'timer', testID: 'scan-mode-fast' },
            { value: 'detail', label: t.modes.detail, icon: 'clipboard', testID: 'scan-mode-detail' },
          ]}
          value={scan.mode}
          onChange={scan.setMode}
        />
      ) : null}
      <ReceptionOrders groups={orderGroups(reception.packages)} selected={orderId} onSelect={onOrder} />
      <Segmented variant="tabs" options={FILTERS.map((key) => ({ value: key, label: t.filters[key], testID: `filter-${key}` }))} value={filter} onChange={onFilter} />
    </>
  )
}

const styles = StyleSheet.create({
  value: { ...type.small },
})
