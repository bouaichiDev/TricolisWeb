import { useRouter } from 'expo-router'

import { useDepotReturnList } from '@/depot/returns/useDepotReturns'
import { formatPlainDate } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Banner, EmptyState, ListScreen, LoadingSkeleton, StageBadge, StatusBadge, TourCard } from '@/ui'

import { DepotPicker, useDepotChoice } from './DepotPicker'

const t = fr.depotReturns

/**
 * Les retours de tournée du dépôt à rapprocher, lus sur l'appareil : le
 * chauffeur, où en est son déchargement, et les colis déchargés, confirmés,
 * attendus. Un retour clôturé en sort quand le serveur ne le sert plus ; jusque-là
 * il le dit, colis manquants compris.
 */
export function ReturnListScreen({ onBack }: { onBack?: () => void }) {
  const router = useRouter()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const { returns, loading, error } = useDepotReturnList(depotId)

  return (
    <ListScreen
      title={t.title}
      subtitle={depot?.name ?? null}
      onBack={onBack}
      header={(
        <>
          <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
          {loading ? <LoadingSkeleton variant="card" rows={3} testID="returns-loading" /> : null}
          {error !== null ? <Banner tone="danger" message={t.readFailed(error)} testID="returns-error" /> : null}
        </>
      )}
      empty={!loading && error === null ? <EmptyState icon="undo" title={t.empty} testID="returns-empty" /> : null}
      data={returns}
      keyExtractor={(entry) => entry.id}
      renderItem={(entry) => {
        const declared = entry.submittedAt !== null
        return (
          <TourCard
            title={entry.tourNumber}
            subtitle={entry.tourDate ? formatPlainDate(entry.tourDate) : null}
            status={{ label: declared ? t.driver.declared : t.driver.inProgress, tone: declared ? 'info' : 'warning' }}
            progress={{ value: entry.progress.confirmed, total: entry.progress.expected, label: fr.depot.returnScan.progress }}
            details={[{ text: t.resources(entry.driverName, entry.vehicle), icon: 'user' }, { text: t.counts(entry.progress.unloaded, entry.progress.confirmed, entry.progress.expected), icon: 'package' }]}
            tone={entry.closeRefused !== null ? 'danger' : undefined}
            onPress={() => router.push(`/depot/returns/${entry.id}`)}
            testID={`return-${entry.tourNumber}`}
          >
            {entry.progress.waiting > 0 ? <StageBadge stage="device" label={t.waiting(entry.progress.waiting)} /> : null}
            {entry.progress.discrepancies > 0 ? <StatusBadge tone="warning" icon="alert" label={t.discrepancies(entry.progress.discrepancies)} /> : null}
            {entry.step === 'closing' ? <StageBadge stage="device" label={t.step.closing} /> : null}
            {entry.step === 'closed' ? <StatusBadge tone={entry.closedWithMissing ? 'warning' : 'success'} label={entry.closedWithMissing ? t.step.closedWithMissing : t.step.closed} /> : null}
          </TourCard>
        )
      }}
    />
  )
}
