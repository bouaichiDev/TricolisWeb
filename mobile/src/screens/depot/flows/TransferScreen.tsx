import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { EntryMode } from '@/depot/entryMode'
import { useTransfer } from '@/depot/flows/useFlows'
import { otherTransferOf } from '@/depot/transfers/overlay'
import type { TransferLine } from '@/depot/transfers/types'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, Card, ConfirmBottomSheet, EmptyState, ListRow, ListScreen, LoadingSkeleton, Screen, Segmented, spacing, StageBadge, Text, TextField, type, usePalette } from '@/ui'

import { CameraScanner } from '../CameraScanner'
import { useDepotAccess } from '../DepotPicker'
import { ScanDock, type ScanNotice } from '../ScanDock'

const t = fr.depotTransfers

/**
 * Un transfert. Au départ, en préparation : « Ajouter » met un colis du stock dans le transfert, « Scan au départ » le
 * charge (un colis hors transfert n'y entre jamais par ce scan) ; expédier part avec les colis chargés. À l'arrivée :
 * lecture seule, la réception générée constate chaque colis.
 */
export function TransferScreen({ depotId, id, onBack }: { depotId: string; id: string; onBack?: () => void }) {
  const router = useRouter()
  const { transfers, stock } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const access = useDepotAccess()
  const { data: transfer, loading, reload } = useTransfer(depotId, id)
  const [mode, setMode] = useState<'add' | 'load'>('add')
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [camera, setCamera] = useState(false)
  const [shipping, setShipping] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const after = useCallback(async () => { await reload(); await runner.refresh(); runner.syncSoon() }, [reload, runner])

  if (transfer === null) {
    return <Screen title={t.title} onBack={onBack}>{loading ? <LoadingSkeleton variant="card" rows={3} /> : <Banner tone="warning" message={t.empty} />}</Screen>
  }
  const editable = access.transfers && transfer.direction !== 'in' && transfer.status === 'preparing'
  const loaded = transfer.lines.filter((line) => line.status === 'loaded').length

  async function scanned(code: string, entry: EntryMode) {
    const line = transfers.lineOf(transfer!, code)
    if (mode === 'load') {
      if (line === null) return setNotice({ tone: 'danger', code, message: t.notInTransfer(code) })
      if (line.status === 'loaded') return setNotice({ tone: 'info', code, message: t.alreadyLoaded(code) })
      await transfers.load(transfer!, line.packageId, entry)
      setNotice({ tone: 'success', code, message: t.loaded(code), stage: 'device' })
      return after()
    }
    if (line !== null) return setNotice({ tone: 'info', code, message: t.added(code) })
    const found = await stock.repository.findPackages(depotId, code)
    if (found.length !== 1) return setNotice({ tone: 'danger', code, message: t.unknown(code) })
    const other = otherTransferOf(await transfers.list(depotId), transfer!.id, found[0].id)
    if (other !== null) return setNotice({ tone: 'danger', code, message: t.inOther(code, other.reference) })
    await transfers.content(transfer!, found[0].id, true)
    setNotice({ tone: 'success', code, message: t.added(code), stage: 'device' })
    await after()
  }

  const arrival = (line: TransferLine) => (line.arrival === null ? null
    : [t.arrival[line.arrival.presence] ?? line.arrival.presence, t.condition[line.arrival.condition]].filter(Boolean).join(', '))

  return (
    <ListScreen
      manifest
      title={transfer.reference}
      subtitle={t.route(transfer.fromDepotName, transfer.toDepotName)}
      onBack={onBack}
      data={transfer.lines}
      keyExtractor={(line) => line.packageId}
      footer={editable ? <ScanDock notice={notice} onCode={(code, entry) => { void scanned(code, entry) }} onCamera={() => setCamera(true)} cameraTestID="transfer-camera" /> : null}
      empty={<EmptyState icon="package" title={t.hintAdd} testID="transfer-empty" />}
      header={(
        <View style={styles.header}>
          <Text style={[type.label, { color: palette.text }]} testID="transfer-status">{[t.statuses[transfer.status], t.counts(transfer.lines.filter((line) => line.status !== 'planned').length, transfer.lines.length), transfer.transport].filter(Boolean).join(' · ')}</Text>
          {transfer.local ? <StageBadge stage="device" label={t.local} /> : null}
          {transfer.waiting > 0 ? <StageBadge stage="device" label={t.waiting(transfer.waiting)} /> : null}
          {transfer.problem ? (
            <View style={styles.header}>
              <Banner tone="danger" message={t.refused(transfer.problem.message)} testID="transfer-problem" />
              <Button label={t.dismiss} size="sm" variant="secondary" inline onPress={() => { void transfers.dismiss(transfer.problem!.operationId).then(after) }} />
            </View>
          ) : null}
          {transfer.direction === 'in' || transfer.status === 'shipped' ? <Banner tone="info" message={t.arrivalHint} /> : null}
          {transfer.direction === 'in' && transfer.receptionIds[0] ? (
            <Button label={t.openReception} icon="package" variant="secondary" onPress={() => router.push(`/depot/receptions/${transfer.receptionIds[0]}`)} testID="transfer-open-reception" />
          ) : null}
          {editable ? (
            <>
              <Segmented value={mode} onChange={setMode} options={[{ value: 'add', label: t.modeAdd, testID: 'transfer-mode-add' }, { value: 'load', label: t.modeLoad, testID: 'transfer-mode-load' }]} />
              <Text style={[type.caption, { color: palette.muted }]}>{mode === 'add' ? t.hintAdd : t.hintLoad}</Text>
              <View style={styles.actions}>
                <Button label={t.ship} icon="truck" size="sm" inline disabled={loaded === 0} onPress={() => setShipping(true)} testID="transfer-ship" />
                <Button label={t.cancelTransfer} icon="close" size="sm" variant="secondary" inline onPress={() => setCancelling(true)} testID="transfer-cancel" />
              </View>
              {cancelling ? (
                <View style={styles.header}>
                  <TextField label={t.cancelReason} value={reason} onChangeText={setReason} maxLength={500} testID="transfer-cancel-reason" />
                  <Button label={t.confirmCancel} size="sm" inline disabled={reason.trim().length < 3}
                    onPress={() => { void transfers.cancel(transfer, reason).then(() => { setCancelling(false); return after() }) }} testID="transfer-cancel-yes" />
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      )}
      renderItem={(line) => (
        <Card flush>
          <ListRow
            icon="package"
            iconTone={line.status === 'loaded' || line.arrival?.presence === 'received' ? 'success' : line.arrival?.presence === 'missing' ? 'danger' : undefined}
            title={line.barcode ?? line.packageId}
            subtitle={line.locationCode}
            meta={arrival(line) ?? t.lineStatus[line.status]}
            trailing={editable && line.status === 'planned' ? <Button label={t.remove} size="sm" variant="secondary" inline onPress={() => { void transfers.content(transfer, line.packageId, false).then(after) }} testID={`transfer-remove-${line.barcode}`} /> : null}
            testID={`transfer-line-${line.barcode}`}
          />
        </Card>
      )}
    >
      <CameraScanner continuous visible={camera} onCode={(code) => { void scanned(code, 'camera') }} onClose={() => setCamera(false)} />
      <ConfirmBottomSheet
        visible={shipping}
        title={t.ship}
        message={t.shipConfirm(loaded, transfer.lines.length - loaded)}
        confirmLabel={t.ship}
        onCancel={() => setShipping(false)}
        onConfirm={() => { void transfers.ship(transfer, transfer.transport).then(() => { setShipping(false); return after() }) }}
        testID="transfer-ship-confirm"
      />
    </ListScreen>
  )
}

const styles = StyleSheet.create({ header: { gap: spacing.sm }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } })
