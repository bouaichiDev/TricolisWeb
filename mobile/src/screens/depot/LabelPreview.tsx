import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import { barcodeSvg, type LabelContent, LABEL_FORMATS, type LabelFormat } from '@/labels/document'
import { spacing, Text } from '@/ui'

/**
 * L'aperçu de l'étiquette, dessiné sur l'appareil comme elle s'imprimera : fond blanc, barres noires (lisibles par une
 * caméra ou une douchette sur l'écran), code en clair, lignes autorisées. Au moins les proportions du format choisi : un
 * format bas grandit plutôt que de laisser déborder ses lignes hors du cadre (vu sur le téléphone en 100 × 50).
 */
export function LabelPreview({ content, format }: { content: LabelContent; format: LabelFormat }) {
  const { width, height } = LABEL_FORMATS[format]
  const screen = useWindowDimensions().width - spacing.page * 2

  return (
    <View style={[styles.label, { minHeight: Math.min(420, (screen * height) / width) }]} testID="label-preview" accessibilityLabel={`Étiquette ${content.code}`}>
      <Text style={styles.brand}>TRICOLIS</Text>
      <Text style={styles.title} numberOfLines={1}>{content.title}</Text>
      <SvgXml xml={barcodeSvg(content.code, 60)} width="100%" height={70} color="#000" />
      <Text style={styles.code} testID="label-code">{content.code}</Text>
      {content.lines.map((line) => <Text key={line} style={styles.line} numberOfLines={1}>{line}</Text>)}
    </View>
  )
}

const styles = StyleSheet.create({
  label: { backgroundColor: '#FFFFFF', borderRadius: 6, padding: spacing.md, gap: spacing.xxs, width: '100%', maxHeight: 420 },
  brand: { color: '#000', fontWeight: '700', letterSpacing: 1 },
  title: { color: '#000', fontSize: 13 },
  code: { color: '#000', fontFamily: 'monospace', fontSize: 20, fontWeight: '700', textAlign: 'center' },
  line: { color: '#000', fontSize: 12 },
})
