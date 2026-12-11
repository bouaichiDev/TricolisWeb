import { useNetInfo } from '@react-native-community/netinfo'

/** Un indice pour l'affichage seulement : ce n'est jamais lui qui décide d'envoyer, seule la réponse du serveur compte. */
export function useOffline(): boolean {
  return useNetInfo().isConnected === false
}
