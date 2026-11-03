import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { prepareRules } from '@/depot/tours/prepareRules'
import type { LineView } from '@/depot/tours/types'
import { useTour } from '@/depot/tours/useTours'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { storageMessage } from '@/runtime/storageMessage'
import { Banner, Button, ListScreen, Screen, spacing, usePalette } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { PrepareLineSheet } from './PrepareLineSheet'
import { ScanField } from './ScanField'
import { TourLineItem } from './TourLineItem'

const SOURCE = 'order_service_package'
const same = (a: string | null, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Préparer une tournée : scanner un colis le marque prêt d'un geste ;
 * scanner un emplacement n'affiche que ses colis ; toucher un colis ouvre sa
 * fiche (manquant, endommagé, commentaire, photo). Un colis figé (`frozenSources`)
 * ne s'ouvre pas : l'écran dit pourquoi. Tout s'écrit sur l'appareil puis part à
 * la synchronisation.
 */
export function TourPrepareScreen({ id, depotId }: { id: string; depotId?: string }) {
  const { tours } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const referentials = useReferentials()
  const { data: tour, loading, reload } = useTour(id, depotId)
  const [notice, setNotice] = useState<string | null>(null)
  const [filter, setFilter] = useState<string | null>(null)
  const [editing, setEditing] = useState<LineView | null>(null)
  const [camera, setCamera] = useState(false)

  if (tour === null) return loading ? null : <Screen title={fr.tours.title}><Banner tone="warning" message={fr.tours.notFound} /></Screen>

  const rules = prepareRules(referentials)
  const label = (code: string) => statusLabel(referentials, SOURCE, code)
  const shown = filter === null ? tour.lines : tour.lines.filter((line) => same(line.locationCode, filter))

  /** La fiche d'un colis, si la préparation peut encore y toucher. */
  function open(line: LineView) {
    if (!rules.known) return setNotice(fr.tours.notConfigured)
    if (rules.frozen.includes(line.shown)) return setNotice(fr.tours.frozen(line.package.barcode ?? line.package.id, label(line.shown)))
    setNotice(null)
    setEditing(line)
  }

  async function afterWrite() {
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }

  async function scanned(code: string) {
    const found = await tours.repository.findLines(tour!, code)
    if (found.length > 1) return setNotice(fr.tours.ambiguous(code))
    if (found.length === 1) {
      setNotice(null)
      // Seul un colis encore à préparer se prépare d'un geste : une anomalie, un conflit ou un colis déjà prêt
      // s'ouvrent dans leur fiche — jamais effacés par un scan.
      if (rules.ready === null || found[0].shown !== rules.pending || found[0].local?.kind === 'conflict') return open(found[0])
      await tours.commands.prepare(tour!, found[0], rules.ready, null)
      return afterWrite()
    }
    const place = tour!.lines.find((line) => same(line.locationCode, code))
    if (place) {
      setNotice(null)
      return setFilter(place.locationCode)
    }
    const elsewhere = await tours.repository.elsewhere(tour!.depotId, code, tour!.id)
    setNotice(elsewhere.length > 0 ? fr.tours.otherTour(code, elsewhere) : fr.tours.unknown(code))
  }

  function onScan(code: string) {
    // Disque plein ou base occupée : l'agent doit savoir que ce scan n'est pas enregistré.
    scanned(code).catch((error: unknown) => setNotice(storageMessage(error)))
  }

  async function save(status: string, comment: string | null, photo?: Photo) {
    await tours.commands.prepare(tour!, editing!, status, comment, photo)
    setEditing(null)
    await afterWrite()
  }

  return (
    <ListScreen
      title={tour.number}
      subtitle={fr.tours.resources(tour.driver?.name ?? null, tour.vehicle?.registration ?? null)}
      data={shown}
      keyExtractor={(line) => line.id}
      renderItem={(line, index) => (
        <View style={styles.line}>
          {index === 0 || shown[index - 1].stop.id !== line.stop.id
            ? <Text style={{ color: palette.muted, fontWeight: '600' }}>{fr.tours.stop(line.stop.sequence, line.stop.name, line.stop.city)}</Text>
            : null}
          <TourLineItem
            line={line}
            label={label}
            onOpen={open}
            onKeepServer={async (operationId) => { await tours.commands.keepServerValue(operationId); await afterWrite() }}
          />
        </View>
      )}
      header={(
        <>
          {!rules.known ? <Banner tone="warning" message={fr.tours.notConfigured} testID="prepare-not-configured" /> : null}
          <Text style={{ color: palette.text }}>{fr.tours.progress(tour.progress.ready, tour.progress.total)}</Text>
          {tour.progress.anomalies > 0 ? <Text style={{ color: palette.warning }}>{fr.tours.anomalies(tour.progress.anomalies)}</Text> : null}
          {tour.progress.waiting > 0 ? <Text style={{ color: palette.warning }}>{fr.tours.waiting(tour.progress.waiting)}</Text> : null}
          <ScanField onCode={onScan} />
          <Button label={fr.receptions.scanCamera} variant="secondary" onPress={() => setCamera(true)} />
          {notice ? <Banner tone="danger" message={notice} testID="scan-notice" /> : null}
          {filter !== null ? <Text style={{ color: palette.text }}>{fr.tours.filter(filter)}</Text> : null}
          {filter !== null ? <Button label={fr.tours.showAll} variant="secondary" onPress={() => setFilter(null)} /> : null}
        </>
      )}
    >
      <PrepareLineSheet line={editing} statuses={rules.statuses} onSave={save} onClose={() => setEditing(null)} />
      <CameraScanner visible={camera} onCode={(code) => { setCamera(false); onScan(code) }} onClose={() => setCamera(false)} />
    </ListScreen>
  )
}

const styles = StyleSheet.create({ line: { gap: spacing.md } })
