import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

import type { DeviceInfo } from '@/auth/authApi'
import type { SecretStore } from '@/auth/session'
import { newOperationId } from '@/offline/ids'

/** Le stockage sécurisé du système (Keystore / Keychain), pour le jeton seul. */
export const secureSecrets: SecretStore = {
  get: (key) => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  remove: (key) => SecureStore.deleteItemAsync(key),
}

const DEVICE_UID = 'mobile.deviceUid'

/**
 * L'identité de l'appareil envoyée à la connexion : un identifiant tiré une
 * fois et gardé, jamais un identifiant matériel. Le serveur rattache le
 * jeton à cet appareil et peut le révoquer.
 */
export async function deviceInfo(secrets: SecretStore = secureSecrets): Promise<DeviceInfo> {
  let uid = await secrets.get(DEVICE_UID)
  if (uid === null) {
    uid = newOperationId()
    await secrets.set(DEVICE_UID, uid)
  }

  return {
    deviceUid: uid,
    deviceName: (Device.deviceName ?? Device.modelName ?? 'Appareil').slice(0, 120),
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    appVersion: Constants.expoConfig?.version ?? null,
  }
}
