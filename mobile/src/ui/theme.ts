import { useColorScheme } from 'react-native'

/**
 * Couleurs de l'application, alignées sur le back-office (bleu Tricolis).
 * Pensées pour un dépôt mal éclairé comme pour le plein soleil : contrastes
 * forts, cibles tactiles d'au moins 48 points.
 */
const light = {
  background: '#F5F7FA',
  surface: '#FFFFFF',
  text: '#111827',
  muted: '#4B5563',
  border: '#D1D5DB',
  primary: '#1F5FA8',
  onPrimary: '#FFFFFF',
  danger: '#B42318',
  dangerSurface: '#FEF3F2',
  warning: '#8A5A00',
  warningSurface: '#FFF7E0',
  success: '#067647',
  successSurface: '#ECFDF3',
}

const dark: typeof light = {
  background: '#0B0F14',
  surface: '#161B22',
  text: '#F3F4F6',
  muted: '#A7B0BC',
  border: '#30363D',
  primary: '#7DB3F0',
  onPrimary: '#0B0F14',
  danger: '#F97066',
  dangerSurface: '#3A1512',
  warning: '#FDB022',
  warningSurface: '#3A2A05',
  success: '#47CD89',
  successSurface: '#0C2E1E',
}

export type Palette = typeof light

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const
export const radius = { sm: 6, md: 10 } as const
export const font = { body: 16, small: 14, title: 22, heading: 18 } as const
export const touchTarget = 48

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light
}
