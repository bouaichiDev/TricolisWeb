import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { usePackage } from '@/depot/stock/useStock'
import { fr } from '@/i18n/fr'
import { useServices, useSession, useSync } from '@/runtime/AppProvider'
import { Banner, Button, font, radius, Screen, spacing, usePalette } from '@/ui'

/**
 * La fiche d'un colis du dépôt : commande, réception, emplacement (avec le
 * rangement en attente ou en conflit), contenu ; réimpression de l'étiquette
 * pour qui range.
 */
export function PackageDetailScreen({ id, depotId }: { id: string; depotId: string }) {
  const { stock, labels } = useServices()
  const { runner } = useSync()
  const { state } = useSession()
  const palette = usePalette()
  const { data: pkg, loading, reload } = usePackage(id, depotId)
  const [printing, setPrinting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  if (pkg === null) return loading ? null : <Screen title={fr.stock.title}><Banner tone="warning" message={fr.stock.notFound} /></Screen>

  const canStore = state.status === 'signedIn' && state.profile.permissions.includes('packages.store')
  const local = pkg.local
  const nature = fr.stock.nature([pkg.packageType, pkg.groupingType, pkg.weight === null ? null : fr.stock.weight(pkg.weight)])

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
      footer={canStore ? <Button label={fr.stock.print} variant="secondary" busy={printing} onPress={() => { void print() }} testID="print-label" /> : null}
    >
      <Text style={{ color: palette.text }}>{fr.stock.order(pkg.order.number, pkg.order.customer.name)}</Text>
      {pkg.reception ? <Text style={{ color: palette.muted }}>{fr.stock.reception(pkg.reception.displayNumber)}</Text> : null}
      <Text style={[styles.location, { color: palette.text }]}>{fr.stock.location(pkg.locationCode)}</Text>
      {local?.kind === 'pending' ? <Text style={{ color: palette.warning }}>{fr.stock.pending(local.locationCode)}</Text> : null}
      {local?.kind === 'conflict' ? (
        <View style={[styles.conflict, { borderColor: palette.warning }]} accessibilityRole="alert">
          <Text style={{ color: palette.warning, fontWeight: '600' }}>{fr.stock.conflict.title}</Text>
          <Text style={{ color: palette.text }}>{fr.stock.conflict.server(local.server.locationCode ?? null)}</Text>
          <Text style={{ color: palette.text }}>{fr.stock.conflict.mine(local.proposedCode)}</Text>
          <Button label={fr.stock.conflict.keep} variant="secondary" onPress={() => { void keepServer(local.operationId) }} testID="keep-store" />
        </View>
      ) : null}
      {notice ? <Banner tone="danger" message={notice} /> : null}
      {pkg.description ? <Text style={{ color: palette.muted }}>{pkg.description}</Text> : null}
      {nature !== '' ? <Text style={{ color: palette.muted }}>{nature}</Text> : null}
      <Text style={[styles.heading, { color: palette.text }]}>{fr.stock.content}</Text>
      {pkg.content.length === 0 ? <Text style={{ color: palette.muted }}>{fr.stock.contentEmpty}</Text> : null}
      {pkg.content.map((line, index) => (
        <Text key={`${line.articleCode ?? ''}-${index}`} style={{ color: palette.text }}>{fr.stock.contentLine(line.name, line.quantity)}</Text>
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create({
  location: { fontSize: font.heading, fontWeight: '700' },
  heading: { fontSize: font.heading, fontWeight: '600' },
  conflict: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
})
