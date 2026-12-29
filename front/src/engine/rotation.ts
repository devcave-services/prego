import type { FurniturePart, PartRotation } from '@/types'
import type { Vec3 } from './types'

/** A 3 × 3 rotation, row-major. */
export type Matrix = readonly number[]

export const NO_ROTATION: PartRotation = { x_deg: 0, y_deg: 0, z_deg: 0 }

/** Angles are kept to a hundredth of a degree: 0.2 mm at the end of a 2 m bar. */
const roundAngle = (deg: number) => Math.round(deg * 100) / 100 || 0

/**
 * Whether the part stands at an angle that isn't a quarter turn. Quarter turns
 * are never kept as an angle: they swap the part's sizes (`settled`).
 */
export function isTilted(part: { rotation?: PartRotation }): boolean {
  const { x_deg, y_deg, z_deg } = part.rotation ?? NO_ROTATION
  return x_deg !== 0 || y_deg !== 0 || z_deg !== 0
}

/** The part before it was turned: the frame its sizes, cuts, edges and fasteners are given in. */
export function untilted<T extends FurniturePart>(part: T): T {
  return isTilted(part) ? { ...part, rotation: NO_ROTATION } : part
}

/** Turned about X, then Y, then Z (the furniture's axes). */
export function matrixOf(rotation: PartRotation = NO_ROTATION): Matrix {
  const [[sx, cx], [sy, cy], [sz, cz]] = [rotation.x_deg, rotation.y_deg, rotation.z_deg]
    .map(deg => [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)]) as [[number, number], [number, number], [number, number]]

  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx,
  ]
}

/** The angles that give this matrix. */
export function anglesOf(matrix: Matrix): PartRotation {
  const deg = (rad: number) => roundAngle((rad * 180) / Math.PI)
  const sine = Math.min(1, Math.max(-1, -matrix[6]!))
  // Straight up or down, X and Z turn about the same line: Z takes it all...
  if (Math.abs(sine) > 1 - 1e-9)
    return { x_deg: 0, y_deg: deg(Math.asin(sine)), z_deg: deg(Math.atan2(-matrix[1]!, matrix[4]!)) }

  return {
    x_deg: deg(Math.atan2(matrix[7]!, matrix[8]!)),
    y_deg: deg(Math.asin(sine)),
    z_deg: deg(Math.atan2(matrix[3]!, matrix[0]!)),
  }
}

/** `a` after `b`. */
export function compose(a: Matrix, b: Matrix): Matrix {
  return [0, 1, 2].flatMap(row => [0, 1, 2].map(col => [0, 1, 2].reduce((sum, k) => sum + a[row * 3 + k]! * b[k * 3 + col]!, 0)))
}

/** The rotation back. */
export function inverse(m: Matrix): Matrix {
  return [0, 1, 2].flatMap(row => [0, 1, 2].map(col => m[col * 3 + row]!))
}

export function turn(m: Matrix, [x, y, z]: readonly [number, number, number]): Vec3 {
  return [0, 3, 6].map(row => m[row]! * x + m[row + 1]! * y + m[row + 2]! * z) as Vec3
}

/** `deg` degrees about one of the furniture's axes. */
export function aboutAxis(axis: 0 | 1 | 2, deg: number): Matrix {
  return matrixOf({ ...NO_ROTATION, [(['x_deg', 'y_deg', 'z_deg'] as const)[axis]]: deg })
}

/** The same rotation as a unit quaternion `[x, y, z, w]`. */
export function quaternionOf(rotation: PartRotation = NO_ROTATION): [number, number, number, number] {
  const [[sx, cx], [sy, cy], [sz, cz]] = [rotation.x_deg, rotation.y_deg, rotation.z_deg]
    .map(deg => [Math.sin((deg * Math.PI) / 360), Math.cos((deg * Math.PI) / 360)]) as [[number, number], [number, number], [number, number]]

  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  ]
}

/** The middle of the part, which it turns about. */
export function middleOf(part: FurniturePart): Vec3 {
  return [part.x_mm + part.width_mm / 2, part.y_mm + part.height_mm / 2, part.z_mm + part.depth_mm / 2]
}

/** From the part's own frame to where that point stands in the furniture. */
export function toFurniture(part: FurniturePart, point: Vec3): Vec3 {
  return isTilted(part) ? about(middleOf(part), matrixOf(part.rotation), point) : point
}

/** From the furniture to the part's own frame. */
export function toOwnFrame(part: FurniturePart, point: Vec3): Vec3 {
  return isTilted(part) ? about(middleOf(part), inverse(matrixOf(part.rotation)), point) : point
}

/** Which way one of the part's own axes looks in the furniture. */
export function ownDirection(part: FurniturePart, axis: 0 | 1 | 2, side: 1 | -1 = 1): Vec3 {
  const direction: Vec3 = [0, 0, 0]
  direction[axis] = side

  return isTilted(part) ? turn(matrixOf(part.rotation), direction) : direction
}

function about(pivot: Vec3, matrix: Matrix, point: Vec3): Vec3 {
  const turned = turn(matrix, point.map((value, a) => value - pivot[a]!) as Vec3)
  return turned.map((value, a) => value + pivot[a]!) as Vec3
}
