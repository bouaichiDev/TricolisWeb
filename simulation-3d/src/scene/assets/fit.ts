/**
 * Normalisation d'un modèle GLB dans le repère de la simulation :
 * orientation (avant = +X pour un véhicule), échelle réelle, posé au sol,
 * centré ou aligné sur un bord. Le modèle source n'est jamais modifié :
 * on travaille sur un clone.
 */
import { Box3, Group, Vector3, type Object3D } from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

export interface FitOptions {
  /** Rotation Y appliquée d'abord (radians). */
  rotY?: number
  /** Taille visée selon un axe, après rotation (mise à l'échelle uniforme). */
  size?: { axis: 'x' | 'y' | 'z'; value: number }
  /** Mise à l'échelle non uniforme vers ces dimensions (x, y, z). */
  dims?: [number, number, number]
  /** Position de la face arrière (min X) ; sinon centré en X. */
  minX?: number
  /** Décalage final (après normalisation). */
  offset?: [number, number, number]
}

export interface Fitted {
  root: Group
  /** Dimensions finales (m). */
  size: Vector3
}

export function fitModel(source: Object3D, opts: FitOptions = {}, skinned = false): Fitted {
  const model = skinned ? cloneSkinned(source) : source.clone(true)
  const inner = new Group()
  inner.add(model)
  inner.rotation.y = opts.rotY ?? 0
  const outer = new Group()
  outer.add(inner)
  outer.updateMatrixWorld(true)

  const box = new Box3().setFromObject(inner, true)
  const size = box.getSize(new Vector3())
  if (opts.dims) {
    inner.scale.set(opts.dims[0] / size.x, opts.dims[1] / size.y, opts.dims[2] / size.z)
  } else if (opts.size) {
    const s = opts.size.value / size[opts.size.axis]
    inner.scale.setScalar(s)
  }
  outer.updateMatrixWorld(true)
  const fitted = new Box3().setFromObject(inner, true)
  const center = fitted.getCenter(new Vector3())
  inner.position.set(
    opts.minX !== undefined ? opts.minX - fitted.min.x : -center.x,
    -fitted.min.y,
    -center.z,
  )
  if (opts.offset) inner.position.add(new Vector3(...opts.offset))
  outer.updateMatrixWorld(true)
  model.traverse((o) => {
    o.castShadow = true
    o.receiveShadow = true
  })
  return { root: outer, size: new Box3().setFromObject(inner, true).getSize(new Vector3()) }
}

/** Matériaux propres à l'instance (pour recolorer sans toucher le cache). */
export function ownMaterials(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as Object3D & { material?: unknown }
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map((m: { clone: () => unknown }) => m.clone())
    else if (mesh.material && typeof (mesh.material as { clone?: unknown }).clone === 'function') mesh.material = (mesh.material as { clone: () => unknown }).clone()
  })
}
