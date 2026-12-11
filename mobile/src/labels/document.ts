import { modules, printable } from './code128'

export type LabelKind = 'package' | 'provisional' | 'pallet' | 'location'

/** Pourquoi on imprime : l'historique le garde ; une réimpression ne crée jamais de colis. */
export type PrintReason = 'new' | 'reprint' | 'damaged_barcode' | 'external_non_compliant'

/** Une étiquette : le code (celui que résolvent dépôt et chauffeur), sa lecture, et les lignes autorisées. */
export interface LabelContent {
  kind: LabelKind
  subjectId: string
  code: string
  title: string
  lines: string[]
}

/** Formats configurables (millimètres) ; le magasinier choisit, l'appareil s'en souvient. */
export const LABEL_FORMATS = {
  '100x150': { width: 100, height: 150 },
  '100x50': { width: 100, height: 50 },
  '60x40': { width: 60, height: 40 },
} as const
export type LabelFormat = keyof typeof LABEL_FORMATS

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

/** Les barres d'un code, en SVG (zone de silence de 10 modules de chaque côté), pour l'aperçu comme pour l'impression. */
export function barcodeSvg(code: string, height = 60): string {
  const bars = modules(code)
  const width = bars.length + 20
  const rects = [...bars].map((bit, index) => (bit === '1' ? `<rect x="${index + 10}" y="0" width="1" height="${height}"/>` : '')).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" width="100%" height="${height}">${rects}</svg>`
}

/** Refuse un code qu'aucune douchette ne lirait (caractère hors ASCII imprimable) : on ne produit pas d'étiquette fausse. */
export function labelProblem(content: LabelContent): string | null {
  return printable(content.code) ? null : 'Ce code contient des caractères non imprimables en Code 128 : réimprimez avec la référence Tricolis.'
}

/** L'étiquette en HTML autonome (aucune ressource distante), pour l'impression Android (`expo-print`). */
export function labelHtml(content: LabelContent, format: LabelFormat): string {
  const { width, height } = LABEL_FORMATS[format]
  const lines = content.lines.map((line) => `<div class="line">${escape(line)}</div>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: ${width}mm ${height}mm; margin: 3mm; }
body { font-family: sans-serif; margin: 0; }
.brand { font-weight: 700; font-size: 11pt; letter-spacing: 1px; }
.title { font-size: 9pt; margin: 1mm 0; }
.code { font-family: monospace; font-size: 14pt; font-weight: 700; text-align: center; margin-top: 1mm; }
.line { font-size: 8pt; }
svg { display: block; }
</style></head><body>
<div class="brand">TRICOLIS</div><div class="title">${escape(content.title)}</div>
${barcodeSvg(content.code)}
<div class="code">${escape(content.code)}</div>${lines}
</body></html>`
}
