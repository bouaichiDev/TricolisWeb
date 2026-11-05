import Svg, { Text as SvgText } from 'react-native-svg'

import { family } from './theme'

interface ChronoDigitsProps {
  text: string
  color: string
  size?: number
}

/**
 * Le temps qui défile, dessiné plutôt qu'écrit : un texte natif réécrit chaque seconde émet un événement d'accessibilité à chaque fois, l'écran ne paraît jamais
 * stable aux outils (lecteur d'écran, automates de test). Le libellé lisible, à la minute, est porté par le parent.
 */
export function ChronoDigits({ text, color, size = 54 }: ChronoDigitsProps) {
  const width = Math.ceil(text.length * size * 0.56)
  const height = Math.ceil(size * 1.12)

  return (
    <Svg width={width} height={height} accessible={false} importantForAccessibility="no-hide-descendants">
      <SvgText x={0} y={size * 0.92} fill={color} fontSize={size} fontFamily={family.condensedBold}>{text}</SvgText>
    </Svg>
  )
}
