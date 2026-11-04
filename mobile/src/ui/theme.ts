import { useColorScheme } from 'react-native'

/**
 * Tous les jetons de l'interface. Bleu profond dérivé du back-office (#1F5FA8), anthracite
 * du logo, gris neutres, sémantiques et leurs surfaces. Pensés pour le plein soleil comme
 * pour un dépôt sombre : les paires utilisées sont vérifiées AA (`contrast.ts`).
 */
const light = {
  background: '#F2F4F7',
  surface: '#FFFFFF',
  surfaceAlt: '#E8ECF1',
  text: '#141A21',
  muted: '#4A5563',
  border: '#D4DAE2',
  borderStrong: '#7C8796',
  primary: '#174E8C',
  onPrimary: '#FFFFFF',
  primarySurface: '#E3EDF8',
  anthracite: '#23282B',
  onAnthracite: '#FFFFFF',
  danger: '#B42318',
  onDanger: '#FFFFFF',
  dangerSurface: '#FEECEA',
  warning: '#8A5A00',
  warningSurface: '#FFF4D6',
  success: '#067647',
  successSurface: '#E6F7EE',
  info: '#175CA3',
  infoSurface: '#E4EFFA',
}

const dark: typeof light = {
  background: '#0E1216',
  surface: '#181D23',
  surfaceAlt: '#232A32',
  text: '#F2F4F7',
  muted: '#A9B3BF',
  border: '#323A44',
  borderStrong: '#7A8594',
  primary: '#7DB3F0',
  onPrimary: '#0B0F14',
  primarySurface: '#14263D',
  anthracite: '#23282B',
  onAnthracite: '#FFFFFF',
  danger: '#F97066',
  onDanger: '#0B0F14',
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

/** Une échelle resserrée : l'écran est dense, `lg` est la marge de page. */
export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const
export const radius = { xs: 4, sm: 8, md: 12, lg: 16, pill: 999 } as const

/** En points : le système les agrandit selon le réglage de l'agent (`allowFontScaling` reste actif). */
export const font = { caption: 12, small: 13, label: 14, body: 15, heading: 17, title: 20, display: 24 } as const

/** Taille, interligne et graisse ensemble : à étaler dans un style de `Text`. */
export const type = {
  caption: { fontSize: font.caption, lineHeight: 16 },
  small: { fontSize: font.small, lineHeight: 18 },
  label: { fontSize: font.label, lineHeight: 19, fontWeight: '600' },
  body: { fontSize: font.body, lineHeight: 21 },
  heading: { fontSize: font.heading, lineHeight: 23, fontWeight: '600' },
  title: { fontSize: font.title, lineHeight: 26, fontWeight: '700' },
  display: { fontSize: font.display, lineHeight: 30, fontWeight: '700' },
} as const

/** La plus petite zone qu'un doigt doit pouvoir toucher, gants compris. */
export const touchTarget = 48

/** Hauteurs de contrôle. `sm` reste à 48 pt de zone tactile par `hitSlop`. */
export const control = { sm: 40, md: touchTarget, hitSlopSm: (touchTarget - 40) / 2 } as const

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
