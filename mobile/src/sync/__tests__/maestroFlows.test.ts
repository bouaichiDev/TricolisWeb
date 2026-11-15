import { fr } from '@/i18n/fr'
import { idExists, idsOf, loadFlows, loadKnownValues, loadTestIds, loadTexts, MOBILE, read, REPO, textExists, textsOf } from '@/testing/maestroFlows'

/**
 * Validation statique des parcours Maestro. **Elle ne prouve que la cohérence** entre les fichiers YAML, le code et les
 * données de démonstration : aucun parcours n'est exécuté ici, et ce test ne dit rien de ce que fera un appareil.
 */
const flows = loadFlows()
const ids = loadTestIds()
const known = loadKnownValues()
// Le bouton de l'accueil compose son libellé (`HomeScreen`) : on le refait à partir des mêmes textes.
const texts = loadTexts([`${fr.home.openSync} · ${fr.sync.counts.pending} 0`])
const app = JSON.parse(read(MOBILE, 'app.json')).expo
const LOGIN = ['login-email', 'login-password', 'login-submit']
const COMMANDS = ['hideKeyboard', 'launchApp', 'tapOn', 'inputText', 'pressKey', 'back', 'assertVisible', 'assertNotVisible', 'extendedWaitUntil', 'setAirplaneMode', 'swipe', 'scrollUntilVisible', 'eraseText']

describe('le validateur', () => {
  it('refuse ce qui n’existe pas : il sait être rouge', () => {
    expect(idExists('bouton-inexistant', ids, known)).toBe(false)
    expect(idExists('tour-T-INCONNUE', ids, known)).toBe(false)
    expect(idExists('reception-IKEA-99999', ids, known)).toBe(false)
    expect(idExists('stop-7', ids, known)).toBe(false)
    expect(idExists('item-.*-inconnu', ids, known)).toBe(false)
    expect(textExists('Texte inventé', texts)).toBe(false)
    expect(textExists('En attente de rien', texts)).toBe(false)
  })

  it('reconnaît un id à trou, déplié ou d’un autre modèle', () => {
    expect(idExists('tour-T-MOI', ids, known)).toBe(true)
    expect(idExists('reception-IKEA-45879', ids, known)).toBe(true)
    expect(idExists('unload-condition-damaged', ids, known)).toBe(true)
    expect(idExists('activity-start-work', ids, known)).toBe(true)
    expect(idExists('condition-damaged', ids, known)).toBe(true)
    expect(idExists('item-.*-done', ids, known)).toBe(true)
  })

  it('reconnaît un texte, un modèle rempli et une expression régulière', () => {
    expect(textExists('En attente d’envoi', texts)).toBe(true)
    expect(textExists('Constat du colis B-1', texts)).toBe(true)
    expect(textExists('Dernière synchronisation.*', texts)).toBe(true)
    expect(textExists('.*colis attendus? non confirmés? :', texts)).toBe(true)
  })
})

describe('les parcours', () => {
  it('couvrent chaque espace, la restitution et le hors-ligne', () => {
    expect(flows.map((flow) => flow.file).sort()).toEqual([
      'depot-inventory.yaml', 'depot-prepare.yaml', 'depot-reception.yaml', 'depot-return.yaml', 'depot-store.yaml', 'driver-breaks.yaml', 'driver-complete.yaml', 'driver-delivery.yaml',
      'driver-loading.yaml', 'driver-return.yaml', 'driver-service.yaml', 'login-and-sync.yaml', 'offline.yaml', 'restitution.yaml', 'resume-service.yaml',
    ])
  })

  it.each(flows.map((flow) => [flow.file, flow] as const))('%s : YAML lisible, appId de l’application, commandes connues', (_file, flow) => {
    expect(flow.steps.length).toBeGreaterThan(5)
    expect(flow.appId).toBe(app.android.package)
    expect(flow.appId).toBe(app.ios.bundleIdentifier)
    expect(flow.steps.map((step) => step.name).filter((name) => !COMMANDS.includes(name))).toEqual([])
    expect(flow.steps[0].name).toBe('launchApp')
  })

  it.each(flows.map((flow) => [flow.file, flow] as const))('%s : chaque id existe comme testID', (_file, flow) => {
    expect(idsOf(flow).filter((id) => !idExists(id, ids, known))).toEqual([])
  })

  it.each(flows.map((flow) => [flow.file, flow] as const))('%s : chaque texte attendu existe dans les textes de l’application', (_file, flow) => {
    expect(textsOf(flow).filter((text) => !textExists(text, texts))).toEqual([])
  })

  it.each(flows.map((flow) => [flow.file, flow] as const))('%s : ne laisse pas le réseau coupé', (_file, flow) => {
    const airplane = flow.steps.filter((step) => step.name === 'setAirplaneMode').map((step) => step.arg)
    expect(airplane.filter((mode) => mode !== 'enabled' && mode !== 'disabled')).toEqual([])
    if (airplane.length > 0) expect(airplane.at(-1)).toBe('disabled')
  })

  it.each(flows.map((flow) => [flow.file, flow] as const))('%s : se connecte avec un compte de démonstration, ou continue une session', (_file, flow) => {
    const clears = flow.steps.some((step) => step.name === 'launchApp' && (step.arg as { clearState?: boolean } | null)?.clearState === true)
    const logsIn = LOGIN.every((id) => idsOf(flow).includes(id))
    expect(logsIn).toBe(clears)
    const seeder = read(REPO, 'database', 'seeders', 'DemoMobileSeeder.php')
    const typed = flow.steps.filter((step) => step.name === 'inputText' && String(step.arg).includes('@')).map((step) => String(step.arg))
    for (const email of typed) expect(seeder).toContain(`'${email}'`)
    if (logsIn) expect(flow.steps.filter((step) => step.name === 'inputText').map((step) => step.arg)).toContain('password')
  })

  it('sont tous décrits, avec leur ordre, dans les scénarios terrain', () => {
    const guide = read(REPO, 'docs', 'mobile', 'tests-terrain.md')
    expect(flows.map((flow) => flow.file).filter((file) => !guide.includes(file))).toEqual([])
  })
})

describe('ce qu’on saisit', () => {
  it('reste en ASCII : sur Android, une lettre accentuée ne se tape pas (vu sur l’émulateur)', () => {
    const inputs = flows.flatMap((flow) => [...read(MOBILE, 'e2e', flow.file).matchAll(/^- inputText: "(.*)"$/gm)].map((found) => ({ flow: flow.file, text: found[1] })))

    expect(inputs.length).toBeGreaterThan(0)
    expect(inputs.filter((input) => /[^\x20-\x7e]/.test(input.text))).toEqual([])
  })
})
