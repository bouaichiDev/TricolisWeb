import { Linking, Platform } from 'react-native'

import { navigationApps } from '@/driver/tours/route'
import { fr } from '@/i18n/fr'
import { Button, ConfirmBottomSheet, Text, type, usePalette } from '@/ui'

interface NavigateSheetProps {
  visible: boolean
  lat: number
  lng: number
  onClose: () => void
}

/** Confier le guidage à une application de navigation : Tricolis n'en embarque pas. Le chauffeur choisit, rien n'est imposé. */
export function NavigateSheet({ visible, lat, lng, onClose }: NavigateSheetProps) {
  const palette = usePalette()
  const t = fr.stopUi.navigate
  const [first, ...others] = navigationApps(lat, lng, Platform.OS)

  return (
    <ConfirmBottomSheet
      visible={visible}
      title={t.title}
      confirmLabel={first.label}
      cancelLabel={fr.ui.cancel}
      onConfirm={() => { onClose(); void Linking.openURL(first.url) }}
      onCancel={onClose}
      testID="navigate"
    >
      <Text style={[type.small, { color: palette.muted }]}>{t.hint}</Text>
      {others.map((app) => (
        <Button key={app.key} label={app.label} icon="navigation" variant="secondary" onPress={() => { onClose(); void Linking.openURL(app.url) }} testID={`navigate-${app.key}`} />
      ))}
    </ConfirmBottomSheet>
  )
}
