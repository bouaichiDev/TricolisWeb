import { useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'
import Svg, { Circle, G, Polyline, Rect, Text as SvgText } from 'react-native-svg'

import { project } from '@/driver/tours/route'

import { family, radius, usePalette } from './theme'

export interface RouteMarker {
  key: string
  label: string
  lat: number
  lng: number
  state: 'done' | 'next' | 'todo'
}

interface RouteMapProps {
  geometry: [number, number][]
  markers: RouteMarker[]
  start?: { lat: number; lng: number } | null
  end?: { lat: number; lng: number } | null
  height?: number
  accessibilityLabel: string
  testID?: string
}

/**
 * L'itinéraire de la tournée, dessiné à partir du tracé téléchargé : il s'affiche hors ligne, sans fond de carte ni clé. C'est un schéma de l'ordre
 * de passage et des distances relatives, pas une carte pour se guider : le guidage passe par une application de navigation.
 */
export function RouteMap({ geometry, markers, start, end, height = 220, accessibilityLabel, testID }: RouteMapProps) {
  const palette = usePalette()
  const [width, setWidth] = useState(0)
  const points: [number, number][] = [
    ...geometry,
    ...markers.map((marker): [number, number] => [marker.lat, marker.lng]),
    ...(start ? [[start.lat, start.lng] as [number, number]] : []),
    ...(end ? [[end.lat, end.lng] as [number, number]] : []),
  ]
  const at = width > 0 && points.length > 0 ? project(points, width, height) : null
  const fill = (state: RouteMarker['state']) => (state === 'done' ? palette.muted : state === 'next' ? palette.primary : palette.surface)

  return (
    <View accessible accessibilityLabel={accessibilityLabel} onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)} style={[styles.frame, { height, backgroundColor: palette.surfaceAlt, borderColor: palette.border }]} testID={testID}>
      {at ? (
        <Svg width={width} height={height}>
          {geometry.length > 1 ? <Polyline points={geometry.map((point) => at(point).join(',')).join(' ')} fill="none" stroke={palette.primary} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" /> : null}
          {start ? <Rect x={at([start.lat, start.lng])[0] - 7} y={at([start.lat, start.lng])[1] - 7} width={14} height={14} fill={palette.anthracite} /> : null}
          {end && (!start || end.lat !== start.lat || end.lng !== start.lng) ? <Rect x={at([end.lat, end.lng])[0] - 7} y={at([end.lat, end.lng])[1] - 7} width={14} height={14} fill={palette.anthracite} opacity={0.6} /> : null}
          {markers.map((marker) => {
            const [x, y] = at([marker.lat, marker.lng])
            return (
              <G key={marker.key}>
                <Circle cx={x} cy={y} r={12} fill={fill(marker.state)} stroke={marker.state === 'todo' ? palette.primary : palette.surface} strokeWidth={2} />
                <SvgText x={x} y={y + 4} fontSize={12} fontFamily={family.condensedSemibold} fill={marker.state === 'todo' ? palette.primary : palette.onPrimary} textAnchor="middle">{marker.label}</SvgText>
              </G>
            )
          })}
        </Svg>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, overflow: 'hidden' },
})
