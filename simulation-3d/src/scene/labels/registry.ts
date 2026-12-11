/**
 * Étiquettes de la scène, rendues en DOM au-dessus du canevas (une seule
 * couche) et positionnées à chaque image par projection 3D → écran.
 *
 * Remplace `<Html>` de drei, qui crée une racine React par étiquette et
 * déclenche des erreurs de démontage avec React 19.
 */
export type LabelKind = 'package' | 'ghost' | 'pallet' | 'vehicle' | 'actor' | 'callout'

export interface LabelSpec {
  key: string
  kind: LabelKind
  /** Objet suivi (colis, palette, véhicule, personnage) ou ancre de bulle. */
  target: string
  text: string
  className: string
  /** Couleur d'accent (pastille, bordure). */
  color?: string
}

/** Éléments DOM des étiquettes, partagés entre la couche HTML et le projecteur 3D. */
export class LabelRegistry {
  readonly elements = new Map<string, HTMLDivElement>()
  specs: LabelSpec[] = []

  setSpecs(specs: LabelSpec[]) {
    this.specs = specs
  }

  bind(key: string, el: HTMLDivElement | null) {
    if (el) this.elements.set(key, el)
    else this.elements.delete(key)
  }
}
