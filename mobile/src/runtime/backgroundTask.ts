import NetInfo from '@react-native-community/netinfo'
import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'

import { backgroundPass } from '@/sync/backgroundPass'

import { appServices } from './services'

const TASK = 'tricolis-sync'
/** Un minimum que le système traite comme il veut (iOS regroupe, souvent la nuit) : aucune promesse de régularité. */
const MINIMUM_INTERVAL_MINUTES = 30

/**
 * La tâche se définit au chargement du module, hors de tout composant : le système
 * peut démarrer l'application sans écran. Non vérifié sur appareil (voir phase 10).
 */
TaskManager.defineTask(TASK, async () => {
  try {
    const { session, engine } = await appServices()
    if (engine === undefined) return BackgroundTask.BackgroundTaskResult.Failed
    const outcome = await backgroundPass({ session, engine, online: async () => (await NetInfo.fetch()).isConnected === true })
    return outcome === 'failed' ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

/** Demande les réveils au système ; refusés (Économiseur, simulateur), l'application marche sans eux. */
export async function registerBackgroundSync(): Promise<void> {
  try {
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: MINIMUM_INTERVAL_MINUTES })
  } catch {
    // Le premier plan continue de synchroniser sans cette tâche.
  }
}
