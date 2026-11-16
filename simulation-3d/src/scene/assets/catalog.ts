/**
 * Catalogue des modèles GLB (voir docs/ASSETS.md pour les licences) et
 * paramètres de normalisation : avant des véhicules = +X, mètres réels.
 */
import type { FitOptions } from './fit'

const base = import.meta.env.BASE_URL
const url = (p: string) => `${base}models/${p}`

export interface ModelDef { url: string; fit: FitOptions }

export const MODELS = {
  truck: { url: url('vehicles/Quaternius_Delivery_Truck.glb'), fit: { rotY: Math.PI / 2, size: { axis: 'x', value: 6.0 }, minX: -4.25 } },
  van: { url: url('vehicles/Generic_Van.glb'), fit: { rotY: Math.PI, size: { axis: 'x', value: 4.25 }, minX: -2.65 } },
  forklift: { url: url('vehicles/Kolos_Forklift.glb'), fit: { rotY: Math.PI / 2, size: { axis: 'y', value: 2.2 } } },
  jack: { url: url('vehicles/Kolos_Pallet_Truck.glb'), fit: { rotY: Math.PI / 2, size: { axis: 'x', value: 1.7 }, minX: -1.0 } },
  pallet: { url: url('props/Quaternius_Pallet.glb'), fit: { dims: [1.2, 0.15, 0.8] } },
  boxes: { url: url('props/Quaternius_Cardboard_Boxes.glb'), fit: { size: { axis: 'y', value: 1.6 } } },
  shelfTall: { url: url('props/Quaternius_Shelf_Tall.glb'), fit: { size: { axis: 'y', value: 2.6 } } },
  shelves: { url: url('props/JToastie_Shelves.glb'), fit: { rotY: Math.PI / 2, size: { axis: 'y', value: 2.3 } } },
  barrier: { url: url('props/Quaternius_Traffic_Barrier.glb'), fit: { size: { axis: 'x', value: 1.6 } } },
  cone: { url: url('props/Quaternius_Traffic_Cone.glb'), fit: { size: { axis: 'y', value: 0.7 } } },
  conveyor: { url: url('props/Josh_Conveyor.glb'), fit: { size: { axis: 'x', value: 3.0 } } },
  desk: { url: url('props/Kenney_Desk.glb'), fit: { size: { axis: 'y', value: 0.76 } } },
  screen: { url: url('props/Kenney_Computer_Screen.glb'), fit: { size: { axis: 'x', value: 0.55 } } },
  keyboard: { url: url('props/Kenney_Computer_Keyboard.glb'), fit: { size: { axis: 'x', value: 0.45 } } },
  chair: { url: url('props/Quaternius_Office_Chair.glb'), fit: { size: { axis: 'y', value: 1.1 } } },
  printer: { url: url('props/CreativeTrio_Printer.glb'), fit: { size: { axis: 'z', value: 0.36 } } },
  house: { url: url('environment/Quaternius_House_C.glb'), fit: { size: { axis: 'y', value: 8.2 } } },
  streetLight: { url: url('environment/Quaternius_Street_Light.glb'), fit: { size: { axis: 'y', value: 5.6 } } },
  tree: { url: url('environment/Quaternius_Tree_Lowpoly.glb'), fit: { size: { axis: 'y', value: 6.5 } } },
  bush: { url: url('environment/Quaternius_Bush.glb'), fit: { size: { axis: 'y', value: 1.1 } } },
  hedge: { url: url('environment/Quaternius_Hedge.glb'), fit: { size: { axis: 'y', value: 1.2 } } },
  metalFence: { url: url('environment/Quaternius_Metal_Fence.glb'), fit: { size: { axis: 'y', value: 2.0 } } },
  fence: { url: url('environment/Quaternius_Fence.glb'), fit: { size: { axis: 'y', value: 1.0 } } },
} satisfies Record<string, ModelDef>

export type ModelKey = keyof typeof MODELS

/** Personnages (squelette commun « CharacterArmature », 62 os, mêmes animations). */
export const CHARACTERS = {
  workerMale: url('characters/Worker_Male.glb'),
  workerFemale: url('characters/Worker_Female.glb'),
  casual: url('characters/Casual_Character.glb'),
  hoodie: url('characters/Hoodie_Character.glb'),
  business: url('characters/Business_Man.glb'),
  womanSleeve: url('characters/Animated_Woman_Sleeve.glb'),
  womanDress: url('characters/Animated_Woman_Dress.glb'),
} as const

export type CharacterKey = keyof typeof CHARACTERS
