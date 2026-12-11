import { StyleSheet, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { spacing, type Tone, toneColors, type, usePalette } from './theme'
import { Text } from './Text'

export interface DetailLine {
  text: string
  icon?: IconName
  /** Sans ton : du texte secondaire. */
  tone?: Tone
  testID?: string
}

/** Les lignes de détail d'une carte métier. Une donnée absente n'a pas de ligne : c'est à l'appelant de ne pas la passer. */
export function DetailLines({ lines }: { lines: readonly DetailLine[] }) {
  const palette = usePalette()

  return lines.map((line) => {
    const color = line.tone ? toneColors(palette, line.tone).foreground : palette.muted
    return (
      <View key={line.text} style={styles.line} testID={line.testID}>
        {line.icon ? <Icon name={line.icon} size={15} color={color} /> : null}
        <Text style={[styles.text, { color }]}>{line.text}</Text>
      </View>
    )
  })
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  text: { ...type.small, flexShrink: 1 },
})
