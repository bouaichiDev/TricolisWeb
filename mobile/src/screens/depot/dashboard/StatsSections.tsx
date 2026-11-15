import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { DepotStats } from '@/depot/dashboard/stats'
import { fr } from '@/i18n/fr'
import { Card, Icon, type IconName, spacing, Text, type as typography, usePalette } from '@/ui'

const t = fr.depotDashboard
const r = t.rows

type Row = [label: string, value: number, flow?: boolean]

/** Les détails par domaine, repliés par défaut : l'accueil reste lisible ; un chiffre « sur la période » le dit. */
export function StatsSections({ stats }: { stats: DepotStats }) {
  const { receptions: rc, storage: st, preparation: pr, shipping: sh, issues } = stats
  const groups: { key: string; title: string; icon: IconName; rows: Row[] }[] = [
    { key: 'receptions', title: t.sections.receptions, icon: 'inbox', rows: [
      [r.expected, rc.expectedPackages], [r.waiting, rc.waiting], [r.inProgress, rc.inProgress], [r.toCheck, rc.packagesToCheck],
      [r.finished, rc.finished, true], [r.withGaps, rc.withGaps, true], [r.received, rc.receivedPackages, true], [r.refused, rc.refusedPackages, true], [r.missing, rc.missingPackages, true],
    ] },
    { key: 'storage', title: t.sections.storage, icon: 'warehouse', rows: [
      [r.inStock, st.packagesInStock], [r.placed, st.packagesPlaced], [r.unplaced, st.packagesUnplaced], [r.pallets, st.pallets], [r.palletsUnplaced, st.palletsUnplaced],
    ] },
    { key: 'preparation', title: t.sections.preparation, icon: 'clipboard', rows: [
      [r.toPrepare, pr.packagesToPrepare], [r.prepared, pr.packagesPrepared], [r.prepMissing, pr.packagesMissing], [r.toursInPreparation, pr.toursInPreparation],
      [r.finishedComplete, pr.finishedComplete], [r.finishedWithRemaining, pr.finishedWithRemaining],
    ] },
    { key: 'shipping', title: t.sections.shipping, icon: 'truck', rows: [
      [r.loadingWaiting, sh.loadingWaiting], [r.loadingInProgress, sh.loadingInProgress], [r.loadingDone, sh.loadingDone],
      [r.departures, sh.departures, true], [r.exitsToday, sh.exitsToday], [r.anomalies, issues.anomalies], [r.claims, issues.claims], [r.provisional, issues.provisional ?? 0],
      [r.unknown, issues.unknown ?? 0], [r.pickups, issues.pickups ?? 0], [r.transfersToShip, issues.transfersToShip ?? 0], [r.transfersToReceive, issues.transfersToReceive ?? 0],
      [r.inventories, issues.inventories ?? 0], [r.inventoryGaps, issues.inventoryGaps ?? 0],
    ] },
  ]

  return <View style={styles.list}>{groups.map(({ key, ...group }) => <Group key={key} {...group} />)}</View>
}

function Group({ title, icon, rows }: { title: string; icon: IconName; rows: Row[] }) {
  const palette = usePalette()
  const [open, setOpen] = useState(false)

  return (
    <Card flush>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((value) => !value)} style={styles.head} testID={`section-${title}`}>
        <Icon name={icon} size={20} color={palette.primary} />
        <Text style={[typography.label, styles.title, { color: palette.text }]}>{title}</Text>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={20} color={palette.muted} />
      </Pressable>
      {open ? rows.map(([label, value, flow]) => (
        <View key={label} style={[styles.row, { borderTopColor: palette.border }]}>
          <Text style={[typography.small, styles.title, { color: palette.text }]}>{label}</Text>
          {flow ? <Text style={[typography.small, { color: palette.muted }]}>{t.sections.flow}</Text> : null}
          <Text style={[typography.label, styles.value, { color: palette.text }]}>{value}</Text>
        </View>
      )) : null}
    </Card>
  )
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56, paddingHorizontal: spacing.md },
  title: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  value: { minWidth: 40, textAlign: 'right', fontVariant: ['tabular-nums'] },
})
