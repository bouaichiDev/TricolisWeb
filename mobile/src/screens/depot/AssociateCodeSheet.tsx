import { useState } from 'react'

import type { PackageView } from '@/depot/receptions/types'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { Banner, Card, FormSheet, ListRow, TextField } from '@/ui'

const t = fr.depotAliases

interface AssociateCodeSheetProps {
  /** Le code externe scanné, inconnu ; `null` : la fiche est fermée. */
  code: string | null
  /** Les colis attendus de la réception, encore à constater : le bon colis est l'un d'eux. */
  candidates: PackageView[]
  onPick: (pkg: PackageView) => Promise<void>
  onClose: () => void
}

/**
 * Associer un code externe inconnu à un colis déjà déclaré : l'agent retrouve le colis (filtre par référence,
 * commande ou description), voit ses informations, confirme. Le colis n'est jamais créé ni dupliqué.
 */
export function AssociateCodeSheet({ code, candidates, onPick, onClose }: AssociateCodeSheetProps) {
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string | null>(null)
  const needle = filter.trim().toLowerCase()
  const shown = candidates.filter((pkg) => needle === '' || [pkg.barcode, pkg.reference, pkg.description, pkg.order?.number].some((value) => (value ?? '').toLowerCase().includes(needle)))

  async function pick(pkg: PackageView) {
    try {
      await onPick(pkg)
      setFilter('')
      onClose()
    } catch (failure) {
      setError(failureMessage(failure))
    }
  }

  return (
    <FormSheet visible={code !== null} title={t.title(code ?? '')} subtitle={t.hint} onClose={() => { setFilter(''); onClose() }}>
      <TextField label={t.filter} value={filter} onChangeText={setFilter} testID="associate-filter" />
      {shown.length === 0 ? <Banner tone="info" message={t.noCandidate} testID="associate-empty" /> : null}
      {error ? <Banner tone="danger" message={error} testID="associate-error" /> : null}
      <Card flush>
        {shown.map((pkg) => (
          <ListRow
            key={pkg.id}
            icon="package"
            title={pkg.barcode ?? pkg.id}
            subtitle={[pkg.reference, pkg.description].filter(Boolean).join(' · ') || null}
            meta={pkg.order?.number ? t.order(pkg.order.number) : null}
            onPress={() => { void pick(pkg) }}
            testID={`associate-${pkg.barcode ?? pkg.id}`}
          />
        ))}
      </Card>
    </FormSheet>
  )
}
