import { StyleSheet, View } from 'react-native'

import { type CollectionView, formatMoney } from '@/driver/delivery/collection'
import { fr } from '@/i18n/fr'
import { Button, family, spacing, StageBadge, Text, type, usePalette } from '@/ui'

const t = fr.stopUi.collection

function Amount({ label, value, testID }: { label: string; value: string; testID: string }) {
  const palette = usePalette()

  return (
    <View style={styles.amount} accessible accessibilityLabel={`${label} : ${value}`} testID={testID}>
      <Text style={[type.label, styles.value, { color: palette.text }]}>{value}</Text>
      <Text style={[type.caption, { color: palette.muted }]}>{label}</Text>
    </View>
  )
}

interface CollectionBlockProps {
  serviceId: string
  collection: CollectionView
  /** Le chauffeur a le droit de déclarer, est arrivé, et il reste quelque chose à encaisser. */
  canDeclare: boolean
  onDeclare: () => void
}

/**
 * L'encaissement d'une prestation : attendu, déclaré, validé, restant, chacun à sa place. Ce que le chauffeur a déclaré n'est jamais présenté comme réglé : seul le
 * back-office valide, après réception. Ce que l'appareil n'a pas encore envoyé est dit à part.
 */
export function CollectionBlock({ serviceId, collection, canDeclare, onDeclare }: CollectionBlockProps) {
  const palette = usePalette()
  const money = (amount: number) => formatMoney(amount, collection.currency)

  return (
    <View style={[styles.block, { borderColor: palette.border }]} testID={`collection-${serviceId}`}>
      <View style={styles.amounts}>
        <Amount label={t.expected} value={money(collection.expected)} testID={`collection-expected-${serviceId}`} />
        <Amount label={t.declared} value={money(collection.declared + collection.pending)} testID={`collection-declared-${serviceId}`} />
        <Amount label={t.validated} value={money(collection.validated)} testID={`collection-validated-${serviceId}`} />
        <Amount label={t.remaining} value={money(collection.remainingHere)} testID={`collection-remaining-${serviceId}`} />
      </View>
      {collection.beneficiary ? <Text style={[type.small, { color: palette.muted }]}>{t.beneficiary(collection.beneficiary)}</Text> : null}
      {collection.reference ? <Text style={[type.small, { color: palette.muted }]}>{t.reference(collection.reference)}</Text> : null}
      {collection.pending > 0 ? <StageBadge stage="device" label={t.pending(money(collection.pending))} testID={`collection-pending-${serviceId}`} /> : null}
      {collection.declared > 0 ? <Text style={[type.small, { color: palette.muted }]}>{t.awaitingValidation}</Text> : null}
      {collection.settled ? <StageBadge stage="depot" label={t.settled} /> : null}
      {collection.refused !== null ? <Text style={[type.small, { color: palette.danger }]}>{t.refused(collection.refused)}</Text> : null}
      {canDeclare ? <Button label={t.declare} icon="banknote" size="sm" inline onPress={onDeclare} testID={`collect-${serviceId}`} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: spacing.xs, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  amounts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm },
  amount: { flexGrow: 1, flexBasis: '45%', gap: spacing.xxs },
  value: { fontFamily: family.semibold, fontVariant: ['tabular-nums'] },
})
