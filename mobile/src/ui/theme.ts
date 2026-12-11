import { useColorScheme } from 'react-native'

/**
 * Tous les jetons de l'interface (direction : `docs/mobile/direction-artistique.md`). La plaque anthracite vient du
 * logo, le bleu quai porte l'action, le béton est un gris froid. Pensés pour le plein soleil comme pour un entrepôt
 * sombre : les paires utilisées sont vérifiées AA (`contrast.ts`).
 */
const light = {
  background: '#ECEFF2',
  surface: '#FFFFFF',
  surfaceAlt: '#E2E6EA',
  text: '#14181B',
  muted: '#4A545E',
  border: '#D3D9DF',
  borderStrong: '#78838E',
  primary: '#114A86',
  onPrimary: '#FFFFFF',
  primarySurface: '#DFEAF6',
  anthracite: '#23282B',
  onAnthracite: '#FFFFFF',
  plateMuted: '#B7BFC7',
  signal: '#7DB9F5',
  plateWarning: '#FDB022',
  plateRest: '#4A5359',
  danger: '#B42318',
  onDanger: '#FFFFFF',
  dangerSurface: '#FDEBE9',
  warning: '#7F5300',
  warningSurface: '#FFF2CF',
  success: '#067647',
  successSurface: '#E2F6EB',
  info: '#114A86',
  infoSurface: '#DFEAF6',
}

const dark: typeof light = {
  background: '#14181B',
  surface: '#1E2327',
  surfaceAlt: '#2A3036',
  text: '#F1F3F5',
  muted: '#AAB4BE',
  border: '#343B42',
  borderStrong: '#7E8995',
  primary: '#7DB9F5',
  onPrimary: '#0E1114',
  primarySurface: '#15293F',
  anthracite: '#2A3136',
  onAnthracite: '#FFFFFF',
  plateMuted: '#B7BFC7',
  signal: '#7DB9F5',
  plateWarning: '#FDB022',
  plateRest: '#4A5359',
  danger: '#F97066',
  onDanger: '#0E1114',
  dangerSurface: '#3A1512',
  warning: '#FDB022',
  warningSurface: '#3A2A05',
  success: '#47CD89',
  successSurface: '#0C2E1E',
  info: '#8CC2F7',
  infoSurface: '#12283F',
}

export type Palette = typeof light
export const palettes = { light, dark } as const

/** Une échelle resserrée : l'écran est dense, `page` est la marge de page. */
export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, page: 20, xl: 24, xxl: 32 } as const
export const radius = { xs: 4, sm: 8, md: 10, lg: 14, pill: 999 } as const

/** Barlow, embarquée dans l'application : le nom du fichier sur Android, le nom PostScript sur iOS, les mêmes. */
export const family = {
  regular: 'Barlow-Regular',
  medium: 'Barlow-Medium',
  semibold: 'Barlow-SemiBold',
  condensedMedium: 'BarlowSemiCondensed-Medium',
  condensedSemibold: 'BarlowSemiCondensed-SemiBold',
  condensedBold: 'BarlowSemiCondensed-Bold',
} as const

/** En points : le système les agrandit selon le réglage de l'agent (`allowFontScaling` reste actif). */
export const font = { caption: 13, small: 14, label: 15, body: 16, heading: 20, title: 25, display: 32 } as const

/** Famille, taille et interligne ensemble : à étaler dans un style de `Text`. Jamais de `fontWeight` : la graisse est la famille. */
export const type = {
  caption: { fontFamily: family.regular, fontSize: font.caption, lineHeight: 17 },
  small: { fontFamily: family.regular, fontSize: font.small, lineHeight: 19 },
  label: { fontFamily: family.medium, fontSize: font.label, lineHeight: 20 },
  body: { fontFamily: family.regular, fontSize: font.body, lineHeight: 22 },
  heading: { fontFamily: family.condensedSemibold, fontSize: font.heading, lineHeight: 25 },
  title: { fontFamily: family.condensedBold, fontSize: font.title, lineHeight: 30 },
  display: { fontFamily: family.condensedBold, fontSize: font.display, lineHeight: 37 },
  /** Un code colis, un compteur : à lire d'un coup d'œil, chiffres alignés. */
  code: { fontFamily: family.condensedSemibold, fontSize: font.heading, lineHeight: 25, fontVariant: ['tabular-nums'] as ['tabular-nums'] },
} as const

/** La plus petite zone qu'un doigt doit pouvoir toucher, gants compris. */
export const touchTarget = 48

/** Hauteurs de contrôle. `sm` reste à 48 pt de zone tactile par `hitSlop` ; `lg`, l'action principale sous le pouce. */
export const control = { sm: 40, md: touchTarget, lg: 54, hitSlopSm: (touchTarget - 40) / 2 } as const

export const shadow = {
  card: { shadowColor: '#000000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3, elevation: 1 },
  bar: { shadowColor: '#000000', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 8 },
  raised: { shadowColor: '#000000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.22, shadowRadius: 6, elevation: 6 },
} as const

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

/** Le couple texte et fond d'un ton : le sens ne repose jamais sur la seule couleur (icône ou libellé l'accompagnent). */
export function toneColors(palette: Palette, tone: Tone): { foreground: string; surface: string } {
  switch (tone) {
    case 'info': return { foreground: palette.info, surface: palette.infoSurface }
    case 'success': return { foreground: palette.success, surface: palette.successSurface }
    case 'warning': return { foreground: palette.warning, surface: palette.warningSurface }
    case 'danger': return { foreground: palette.danger, surface: palette.dangerSurface }
    default: return { foreground: palette.muted, surface: palette.surfaceAlt }
  }
}

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light
}
