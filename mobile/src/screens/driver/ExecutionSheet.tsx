import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import { blankDraft, exceeds, executionTotals, firstProblem, type ItemDraft, itemResult, reasonRequired, stepDraft } from '@/driver/delivery/execution'
import type { Article, ItemResult, ServiceView } from '@/driver/delivery/types'
import type { DraftTarget } from '@/driver/resume/drafts'
import { useFormDraft } from '@/driver/resume/useFormDraft'
import { fr } from '@/i18n/fr'
import { ActionRow, Banner, Button, Card, family, FormSheet, PhotoPicker, Section, spacing, Text, TextField, type, usePalette } from '@/ui'

import { PhotoCapture } from '../depot/PhotoCapture'
import { QuantityField } from './QuantityField'
import { StatRow, StatTile } from './StatTile'

interface ExecutionSheetProps {
  /** Où ce formulaire se rouvrira. */
  target: DraftTarget
  service: ServiceView | null
  onSave: (items: ItemResult[], photos: Photo[]) => Promise<void>
  onClose: () => void
}

const FIELDS = ['done', 'notDone', 'missing', 'damaged'] as const
const MAX_PHOTOS = 5
const report = fr.service.report

interface ExecutionDraft {
  items: Record<string, ItemDraft>
  photos: Photo[]
}

const BLANK = (): ExecutionDraft => ({ items: {}, photos: [] })

/**
 * La fin d'une prestation, article par article : moins et plus pour le réalisé, le non réalisé, le
 * manquant, l'abîmé (le total ne dépasse pas la quantité), motif dès qu'une quantité n'est pas
 * réalisée, résumé avant de valider, photos. Elle s'écrit sur l'appareil, le serveur juge ensuite.
 */
export function ExecutionSheet({ service, target, onSave, onClose }: ExecutionSheetProps) {
  const palette = usePalette()
  const articles = service?.articles ?? []
  const draft = useFormDraft<ExecutionDraft>('execution', service === null ? null : target, BLANK)
  const { items, photos } = draft.value
  const setPhotos = (change: (current: Photo[]) => Photo[]) => draft.update((current) => ({ ...current, photos: change(current.photos) }))
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const value = (article: Article) => items[article.orderLineId] ?? blankDraft(article)
  const put = (article: Article, entry: ItemDraft) => draft.update((current) => ({ ...current, items: { ...current.items, [article.orderLineId]: entry } }))
  const totals = executionTotals(articles, value)

  function close() {
    void draft.discard()
    setError(null)
    onClose()
  }

  async function save() {
    const problem = firstProblem(articles, value)
    if (problem !== null) return setError(problem.kind === 'tooMany' ? report.tooMany(problem.article.name) : report.reasonRequired(problem.article.name))
    setBusy(true)
    try {
      await onSave(articles.map((article) => itemResult(article, value(article))), photos)
      close()
    } catch {
      setError(report.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet
      visible={service !== null}
      title={report.title(service?.name ?? null)}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />}
    >
      {articles.map((article) => {
        const entry = value(article)
        return (
          <Card key={article.orderLineId} tone={exceeds(article, entry) ? 'danger' : 'neutral'}>
            <View style={styles.head}>
              <Text style={[styles.name, { color: palette.text }]}>{article.name ?? article.articleCode ?? ''}</Text>
              <Text style={[styles.planned, { color: palette.muted }]}>{fr.driver.ui.execution.planned(article.quantity)}</Text>
            </View>
            {FIELDS.map((field) => (
              <QuantityField
                key={field}
                label={report[field]}
                value={entry[field]}
                onChangeText={(text) => put(article, { ...entry, [field]: text })}
                onStep={(delta) => put(article, stepDraft(article, entry, field, delta))}
                testID={`item-${article.orderLineId}-${field}`}
              />
            ))}
            {exceeds(article, entry) ? <Text style={[styles.warning, { color: palette.danger }]}>{report.tooMany(article.name)}</Text> : null}
            {reasonRequired(article, entry) ? (
              <TextField label={report.reason} value={entry.reason} onChangeText={(reason) => put(article, { ...entry, reason })} testID={`item-${article.orderLineId}-reason`} />
            ) : null}
          </Card>
        )
      })}
      {articles.length > 0 ? (
        <Section title={fr.driver.ui.execution.summary}>
          <StatRow>
            {FIELDS.map((field) => <StatTile key={field} label={report[field]} value={totals[field]} testID={`execution-total-${field}`} />)}
          </StatRow>
          {totals.unassigned > 0 ? <Text style={[styles.warning, { color: palette.muted }]} testID="execution-unassigned">{fr.driver.ui.execution.unassigned(totals.unassigned)}</Text> : null}
        </Section>
      ) : null}
      <PhotoPicker
        label={fr.driver.ui.photos}
        photos={photos.map((photo) => ({ key: photo.sha256 }))}
        max={MAX_PHOTOS}
        onAdd={() => setCamera(true)}
        onRemove={(key) => setPhotos((current) => current.filter((photo) => photo.sha256 !== key))}
        testID="execution-photo"
      />
      {error ? <Banner tone="danger" message={error} testID="execution-error" /> : null}
      <ActionRow>
        <Button label={report.cancel} variant="secondary" onPress={close} />
        <Button label={report.save} busy={busy} onPress={() => { void save() }} testID="execution-save" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  name: { ...type.body, fontFamily: family.condensedSemibold, flexShrink: 1 },
  planned: { ...type.small },
  warning: { ...type.small },
})
