import type { ComponentType } from 'react'
import Svg, { Circle, Ellipse, Line, Path, Polygon, Polyline, Rect } from 'react-native-svg'

import { iconPaths, type IconNode } from './iconPaths'
import { usePalette } from './theme'

export type IconName = keyof typeof iconPaths
export const iconNames = Object.keys(iconPaths) as IconName[]

const shapes = { path: Path, circle: Circle, rect: Rect, line: Line, polyline: Polyline, polygon: Polygon, ellipse: Ellipse } as unknown as Record<string, ComponentType<Record<string, string>>>

interface IconProps {
  name: IconName
  size?: number
  /** Par défaut, la couleur du texte. */
  color?: string
  strokeWidth?: number
}

/** Une icône décorative : le lecteur d'écran lit le libellé à côté, pas le dessin. */
export function Icon({ name, size = 20, color, strokeWidth = 2 }: IconProps) {
  const palette = usePalette()
  const node: IconNode = iconPaths[name]

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color ?? palette.text}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {node.map(([shape, attributes], index) => {
        const Shape = shapes[shape]
        return <Shape key={String(index)} {...attributes} />
      })}
    </Svg>
  )
}
