import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { claimTypes } from '@/depot/claims/commands'
import { useReferentials } from '@/depot/receptions/useReceptions'
import { usePackage } from '@/depot/stock/useStock'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, Card, type DetailLine, DetailLines, Icon, LoadingSkeleton, Screen, Section, spacing, StageBadge, Text, type, usePalette } from '@/ui'

import { DepotClaimSheet } from './DepotClaimSheet'
import { useDepotAccess } from './DepotPicker'
import { PackagePhotos } from './PackagePhotos'

interface PackageDetailProps {
  id: string
  depotId: string
  onBack?: () => void
}

/**
 * La fiche d'un colis du dépôt : commande, réception, emplacement (avec le
 * rangement en attente ou en conflit), contenu, photos (en ligne) ; réimpression
 * de l'étiquette pour qui range ; réclamation sur le colis pour qui en a le droit (`claims.create`).
 */
export function PackageDetailScreen({ id, depotId, onBack }: PackageDetailProps) {
  const { stock, labels, receptions } = useServices()
  const referentials = useReferentials()
  const types = useMemo(() => claimTypes(referentials), [referentials])
  const [claiming, setClaiming] = useState(false)
  const [claimed, setClaimed] = useState(false)
  const { runner } = useSync()
  const access = useDepotAccess()
  const palette = usePalette()
  const { data: pkg, loading, reload } = usePackage(id, depotId)
  const [printing, setPrinting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  if (pkg === null) {
    return (
      <Screen title={fr.stock.title} onBack={onBack}>
        {loading ? <LoadingSkeleton variant="card" rows={3} /> : <Banner tone="warning" message={fr.stock.notFound} testID="package-not-found" />}
      </Screen>
    )
  }

  const local = pkg.local
  const nature = fr.stock.nature([pkg.packageType, pkg.groupingType, pkg.weight === null ? null : fr.stock.weight(pkg.weight)])
  const facts: DetailLine[] = [
    { text: fr.stock.order(pkg.order.number, pkg.order.customer.name), icon: 'clipboard' },
    ...(pkg.reception ? [{ text: fr.stock.reception(pkg.reception.displayNumber), icon: 'inbox' as const }] : []),
    ...(nature !== '' ? [{ text: nature, icon: 'package' as const }] : []),
  ]

  async function print() {
    setPrinting(true)
    setNotice(null)
    try {
      await labels.print(id, depotId)
    } catch {
      setNotice(fr.stock.printFailed)
    } finally {
      setPrinting(false)
    }
  }

  async function keepServer(operationId: string) {
    await stock.commands.keepServerValue(operationId)
    await reload()
    await runner.refresh()
  }

  return (
    <Screen
      title={pkg.barcode ?? pkg.id}
      subtitle={pkg.reference}
      onBack={onBack}
      footer={access.store || access.claim ? (
        <>
          {access.store ? <Button label={fr.stock.print} icon="file" busy={printing} onPress={() => { void print() }} testID="print-label" /> : null}
          {access.claim ? <Button label={fr.depotRefusal.claim.open} icon="alert" variant="secondary" onPress={() => setClaiming(true)} testID="claim-open" /> : null}
        </>
      ) : null}
    >
      <Card tone={local?.kind === 'conflict' ? 'warning' : 'neutral'}>
        <View style={styles.location}>
          <Icon name="mapPin" size={22} color={palette.primary} />
          <Text style={[styles.locationText, { color: palette.text }]}>{fr.stock.location(pkg.locationCode)}</Text>
        </View>
        {local?.kind === 'pending' ? <StageBadge stage="device" label={fr.stock.pending(local.locationCode)} /> : null}
        {local?.kind === 'rejected' ? <Banner tone="danger" message={fr.depot.store.refused(local.message)} testID="store-refused" /> : null}
        {local?.kind === 'conflict' ? (
          <View style={styles.conflict} accessibilityRole="alert">
            <Text style={[styles.conflictTitle, { color: palette.warning }]}>{fr.stock.conflict.title}</Text>
            <Text style={[styles.line, { color: palette.text }]}>{fr.stock.conflict.server(local.server.locationCode ?? null)}</Text>
            <Text style={[styles.line, { color: palette.text }]}>{fr.stock.conflict.mine(local.proposedCode)}</Text>
            <Button label={fr.stock.conflict.keep} icon="server" size="sm" variant="secondary" onPress={() => { void keepServer(local.operationId) }} testID="keep-store" />
          </View>
        ) : null}
      </Card>
      {notice ? <Banner tone="danger" message={notice} testID="print-error" /> : null}
      {claimed ? <Banner tone="info" message={fr.depotRefusal.claim.queued} testID="claim-queued" /> : null}
      <Card>
        <DetailLines lines={facts} />
        {pkg.description ? <Text style={[styles.line, { color: palette.muted }]}>{pkg.description}</Text> : null}
      </Card>
      <Section title={fr.stock.content} count={pkg.content.length}>
        {pkg.content.length === 0 ? <Text style={[styles.line, { color: palette.muted }]}>{fr.stock.contentEmpty}</Text> : null}
        {pkg.content.map((line, index) => (
          <Text key={`${line.articleCode ?? ''}-${index}`} style={[styles.line, { color: palette.text }]}>{fr.stock.contentLine(line.name, line.quantity)}</Text>
        ))}
      </Section>
      {access.receptions ? <PackagePhotos packageId={pkg.id} depotId={depotId} /> : null}
      <DepotClaimSheet
        code={claiming ? (pkg.barcode ?? pkg.id) : null}
        types={types}
        onClose={() => setClaiming(false)}
        onSave={async (input) => {
          await receptions.claims.create(depotId, pkg.id, input)
          setClaimed(true)
          runner.syncSoon()
        }}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  location: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  locationText: { ...type.title, flexShrink: 1 },
  conflict: { gap: spacing.xs },
  conflictTitle: { ...type.label },
  line: { ...type.small },
})
