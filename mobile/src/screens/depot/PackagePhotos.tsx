import { useEffect, useState } from 'react'
import { Image, ScrollView, StyleSheet } from 'react-native'

import { formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import type { PackagePhoto } from '@/runtime/labels'
import { LoadingSkeleton, radius, Section, spacing, Text, type, usePalette } from '@/ui'

const t = fr.depotReception.photos
const SIZE = 120

/**
 * Les photos d'un colis (constats de réception, préparations), lues en ligne à l'ouverture de la
 * fiche : chaque image passe par une adresse autorisée par le jeton. Hors ligne, on le dit.
 */
export function PackagePhotos({ packageId, depotId }: { packageId: string; depotId: string }) {
  const { labels } = useServices()
  const palette = usePalette()
  const [photos, setPhotos] = useState<PackagePhoto[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    labels.photos(packageId, depotId).then(
      (found) => { if (current) setPhotos(found) },
      () => { if (current) setFailed(true) },
    )
    return () => { current = false }
  }, [labels, packageId, depotId])

  return (
    <Section title={t.title} count={photos?.length} testID="package-photos">
      {failed ? <Text style={[styles.note, { color: palette.muted }]} testID="package-photos-offline">{t.offline}</Text> : null}
      {!failed && photos === null ? <LoadingSkeleton rows={1} label={t.loading} /> : null}
      {photos !== null && photos.length === 0 ? <Text style={[styles.note, { color: palette.muted }]} testID="package-photos-empty">{t.empty}</Text> : null}
      {photos !== null && photos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {photos.map((photo, index) => (
            <Image
              key={photo.id}
              source={photo.source}
              accessibilityLabel={[t.label(index + 1), photo.takenAt ? formatTime(photo.takenAt) : null].filter(Boolean).join(', ')}
              style={[styles.image, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}
              testID={`package-photo-${index + 1}`}
            />
          ))}
        </ScrollView>
      ) : null}
    </Section>
  )
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm },
  image: { width: SIZE, height: SIZE, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  note: { ...type.small },
})
