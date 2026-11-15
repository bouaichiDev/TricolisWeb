/**
 * Code 128, jeu B (ASCII imprimable), comme le serveur (`App\Modules\Packages\Labels\Code128`) : la même table, la même
 * somme de contrôle. Rendu en modules (`1` barre, `0` espace) que l'aperçu et l'étiquette HTML dessinent.
 */
const WIDTHS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
]
const START_B = 104
const STOP = 106

/** Le code s'imprime-t-il en jeu B (ASCII imprimable, non vide) ? */
export const printable = (code: string | null | undefined): code is string => typeof code === 'string' && /^[\x20-\x7E]+$/.test(code)

/** Départ B, données, somme de contrôle, arrêt. */
export function symbols(code: string): number[] {
  if (!printable(code)) throw new Error('Code 128 B : caractères ASCII imprimables uniquement.')
  const values = [...code].map((char) => char.charCodeAt(0) - 32)
  const sum = values.reduce((total, value, position) => total + value * (position + 1), START_B)
  return [START_B, ...values, sum % 103, STOP]
}

/** Le code entier en modules, sans zone de silence. */
export function modules(code: string): string {
  return symbols(code).map((value) => [...WIDTHS[value]].map((width, index) => (index % 2 === 0 ? '1' : '0').repeat(Number(width))).join('')).join('')
}
