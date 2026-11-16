/**
 * Préparation d'un véhicule GLB pour l'animation : chaque roue est replacée
 * sous un pivot centré sur elle (braquage puis rotation), et l'on mesure la
 * caisse (face arrière, largeur, hauteur) pour y poser portes et livrée.
 */
import { Box3, Group, Vector3, type Mesh, type Object3D } from 'three'

export interface Wheel { steer: Group; spin: Group; radius: number; front: boolean }
export interface VehicleRig { wheels: Wheel[]; body: Box3 }

export function rigVehicle(root: Object3D): VehicleRig {
  root.updateMatrixWorld(true)
  const meshes: Mesh[] = []
  root.traverse((o) => { if ((o as Mesh).isMesh && /wheel/i.test(o.name)) meshes.push(o as Mesh) })
  const wheels: Wheel[] = []
  for (const mesh of meshes) {
    const box = new Box3().setFromObject(mesh, true)
    const center = box.getCenter(new Vector3())
    const steer = new Group()
    const spin = new Group()
    steer.position.copy(root.worldToLocal(center.clone()))
    steer.add(spin)
    root.add(steer)
    steer.updateMatrixWorld(true)
    spin.attach(mesh)
    wheels.push({ steer, spin, radius: Math.max(box.getSize(new Vector3()).y / 2, 0.2), front: /front/i.test(mesh.name) })
  }
  const body = new Box3()
  root.traverse((o) => {
    if ((o as Mesh).isMesh && !/wheel/i.test(o.name)) body.expandByObject(o, true)
  })
  return { wheels, body }
}
