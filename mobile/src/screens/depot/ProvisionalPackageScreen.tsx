import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'

import { withPhoto } from '@/depot/entryMode'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { failureMessage } from '@/runtime/storageMessage'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'
import { Banner, Button, Card, ListRow, Screen, Section, StageBadge } from '@/ui'

import { useDepotChoice } from './DepotPicker'
import { PhotoCapture } from './PhotoCapture'
import { BLANK_DRAFT, ProvisionalForm, type ProvisionalDraft } from './ProvisionalForm'

const t = fr.depotProvisional
const num = (value: string) => (value.trim() === '' ? null : Number(value.replace(',', '.')))

/**
 * Enregistrer un colis physique sans fiche (objectif 3), hors ligne compris : l'identification Tricolis s'affiche tout
 * de suite pour l'étiquette ; le rapprochement de sa commande se fait ensuite au back-office, sans doublon.
 */
export function ProvisionalPackageScreen({ onBack }: { onBack?: () => void }) {
  const router = useRouter()
  const { provisional, receptions, locations } = useServices()
  const { runner } = useSync()
  const { depotId } = useDepotChoice()
  const [draft, setDraft] = useState<ProvisionalDraft>(BLANK_DRAFT)
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<{ id: string; barcode: string } | null>(null)
  const read = useCallback(async () => (depotId === null ? { open: [], recent: [] } : {
    open: (await receptions.repository.list(depotId)).filter((reception) => reception.closedAt === null),
    recent: await provisional.recent(depotId),
  }), [depotId, receptions, provisional])
  const { data, reload } = useDeviceQuery(read, { open: [], recent: [] })

  async function save() {
    if (depotId === null) return
    setError(null)
    try {
      const location = draft.location.trim() === '' ? null : await locations.find(depotId, draft.location)
      if (draft.location.trim() !== '' && location === null) return setError(t.unknownLocation(draft.location))
      const result = await provisional.create(depotId, {
        receptionId: draft.receptionId, externalCode: draft.externalCode, description: draft.description, weight: num(draft.weight),
        length: num(draft.length), width: num(draft.width), height: num(draft.height), condition: draft.condition, reason: draft.reason,
        locationId: location?.id ?? null, photos: draft.photos,
      })
      setSaved(result)
      setDraft(BLANK_DRAFT)
      runner.syncSoon()
      await reload()
    } catch (failure) {
      setError(failureMessage(failure))
    }
  }

  return (
    <Screen title={t.title} onBack={onBack}>
      <Banner tone="info" message={t.hint} />
      {saved ? <Banner tone="success" message={t.saved(saved.barcode)} testID="provisional-saved" /> : null}
      {saved && depotId ? <Button label={t.print} icon="file" variant="secondary" onPress={() => router.push(`/depot/label?kind=provisional&id=${saved.id}&depot=${depotId}`)} testID="provisional-print" /> : null}
      <ProvisionalForm draft={draft} receptions={data.open} onChange={setDraft} onPhoto={() => setCamera(true)} />
      {error ? <Banner tone="danger" message={error} testID="provisional-error" /> : null}
      <Button label={t.save} icon="check" onPress={() => { void save() }} testID="provisional-save" />
      {data.recent.length > 0 ? (
        <Section title={t.recent} count={data.recent.length}>
          <Card flush>
            {data.recent.map((row) => (
              <ListRow key={row.id} icon="package" iconTone={row.status === 'rejected' ? 'danger' : undefined} title={row.barcode}
                subtitle={row.status === 'rejected' ? row.message : row.externalCode} trailing={<StageBadge stage={row.status === 'pending' ? 'device' : 'server'} label={t.status[row.status] ?? row.status} />}
                testID={`provisional-${row.barcode}`} />
            ))}
          </Card>
        </Section>
      ) : null}
      <PhotoCapture visible={camera} onTaken={(taken) => setDraft((current) => ({ ...current, photos: withPhoto(current.photos, taken) }))} onClose={() => setCamera(false)} />
    </Screen>
  )
}
