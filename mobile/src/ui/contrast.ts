import type { Palette } from './theme'

const channel = (value: number) => {
  const unit = value / 255
  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
}

const luminance = (hex: string) => {
  const number = Number.parseInt(hex.slice(1), 16)
  return 0.2126 * channel((number >> 16) & 255) + 0.7152 * channel((number >> 8) & 255) + 0.0722 * channel(number & 255)
}

/** Rapport de contraste WCAG entre deux couleurs `#RRGGBB`, de 1 à 21. */
export function contrastRatio(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

type Key = keyof Palette

/** Les paires de texte réellement posées par les composants : 4,5:1 minimum (AA). */
export const TEXT_PAIRS: readonly (readonly [Key, Key])[] = [
  ...(['background', 'surface', 'surfaceAlt'] as const).flatMap((back) => (['text', 'muted', 'primary', 'danger', 'warning', 'success', 'info'] as const).map((front) => [front, back] as const)),
  ['onPrimary', 'primary'], ['onDanger', 'danger'], ['onAnthracite', 'anthracite'], ['plateMuted', 'anthracite'], ['signal', 'anthracite'], ['plateWarning', 'anthracite'],
  ['primary', 'primarySurface'], ['text', 'primarySurface'],
  ['danger', 'dangerSurface'], ['text', 'dangerSurface'],
  ['warning', 'warningSurface'], ['text', 'warningSurface'],
  ['success', 'successSurface'], ['text', 'successSurface'],
  ['info', 'infoSurface'], ['text', 'infoSurface'],
]

/** Bords de champs et de boutons : 3:1 minimum (WCAG 1.4.11). */
export const CONTROL_PAIRS: readonly (readonly [Key, Key])[] = [['borderStrong', 'surface'], ['borderStrong', 'background']]
