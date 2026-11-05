import { Image, Pressable, StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'

import { Icon } from './Icon'
import { family, radius, spacing, touchTarget, type, usePalette } from './theme'
import { Text } from './Text'

export interface PickedPhoto {
  key: string
  /** Une image lisible, si l'écran en a une : une preuve chiffrée n'en a pas et s'affiche par une icône. */
  uri?: string | null
}

interface PhotoPickerProps {
  label: string
  photos: readonly PickedPhoto[]
  /** Ouvre la prise de vue (`PhotoCapture`) : ce composant n'écrit rien. */
  onAdd: () => void
  onRemove?: (key: string) => void
  /** Plafond ; atteint, le bouton d'ajout disparaît. */
  max?: number
  required?: boolean
  error?: string | null
  addLabel?: string
  /** Préfixe : `<testID>-add`, `<testID>-remove-<key>`. */
  testID?: string
}

const TILE = 84

/** Les photos d'un geste : le nombre, un aperçu quand c'est possible, un bouton pour en prendre. */
export function PhotoPicker({ label, photos, onAdd, onRemove, max, required = false, error, addLabel = fr.ui.photo.add, testID }: PhotoPickerProps) {
  const palette = usePalette()
  const full = max !== undefined && photos.length >= max
  const count = max !== undefined ? `${photos.length} / ${max}` : String(photos.length)

  return (
    <View style={styles.root} testID={testID}>
      <View style={styles.head}>
        <Text style={[styles.label, { color: palette.text }]}>{required ? fr.ui.photo.required(label) : label}</Text>
        <Text style={[styles.count, { color: palette.muted }]}>{count}</Text>
      </View>
      <View style={styles.tiles}>
        {photos.map((photo, index) => (
          <View key={photo.key} style={[styles.tile, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
            {photo.uri ? <Image source={{ uri: photo.uri }} style={styles.image} /> : <Icon name="image" size={24} color={palette.muted} />}
            {onRemove ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={fr.ui.photo.remove(index + 1)}
                onPress={() => onRemove(photo.key)}
                testID={testID ? `${testID}-remove-${photo.key}` : undefined}
                style={styles.remove}
              >
                <View style={[styles.removeDot, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <Icon name="close" size={14} color={palette.text} />
                </View>
              </Pressable>
            ) : null}
          </View>
        ))}
        {full ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={addLabel}
            onPress={onAdd}
            testID={testID ? `${testID}-add` : undefined}
            style={({ pressed }) => [styles.tile, styles.add, { borderColor: palette.primary, opacity: pressed ? 0.7 : 1 }]}
          >
            <Icon name="camera" size={22} color={palette.primary} />
            <Text numberOfLines={1} style={[styles.addText, { color: palette.primary }]}>{addLabel}</Text>
          </Pressable>
        )}
      </View>
      {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  label: { ...type.label, flexShrink: 1 },
  count: { ...type.small },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { width: TILE, height: TILE, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, overflow: 'hidden' },
  add: { borderStyle: 'dashed', paddingHorizontal: spacing.xs },
  addText: { ...type.caption, fontFamily: family.semibold },
  image: { ...StyleSheet.absoluteFill },
  remove: { position: 'absolute', top: 0, right: 0, width: touchTarget, height: touchTarget, alignItems: 'flex-end', padding: spacing.xs },
  removeDot: { width: 22, height: 22, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  error: { ...type.caption },
})
