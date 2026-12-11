import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Dépendance transitive déjà installée (eslint, @expo/cli), sans types : une seule fonction en sert.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { loadAll } = require('js-yaml') as { loadAll: (text: string) => unknown[] }

export const MOBILE = join(__dirname, '..', '..')
export const REPO = join(MOBILE, '..')

export const read = (...path: string[]) => readFileSync(join(...path), 'utf8')

function walk(directory: string, keep: (path: string) => boolean): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : walk(path, keep)
    return keep(path) ? [path] : []
  })
}

/** Un parcours : son en-tête (`appId`) et ses commandes, chacune `{ nom: argument }`. */
export interface Flow {
  file: string
  appId: unknown
  steps: { name: string; arg: unknown }[]
}

export function loadFlows(): Flow[] {
  const directory = join(MOBILE, 'e2e')
  return readdirSync(directory).filter((name) => name.endsWith('.yaml')).map((file) => {
    const [header, steps] = loadAll(read(directory, file)) as [{ appId?: unknown }, (string | Record<string, unknown>)[]]
    return {
      file,
      appId: header.appId,
      steps: steps.map((step) => {
        if (typeof step === 'string') return { name: step, arg: null }
        const [[name, arg]] = Object.entries(step)
        return { name, arg }
      }),
    }
  })
}

/** Tous les `id:` d'un parcours, à n'importe quelle profondeur (`scrollUntilVisible.element.id`, `visible.id`). */
export function idsOf(flow: Flow): string[] {
  const found: string[] = []
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit)
    else if (value !== null && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        if (key === 'id' && typeof inner === 'string') found.push(inner)
        else visit(inner)
      }
    }
  }
  flow.steps.forEach((step) => visit(step.arg))
  return found
}

/** Tous les textes attendus d'un parcours. Ce qu'on saisit (`inputText`) n'est pas un texte attendu. */
export function textsOf(flow: Flow): string[] {
  const selector = (value: unknown): string[] => {
    if (typeof value === 'string') return [value]
    if (value === null || typeof value !== 'object') return []
    const { text, element, visible, notVisible } = value as Record<string, unknown>
    return [...(typeof text === 'string' ? [text] : []), ...selector(element ?? null), ...selector(visible ?? null), ...selector(notVisible ?? null)]
  }
  return flow.steps.filter((step) => ['tapOn', 'assertVisible', 'assertNotVisible', 'scrollUntilVisible', 'extendedWaitUntil'].includes(step.name)).flatMap((step) => selector(step.arg))
}

const PLACEHOLDER = /\$\{[^}]*\}/g
const escaped = (text: string) => text.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')

/** Une chaîne à trous `a-${x}` : ses parties fixes, et l'expression qui capture les trous. */
const template = (source: string) => new RegExp(`^${source.split(PLACEHOLDER).map(escaped).join('(.+)')}$`)

/**
 * Les `testID` de l'application. Écrits en dur, ils se comparent tels quels ; à trous (`tour-${tour.number}`), un id ne
 * passe que si chaque trou prend une valeur connue. Trois formes ne sont pas des attributs littéraux, et sont traitées
 * nommément : `${testPrefix}-…` (déplié d'après les `testPrefix="…"` des appelants), `buttonId(action)` (son modèle),
 * et les choix de `CheckPackageSheet` (passés en argument).
 */
export function loadTestIds(): { fixed: Set<string>; templates: string[] } {
  const sources = walk(join(MOBILE, 'src'), (path) => path.endsWith('.tsx')).map((path) => readFileSync(path, 'utf8'))
  const fixed = new Set<string>()
  const templates: string[] = []
  const prefixes = sources.flatMap((source) => [...source.matchAll(/testPrefix="([^"]+)"/g)].map((match) => match[1]))

  for (const source of sources) {
    for (const match of source.matchAll(/testID="([^"]+)"/g)) fixed.add(match[1])
    for (const match of source.matchAll(/testID=\{`([^`]+)`\}/g)) {
      if (match[1].startsWith('${testPrefix}')) templates.push(...prefixes.map((prefix) => match[1].replace('${testPrefix}', prefix)))
      else templates.push(match[1])
    }
    for (const match of source.matchAll(/const buttonId = [^`]*`([^`]+)`/g)) templates.push(match[1])
    // Les options d'un `Segmented` portent leur id dans un objet.
    for (const match of source.matchAll(/testID: '([^']+)'/g)) fixed.add(match[1])
    for (const match of source.matchAll(/testID: `([^`]+)`/g)) templates.push(match[1])
  }
  return { fixed, templates }
}

/** Les valeurs qu'un trou de `testID` peut prendre : codes de la démonstration, de la configuration et de l'application. */
/** Les seules causes de dommage de `config/receptions.php` : le reste du fichier (« colis inconnu »…) n'est pas un code. */
const damageCauseBlock = () => /'damage_causes' => \[([^\]]*)\]/.exec(read(REPO, 'config', 'receptions.php'))?.[1] ?? ''

export function loadKnownValues(): { demo: string; codes: string } {
  const demo = ['DemoMobileSeeder.php', 'Support/MobileDemoAccounts.php', 'Support/MobileDemoTours.php'].map((file) => read(REPO, 'database', 'seeders', file)).join('\n')
  const codes = [
    read(REPO, 'config', 'mobile.php'), damageCauseBlock(), read(REPO, 'database', 'seeders', 'PreparationStatusSeeder.php'),
    read(MOBILE, 'src', 'navigation', 'tabs.ts'), read(MOBILE, 'src', 'driver', 'completion', 'summary.ts'), read(MOBILE, 'src', 'driver', 'activities', 'actions.ts'), read(MOBILE, 'src', 'screens', 'driver', 'ExecutionSheet.tsx'),
  ].join('\n')
  return { demo, codes }
}

const word = (value: string, corpus: string) => new RegExp(`(^|[^\\w-])${escaped(value)}($|[^\\w-])`).test(corpus)

/**
 * Une valeur de trou est connue si elle vient de la démonstration (code-barres, tournée, rang d'arrêt, numéro de
 * réception préfixé du client) ou d'un code réel. `X` tient lieu d'un identifiant inconnu d'avance (`item-.*-done`).
 */
function knownValue(value: string, known: { demo: string; codes: string }, wildcard: boolean): boolean {
  if (wildcard && value === 'X') return true
  // Un rang d'arrêt : ceux de la tournée semée. Aucun autre nombre n'est un code.
  if (/^\d+$/.test(value)) return value === '1' || value === '2'
  const reception = /^IKEA-(\d+)$/.exec(value)
  if (reception) return word(reception[1], known.demo)
  return word(value, known.demo) || word(value, known.codes)
}

export function idExists(id: string, ids: ReturnType<typeof loadTestIds>, known: ReturnType<typeof loadKnownValues>): boolean {
  if (ids.fixed.has(id)) return true
  const wildcard = id.includes('.*')
  const sample = id.replaceAll('.*', 'X')
  return ids.templates.some((source) => {
    const match = template(source).exec(sample)
    return match !== null && match.slice(1).every((value) => knownValue(value, known, wildcard))
  })
}

/** Les chaînes de l'application : littéraux et modèles de `mobile/src/i18n`, plus les libellés configurés servis par l'API. */
export function loadTexts(extra: string[] = []): string[] {
  const sources = [...walk(join(MOBILE, 'src', 'i18n'), (path) => path.endsWith('.ts')).map((path) => readFileSync(path, 'utf8')), read(REPO, 'config', 'mobile.php')]
  const literals = sources.flatMap((source) => [...source.matchAll(/'((?:[^'\\\n]|\\.)*)'|`([^`]*)`/g)].map((match) => match[1] ?? match[2]))
  return [...literals, ...extra]
}

/**
 * Le texte d'un parcours est une expression régulière pour Maestro : il doit reconnaître une chaîne de l'application, ou
 * être une instance d'un de ses modèles. Un modèle sans vraie partie fixe (`${a} : ${b}`) reconnaîtrait tout : il ne compte pas.
 */
export function textExists(text: string, texts: string[]): boolean {
  const pattern = new RegExp(`^(?:${text})$`)
  // `depuis.*` : la fin libre d'un texte tient la place du trou qui le termine.
  const instance = text.replaceAll('.*', ' X')
  return texts.some((literal) => {
    if (pattern.test(literal.replace(PLACEHOLDER, '1'))) return true
    const letters = literal.replace(PLACEHOLDER, '').replace(/[^\p{L}]/gu, '')
    return literal.includes('${') && letters.length >= 4 && template(literal).test(instance)
  })
}
