/** Le plus grand côté gardé : assez pour lire une étiquette, une photo se renvoie entière sur un réseau médiocre. */
export const MAX_PHOTO_SIDE = 2048

/** La réduction à demander ; `null` : la photo tient déjà. Un seul côté : le ratio est gardé. */
export function resizeFor(width: number, height: number, max = MAX_PHOTO_SIDE): { width: number } | { height: number } | null {
  if (width <= max && height <= max) return null
  return width >= height ? { width: max } : { height: max }
}
