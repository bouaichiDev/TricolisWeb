import { useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import type { Article, ItemResult, ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import { Banner, Button, font, radius, SheetScroll, spacing, TextField, usePalette } from '@/ui'

import { PhotoCapture } from '../depot/PhotoCapture'

interface ExecutionSheetProps {
  service: ServiceView | null
  onSave: (items: ItemResult[], photos: Photo[]) => Promise<void>
  onClose: () => void
}

const FIELDS = ['done', 'notDone', 'missing', 'damaged'] as const
type Field = (typeof FIELDS)[number]
/** Le texte saisi, gardé tel quel (« 1, » puis « 1,5 ») ; lu en nombre à l'enregistrement. */
type Draft = Record<Field, string> & { reason: string }
const blank = (article: Article): Draft => ({ done: String(article.quantity), notDone: '0', missing: '0', damaged: '0', reason: '' })
const amount = (text: string) => Math.max(0, Number(text.replace(',', '.')) || 0)
/** Comparaison au millième, comme les quantités en base (`decimal(12,3)`). */
const milli = (value: number) => Math.round(value * 1000)
const result = (article: Article, draft: Draft): ItemResult => ({
  orderLineId: article.orderLineId, done: amount(draft.done), notDone: amount(draft.notDone), missing: amount(draft.missing),
  damaged: amount(draft.damaged), reason: draft.reason.trim() === '' ? null : draft.reason,
})

/**
 * La fin d'une prestation, article par article : quantités réalisées, non
 * réalisées, manquantes, abîmées (le total ne dépasse pas la quantité de la
 * prestation), motif dès qu'une quantité n'est pas réalisée, photos.
 */
export function ExecutionSheet({ service, onSave, onClose }: ExecutionSheetProps) {
  const palette = usePalette()
  const articles = service?.articles ?? []
  const [items, setItems] = useState<Record<string, Draft>>({})
  const [photos, setPhotos] = useState<Photo[]>([])
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const value = (article: Article) => items[article.orderLineId] ?? blank(article)
  const set = (article: Article, patch: Partial<Draft>) => setItems((current) => ({ ...current, [article.orderLineId]: { ...value(article), ...patch } }))

  function close() {
    setItems({}); setPhotos([]); setError(null)
    onClose()
  }

  async function save() {
    for (const article of articles) {
      const item = result(article, value(article))
      if (milli(item.done + item.notDone + item.missing + item.damaged) > milli(article.quantity)) return setError(fr.service.report.tooMany(article.name))
      if (milli(item.done) < milli(article.quantity) && item.reason === null) return setError(fr.service.report.reasonRequired(article.name))
    }
    setBusy(true)
    try {
      await onSave(articles.map((article) => result(article, value(article))), photos)
      close()
    } catch {
      setError(fr.service.report.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={service !== null} animationType="slide" onRequestClose={close}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.service.report.title(service?.name ?? null)}</Text>
        {articles.map((article) => (
          <View key={article.orderLineId} style={[styles.article, { borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontWeight: '600' }}>{fr.service.report.article(article.name, article.quantity)}</Text>
            {FIELDS.map((field: Field) => (
              <TextField key={field} label={fr.service.report[field]} value={value(article)[field]} keyboardType="decimal-pad"
                onChangeText={(text) => set(article, { [field]: text })} testID={`item-${article.orderLineId}-${field}`} />
            ))}
            <TextField label={fr.service.report.reason} value={value(article).reason} onChangeText={(reason) => set(article, { reason })} testID={`item-${article.orderLineId}-reason`} />
          </View>
        ))}
        {photos.length < 5 ? <Button label={fr.service.report.photo(photos.length)} variant="secondary" onPress={() => setCamera(true)} /> : null}
        {error ? <Banner tone="danger" message={error} testID="execution-error" /> : null}
        <Button label={fr.service.report.save} busy={busy} onPress={() => { void save() }} testID="execution-save" />
        <Button label={fr.service.report.cancel} variant="secondary" onPress={close} />
      </SheetScroll>
      <PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
  article: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
})
