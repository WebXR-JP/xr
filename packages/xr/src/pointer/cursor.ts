import { Pointer } from '@pmndrs/pointer-events'
import { ColorRepresentation, Mesh, MeshBasicMaterial, Object3D, Quaternion, Vector3, Vector3Tuple } from 'three'
import { float, length, materialOpacity, max, positionLocal } from 'three/tsl'
import { MeshBasicNodeMaterial } from 'three/webgpu'

export type PointerCursorModelOptions = {
  /**
   * @default "white"
   */
  color?: ColorRepresentation | Vector3Tuple | ((pointer: Pointer) => ColorRepresentation | Vector3Tuple)
  /**
   * @default 0.4
   */
  opacity?: number | ((pointer: Pointer) => number)
  /**
   * @default 0.1
   */
  size?: number
  /**
   * @default 1
   */
  renderOrder?: number
  /**
   * @default 0.01
   */
  cursorOffset?: number
  /**
   * @default PointerCursorMaterial
   */
  materialClass?: { new (): MeshBasicMaterial | MeshBasicNodeMaterial }
}

/**
 * WebGPURenderer 向けに TSL で放射状フォールオフを表現するカーソル用マテリアル
 */
export class PointerCursorMaterial extends MeshBasicNodeMaterial {
  constructor() {
    super({ transparent: true, toneMapped: false, depthWrite: false })
    const value = max(float(0), float(1).sub(length(positionLocal.xy.mul(2))))
    this.opacityNode = materialOpacity.mul(value).mul(value)
  }
}

const ZAxis = new Vector3(0, 0, 1)
const quaternionHelper = new Quaternion()
const offsetHelper = new Vector3()

export function updatePointerCursorModel(
  pointerGroup: Object3D,
  mesh: Mesh,
  material: MeshBasicMaterial | MeshBasicNodeMaterial,
  pointer: Pointer,
  options: PointerCursorModelOptions,
) {
  const intersection = pointer.getIntersection()
  if (
    intersection == null ||
    !pointer.getEnabled() ||
    intersection.object.isVoidObject === true ||
    !isVisble(pointerGroup)
  ) {
    mesh.visible = false
    return
  }
  mesh.visible = true

  const color = typeof options.color === 'function' ? options.color(pointer) : options.color
  if (Array.isArray(color)) {
    material.color.set(...color)
  } else {
    material.color.set(color ?? 'white')
  }
  material.opacity = typeof options.opacity === 'function' ? options.opacity(pointer) : (options.opacity ?? 0.4)

  mesh.position.copy(intersection.pointOnFace)
  mesh.scale.setScalar(options.size ?? 0.1)

  const normal = intersection.normal ?? intersection.face?.normal
  if (normal != null) {
    quaternionHelper.setFromUnitVectors(ZAxis, normal)
    intersection.object.getWorldQuaternion(mesh.quaternion)
    mesh.quaternion.multiply(quaternionHelper)
    offsetHelper.set(0, 0, options.cursorOffset ?? 0.01)
    offsetHelper.applyQuaternion(mesh.quaternion)
    mesh.position.add(offsetHelper)
  }
  mesh.updateMatrix()
}

function isVisble({ visible, parent }: Object3D): boolean {
  if (!visible) {
    return false
  }
  if (parent == null) {
    return true
  }
  return isVisble(parent)
}
