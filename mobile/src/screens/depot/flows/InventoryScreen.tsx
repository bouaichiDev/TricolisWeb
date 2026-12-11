import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { EntryMode } from '@/depot/entryMode'
import { useInventory } from '@/depot/flows/useFlows'
import { matchesCode } from '@/offline/codes'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, ConfirmBottomSheet, LoadingSkeleton, radius, Screen, Section, spacing, StageBadge, Text, type, usePalette } from '@/ui'

import { CameraScanner } from '../CameraScanner'
import { useDepotAccess } from '../DepotPicker'
import { ScanDock, type ScanNotice } from '../ScanDock'

const t = fr.depotInventory

/**
 * Un inventaire en cours : l'agent scanne l'emplacement où il se trouve, puis ses colis. Chaque scan est gardé tel quel
 * (doublon ou inattendu compris) ; l'avancement de l'appareil montre manquants, mal rangés et inattendus. Soumettre ne
 * corrige rien : un responsable valide ou rejette les écarts au back-office.
 */
export function InventoryScreen({ depotId, id, onBack }: { depotId: string; id: string; onBack?: () => void }) {
  const { inventory, locations } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const access = useDepotAccess()
  const { data: session, loading, reload } = useInventory(depotId, id)
  const [here, setHere] = useState<{ id: string; code: string } | null>(null)
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [camera, setCamera] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const after = useCallback(async () => { await reload(); await runner.refresh(); runner.syncSoon() }, [reload, runner])

  if (session === null) {
    return <Screen title={t.title} onBack={onBack}>{loading ? <LoadingSkeleton variant="card" rows={3} /> : <Banner tone="warning" message={t.empty} />}</Screen>
  }
  const open = access.inventory && session.status === 'open'
  const { progress } = session

  async function scanned(code: string, mode: EntryMode) {
    const location = await locations.find(depotId, code)
    if (location !== null) {
      setHere({ id: location.id, code: location.code })
      return setNotice({ tone: 'info', code, message: t.atLocation(location.code) })
    }
    const expected = session!.expected.filter((pkg) => matchesCode(pkg, code))
    const twice = expected.length === 1 && session!.scans.some((scan) => matchesCode(expected[0], scan.code))
    await inventory.scan(session!, code, here, mode)
    setNotice(expected.length !== 1 ? { tone: 'warning', code, message: t.unexpectedScan(code), stage: 'device' }
      : twice ? { tone: 'info', code, message: t.duplicate(code), stage: 'device' } : { tone: 'success', code, message: t.counted(code), stage: 'device' })
    await after()
  }

  const line = (label: string | null, detail?: string | null) => <Text key={`${label}${detail}`} style={[type.body, { color: palette.text }]}>{[label, detail].filter(Boolean).join(' — ')}</Text>

  return (
    <Screen title={session.reference} subtitle={t.describe(session.scope, session.zoneCode, session.locationCode)} onBack={onBack}
      footer={open ? <ScanDock notice={notice} onCode={(code, mode) => { void scanned(code, mode) }} onCamera={() => setCamera(true)} cameraTestID="inventory-camera" /> : null}>
      <View style={styles.stack}>
        <Text style={[type.label, { color: palette.text }]} testID="inventory-status">{t.statuses[session.status]}</Text>
        {session.local ? <Banner tone="info" message={t.local} /> : null}
        {session.waiting > 0 ? <StageBadge stage="device" label={t.scans(session.waiting)} /> : null}
        {session.problem ? <Banner tone="danger" message={t.refused(session.problem.message)} testID="inventory-problem" /> : null}
        {session.status === 'submitted' ? <Banner tone="success" message={t.submitted} testID="inventory-submitted" /> : null}
        {open ? <Banner tone={here ? 'info' : 'warning'} message={t.here(here?.code ?? null)} testID="inventory-here" /> : null}
        <View style={styles.tiles}>
          {([['found', progress.found.length], ['missing', progress.missing.length], ['misplaced', progress.misplaced.length], ['unexpected', progress.unexpected.length]] as const).map(([key, count]) => (
            <View key={key} style={[styles.tile, { borderColor: palette.border }]} testID={`inventory-${key}`}>
              <Text style={[type.title, { color: palette.text }]}>{count}</Text>
              <Text style={[type.caption, { color: palette.muted }]}>{t.sections[key]}</Text>
            </View>
          ))}
        </View>
        <Text style={[type.caption, { color: palette.muted }]}>{t.progress(progress.found.length + progress.misplaced.length, progress.expected)}</Text>
        {progress.misplaced.length > 0 ? <Section title={t.sections.misplaced}>{progress.misplaced.map((pkg) => line(pkg.barcode, t.seenAt(pkg.expectedLocationCode, pkg.seenAt)))}</Section> : null}
        {progress.unexpected.length > 0 ? <Section title={t.sections.unexpected}>{progress.unexpected.map((scan) => line(scan.code, scan.locationCode))}</Section> : null}
        {progress.duplicates.length > 0 ? <Section title={t.sections.duplicates}>{progress.duplicates.map((dup) => line(dup.barcode, t.scans(dup.scans)))}</Section> : null}
        {progress.missing.length > 0 ? <Section title={t.sections.missing}>{progress.missing.slice(0, 200).map((pkg) => line(pkg.barcode, pkg.expectedLocationCode))}</Section> : null}
        {open && !session.local ? <Button label={t.submit} icon="check" onPress={() => setConfirming(true)} testID="inventory-submit" /> : null}
      </View>
      <CameraScanner continuous visible={camera} onCode={(code) => { void scanned(code, 'camera') }} onClose={() => setCamera(false)} />
      <ConfirmBottomSheet visible={confirming} title={t.submit} message={t.submitConfirm(progress.missing.length)} confirmLabel={t.submit}
        onCancel={() => setConfirming(false)} onConfirm={() => { void inventory.submit(session).then(() => { setConfirming(false); return after() }) }} testID="inventory-submit-sheet" />
    </Screen>
  )
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
})
