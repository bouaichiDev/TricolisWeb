/**
 * Orientation procédurale des os, indépendante des axes locaux du modèle :
 * on vise une direction exprimée dans le monde, l'os étant orienté le long
 * de son axe +Y (convention des squelettes Blender/FBX). Appliqué après la
 * mise à jour de l'animation, pondéré pour des transitions douces.
 */
import { Quaternion, Vector3, type Bone, type Object3D } from 'three'

const Y = new Vector3(0, 1, 0)
const q = new Quaternion()
const delta = new Quaternion()
const parentQ = new Quaternion()
const dir = new Vector3()

/** Oriente l'os vers `target` (direction monde normalisée) avec le poids `w`. */
export function aimBone(bone: Bone | undefined, target: Vector3, w: number) {
  if (!bone || w <= 0.001) return
  bone.updateWorldMatrix(true, false)
  bone.getWorldQuaternion(q)
  dir.copy(Y).applyQuaternion(q).normalize()
  delta.setFromUnitVectors(dir, target)
  const desired = delta.multiply(q)
  bone.parent?.getWorldQuaternion(parentQ)
  const local = parentQ.invert().multiply(desired)
  bone.quaternion.slerp(local, w)
  bone.updateWorldMatrix(false, true)
}

/** Fait pivoter l'os autour d'un axe monde (flexion du buste, inclinaison de la tête). */
export function bendBone(bone: Bone | undefined, axis: Vector3, angle: number) {
  if (!bone || Math.abs(angle) < 1e-4) return
  bone.updateWorldMatrix(true, false)
  bone.getWorldQuaternion(q)
  delta.setFromAxisAngle(axis, angle)
  const desired = delta.multiply(q)
  bone.parent?.getWorldQuaternion(parentQ)
  bone.quaternion.copy(parentQ.invert().multiply(desired))
  bone.updateWorldMatrix(false, true)
}

export interface Rig {
  chest?: Bone
  abdomen?: Bone
  torso?: Bone
  neck?: Bone
  head?: Bone
  upperArmL?: Bone
  lowerArmL?: Bone
  upperArmR?: Bone
  lowerArmR?: Bone
}

export function findRig(root: Object3D): Rig {
  const get = (n: string) => root.getObjectByName(n) as Bone | undefined
  return {
    chest: get('Chest'), abdomen: get('Abdomen'), torso: get('Torso'), neck: get('Neck'), head: get('Head'),
    upperArmL: get('UpperArmL') ?? get('UpperArm.L'), lowerArmL: get('LowerArmL') ?? get('LowerArm.L'),
    upperArmR: get('UpperArmR') ?? get('UpperArm.R'), lowerArmR: get('LowerArmR') ?? get('LowerArm.R'),
  }
}
