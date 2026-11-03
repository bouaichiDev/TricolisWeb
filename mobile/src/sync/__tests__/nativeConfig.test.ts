import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const MOBILE = join(__dirname, '..', '..', '..')
const { expo } = JSON.parse(readFileSync(join(MOBILE, 'app.json'), 'utf8'))
const plugin = (name: string) => {
  const found = expo.plugins.find((entry: string | [string, unknown]) => (Array.isArray(entry) ? entry[0] : entry) === name)
  return Array.isArray(found) ? found[1] : found
}
const dependencies = JSON.parse(readFileSync(join(MOBILE, 'package.json'), 'utf8')).dependencies as Record<string, string>

/**
 * Ce que `app.json` demande au système, comparé à ce que l'application utilise. **Aucun build n'est fait ici** : la sortie
 * réelle de `expo prebuild` (Android) et d'un build iOS reste à vérifier sur la machine qui les construit.
 */
describe('la configuration native', () => {
  it('ne demande que la caméra, et bloque ce que les modules ajoutent sans usage', () => {
    expect(expo.android.permissions).toEqual(['android.permission.CAMERA'])
    expect(expo.android.blockedPermissions).toEqual(expect.arrayContaining([
      'android.permission.RECORD_AUDIO', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.VIBRATE',
    ]))
  })

  it('n’autorise aucune sauvegarde Android, ni le trafic en clair hors du manifeste de débogage', () => {
    expect(expo.android.allowBackup).toBe(false)
    expect(JSON.stringify(expo)).not.toContain('usesCleartextTraffic')
    // L'exception ouverte par défaut est refermée : seul le réseau local reste en clair, pour le serveur de développement.
    expect(expo.ios.infoPlist.NSAppTransportSecurity).toEqual({ NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true })
  })

  it('explique la caméra en français sur iOS, sans micro ni Face ID', () => {
    const camera = plugin('expo-camera')
    expect(camera.cameraPermission).toMatch(/caméra/)
    expect(camera.cameraPermission).toMatch(/codes-barres/)
    expect(camera.microphonePermission).toBe(false)
    expect(camera.recordAudioAndroid).toBe(false)
    expect(plugin('expo-secure-store').faceIDPermission).toBe(false)
  })

  it('déclare la tâche de fond et la base : leurs modules posent les modes de fond iOS', () => {
    expect(plugin('expo-background-task')).toBeDefined()
    expect(plugin('expo-sqlite')).toBeDefined()
    expect(dependencies['expo-task-manager']).toBeDefined()
    const source = readFileSync(join(MOBILE, 'node_modules', 'expo-background-task', 'plugin', 'src', 'withBackgroundTask.ts'), 'utf8')
    expect(source).toContain('processing')
    expect(source).toContain('BGTaskSchedulerPermittedIdentifiers')
  })

  it('n’emploie aucun module qui exigerait une permission non déclarée', () => {
    for (const module of ['expo-location', 'expo-notifications', 'expo-media-library', 'expo-image-picker', 'expo-haptics', 'expo-contacts']) {
      expect(dependencies[module]).toBeUndefined()
    }
  })
})
