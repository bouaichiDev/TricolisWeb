import { useState } from 'react'
import { type LayoutChangeEvent, View } from 'react-native'
import Svg, { Polygon } from 'react-native-svg'

/** La pente d'une facette du logo Tricolis : la coupe de la plaque reprend cet angle, et lui seul. */
const FACET_SLOPE = 0.38

interface FacetEdgeProps {
  /** La zone claire qui remonte en biais sur la plaque. */
  color: string
  /** Un mince plan posé le long de la coupe. */
  accent?: string
  /** La part de la largeur que la coupe occupe, à partir de la droite. 1 : toute la largeur. */
  span?: number
  /** L'épaisseur du plan le long de la coupe. */
  band?: number
}

/**
 * La coupe en biais entre la plaque anthracite et la zone claire : le seul geste décoratif de
 * l'interface (`docs/mobile/direction-artistique.md`). Une forme, pas le logo : celui-ci n'est jamais redessiné.
 */
export function FacetEdge({ color, accent, span = 1, band = 10 }: FacetEdgeProps) {
  const [width, setWidth] = useState(0)
  const rise = Math.round(width * span * FACET_SLOPE)
  const start = width * (1 - span)
  // Un point de plus à droite : un arrondi de largeur laisserait un liseré sombre le long du bord.
  const end = Math.ceil(width) + 1

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
      style={{ height: rise + band, marginBottom: -1 }}
    >
      {width > 0 ? (
        <Svg width={end} height={rise + band}>
          {accent ? <Polygon points={`${start},${rise + band} ${end},0 ${end},${band}`} fill={accent} /> : null}
          <Polygon points={`${start},${rise + band} ${end},${band} ${end},${rise + band} 0,${rise + band}`} fill={color} />
        </Svg>
      ) : null}
    </View>
  )
}
