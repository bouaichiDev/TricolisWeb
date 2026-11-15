import * as Router from 'expo-router'
import { useCallback, useEffect } from 'react'

// Hors d'un navigateur (tests d'écran qui simulent `expo-router` sans `useFocusEffect`) : une seule lecture au montage.
const focusEffect: (effect: () => void) => void = typeof Router.useFocusEffect === 'function'
  ? Router.useFocusEffect
  : (effect) => useEffect(effect, [effect])

/**
 * Relire une liste quand l'écran revient au premier plan : hors ligne, aucune synchronisation ne la relit, et un geste
 * fait sur l'écran suivant (un transfert créé, une palette démontée) doit s'y voir au retour. Au premier affichage,
 * la lecture se fait deux fois : sans effet visible, la plus récente gagne (`useDeviceQuery`).
 */
export function useReloadOnFocus(reload: () => Promise<void>): void {
  focusEffect(useCallback(() => { void reload() }, [reload]))
}
