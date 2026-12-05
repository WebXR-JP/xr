import { AllowedPointerEvents, AllowedPointerEventsType, PointerOptions, Pointer } from '@pmndrs/pointer-events'
import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  ColorRepresentation,
  DoubleSide,
  Euler,
  Mesh,
  Object3D,
  QuadraticBezierCurve3,
  Quaternion,
  Vector3,
  Vector3Tuple,
} from 'three'
import { clamp } from 'three/src/math/MathUtils.js'
import { attribute, materialOpacity, normalLocal, positionLocal, step, uniform } from 'three/tsl'
import { MeshBasicNodeMaterial } from 'three/webgpu'

/**
 * marks its children as teleportable
 */
export function makeTeleportTarget(
  root: Object3D,
  camera: Camera | (() => Camera),
  onTeleport: (pointer: Vector3, event: PointerEvent) => void,
) {
  root.traverse((object) => (object.userData.teleportTarget = true))
  const listener = (e: {}) => {
    if ('point' in e && e.point instanceof Vector3) {
      const c = typeof camera === 'function' ? camera() : camera
      const point = new Vector3().setFromMatrixPosition(c.matrix).negate().setComponent(1, 0).add(e.point)
      onTeleport(point, e as any)
    }
  }
  root.addEventListener('pointerup', listener)
  return () => {
    root.traverse((object) => (object.userData.teleportTarget = false))
    root.removeEventListener('pointerup', listener)
  }
}

const eulerHelper = new Euler(0, 0, 0, 'YXZ')
const quaternionHelper = new Quaternion()

/**
 * @param space
 * @param rayGroup must be placed directly into the scene
 */
export function syncTeleportPointerRayGroup(space: Object3D, rayGroup: Object3D, deltaTimeMs: number) {
  space.updateWorldMatrix(true, false)
  space.matrixWorld.decompose(rayGroup.position, quaternionHelper, rayGroup.scale)
  eulerHelper.setFromQuaternion(quaternionHelper)
  eulerHelper.z = 0
  eulerHelper.x = clamp(eulerHelper.x - (10 * Math.PI) / 180, -Math.PI / 2, (1.1 * Math.PI) / 4)
  quaternionHelper.setFromEuler(eulerHelper)
  rayGroup.quaternion.slerp(quaternionHelper, deltaTimeMs / 100)
}

/**
 * check if the object is marked as teleportable
 */
export function isTeleportTarget(object: Object3D): boolean {
  return object.userData.teleportTarget === true
}

export function buildTeleportTargetFilter(options: PointerOptions = {}) {
  return (
    object: Object3D,
    pointerEvents: AllowedPointerEvents,
    pointerEventsType: AllowedPointerEventsType,
    pointerEventsOrder: number,
  ) => {
    if (!isTeleportTarget(object)) {
      return false
    }
    if (options.filter != null && !options.filter(object, pointerEvents, pointerEventsType, pointerEventsOrder)) {
      return false
    }
    return true
  }
}

export function createTeleportRayLine() {
  const curve = new QuadraticBezierCurve3(new Vector3(0, 0, 0), new Vector3(0, 0, -8), new Vector3(0, -20, -15))
  return curve.getPoints(20)
}

export type TeleportPointerRayModelOptions = {
  /**
   * @default white
   */
  color?: ColorRepresentation | Vector3Tuple | ((pointer: Pointer) => ColorRepresentation | Vector3Tuple)
  /**
   * @default 0.4
   */
  opacity?: number | ((pointer: Pointer) => number)
  /**
   * @default 0.01
   */
  size?: number
}

const TUBE_RADIAL_SEGMENTS = 6

/**
 * テレポートレイを TSL ベースで太さ制御・先端クリップ付きで描画するノードマテリアル。
 *
 * `meshline` (GLSL ShaderMaterial) は WebGPURenderer 非対応、また `Line2NodeMaterial` は透過時に
 * `viewportOpaqueMipTexture()` を要求するため、チューブ状ジオメトリ + `MeshBasicNodeMaterial` を採用している。
 */
export class TeleportPointerRayMaterial extends MeshBasicNodeMaterial {
  readonly radiusUniform = uniform(0.005)
  readonly visibilityUniform = uniform(1)

  constructor() {
    super({ transparent: true, toneMapped: false, side: DoubleSide })
    this.positionNode = positionLocal.add(normalLocal.mul(this.radiusUniform))
    this.opacityNode = materialOpacity.mul(step(attribute('progress', 'float'), this.visibilityUniform))
  }
}

function createTeleportRayGeometry(points: Array<Vector3>): BufferGeometry {
  const geometry = new BufferGeometry()
  if (points.length < 2) {
    return geometry
  }

  const pointCount = points.length
  const vertexCount = pointCount * TUBE_RADIAL_SEGMENTS
  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const progresses = new Float32Array(vertexCount)
  const indices: Array<number> = []

  const tangent = new Vector3()
  const binormal = new Vector3()
  const normal = new Vector3()
  const ringNormal = new Vector3()

  // 平行移動フレームで各点間のねじれを抑えながら法線リングを構築する
  for (let i = 0; i < pointCount; i++) {
    if (i === 0) {
      tangent.subVectors(points[1], points[0])
    } else if (i === pointCount - 1) {
      tangent.subVectors(points[i], points[i - 1])
    } else {
      tangent.subVectors(points[i + 1], points[i - 1])
    }
    if (tangent.lengthSq() === 0) {
      tangent.set(0, 0, -1)
    } else {
      tangent.normalize()
    }

    if (i === 0) {
      const reference = Math.abs(tangent.y) < 0.99 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)
      normal.crossVectors(reference, tangent).normalize()
    } else {
      normal.addScaledVector(tangent, -normal.dot(tangent))
      if (normal.lengthSq() < 1e-6) {
        const reference = Math.abs(tangent.y) < 0.99 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)
        normal.crossVectors(reference, tangent)
      }
      normal.normalize()
    }
    binormal.crossVectors(tangent, normal).normalize()

    const progress = i / (pointCount - 1)
    const center = points[i]
    for (let j = 0; j < TUBE_RADIAL_SEGMENTS; j++) {
      const angle = (j / TUBE_RADIAL_SEGMENTS) * Math.PI * 2
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      ringNormal.set(
        normal.x * cos + binormal.x * sin,
        normal.y * cos + binormal.y * sin,
        normal.z * cos + binormal.z * sin,
      )

      const vertexIndex = i * TUBE_RADIAL_SEGMENTS + j
      positions[vertexIndex * 3] = center.x
      positions[vertexIndex * 3 + 1] = center.y
      positions[vertexIndex * 3 + 2] = center.z
      normals[vertexIndex * 3] = ringNormal.x
      normals[vertexIndex * 3 + 1] = ringNormal.y
      normals[vertexIndex * 3 + 2] = ringNormal.z
      progresses[vertexIndex] = progress
    }
  }

  for (let i = 0; i < pointCount - 1; i++) {
    const rowA = i * TUBE_RADIAL_SEGMENTS
    const rowB = (i + 1) * TUBE_RADIAL_SEGMENTS
    for (let j = 0; j < TUBE_RADIAL_SEGMENTS; j++) {
      const nextJ = (j + 1) % TUBE_RADIAL_SEGMENTS
      indices.push(rowA + j, rowB + j, rowB + nextJ)
      indices.push(rowA + j, rowB + nextJ, rowA + nextJ)
    }
  }

  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setAttribute('progress', new BufferAttribute(progresses, 1))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

export class TeleportPointerRayModel extends Mesh<BufferGeometry, TeleportPointerRayMaterial> {
  private lineLengths: Array<number>

  public options: TeleportPointerRayModelOptions = {}

  constructor(points: Array<Vector3>) {
    const geometry = createTeleportRayGeometry(points)
    const material = new TeleportPointerRayMaterial()
    super(geometry, material)
    this.lineLengths = points.slice(0, -1).map((p, i) => p.distanceTo(points[i + 1]))
  }

  update(pointer: Pointer): void {
    const enabled = pointer.getEnabled()
    const intersection = pointer.getIntersection()
    if (!enabled || pointer.getButtonsDown().size === 0 || intersection == null) {
      this.visible = false
      return
    }
    this.visible = true

    const { color = 'white', opacity = 0.4, size = 0.01 } = this.options
    this.material.radiusUniform.value = size * 0.5
    this.material.opacity = typeof opacity === 'function' ? opacity(pointer) : opacity
    const resolvedColor = typeof color === 'function' ? color(pointer) : color
    if (Array.isArray(resolvedColor)) {
      this.material.color.set(...resolvedColor)
    } else {
      this.material.color.set(resolvedColor)
    }

    if (intersection.details.type !== 'lines' || this.lineLengths.length === 0) {
      this.material.visibilityUniform.value = 1
      return
    }
    const { distanceOnLine, lineIndex } = intersection.details
    const lineLength = this.lineLengths[lineIndex]
    const segmentFraction = lineLength > 0 ? distanceOnLine / lineLength : 0
    this.material.visibilityUniform.value = (lineIndex + segmentFraction) / this.lineLengths.length
  }
}
