import { Pointer } from '@pmndrs/pointer-events'
import { ColorRepresentation, Mesh, MeshBasicMaterial, Vector3Tuple } from 'three'
import { materialOpacity, positionLocal } from 'three/tsl'
import { MeshBasicNodeMaterial } from 'three/webgpu'

export type PointerRayModelOptions = {
  /**
   * @default 2
   */
  renderOrder?: number
  /**
   * @default white
   */
  color?: ColorRepresentation | Vector3Tuple | ((pointer: Pointer) => ColorRepresentation | Vector3Tuple)
  /**
   * @default 0.4
   */
  opacity?: number | ((pointer: Pointer) => number)
  /**
   * @default 1
   */
  maxLength?: number
  /**
   * @default 0.005
   */
  size?: number
  /**
   * @default PointerRayMaterial
   */
  materialClass?: { new (): MeshBasicMaterial | MeshBasicNodeMaterial }
}

/**
 * WebGPURenderer 向けに TSL で先端フェードを表現するレイ用マテリアル
 */
export class PointerRayMaterial extends MeshBasicNodeMaterial {
  constructor() {
    super({ transparent: true, toneMapped: false })
    this.opacityNode = materialOpacity.mul(positionLocal.z.add(0.5))
  }
}

export function updatePointerRayModel(
  mesh: Mesh,
  material: MeshBasicMaterial | MeshBasicNodeMaterial,
  pointer: Pointer,
  options: PointerRayModelOptions,
) {
  const intersection = pointer.getIntersection()
  if (!pointer.getEnabled() || intersection == null) {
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

  const length = Math.min(options.maxLength ?? 1, intersection.distance)
  mesh.position.z = -length / 2
  const size = options.size ?? 0.005
  mesh.scale.set(size, size, length)
  mesh.updateMatrix()
}
