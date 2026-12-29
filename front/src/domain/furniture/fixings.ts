import type { HingeEdge, FurniturePart, PartFastener } from '@/types'
import { ownDirection, toFurniture, toOwnFrame } from '@/engine/rotation'

/** Where a fastener put by hand sits on its part, in the coordinates of the furniture and back. */

const AXIS: Record<HingeEdge, readonly [axis: 0 | 1 | 2, side: 1 | -1]> = {
  left: [0, -1],
  right: [0, 1],
  bottom: [1, -1],
  top: [1, 1],
  back: [2, -1],
  front: [2, 1],
}
const POSITION = ['x_mm', 'y_mm', 'z_mm'] as const
const SIZE = ['width_mm', 'height_mm', 'depth_mm'] as const

type Triple = [number, number, number]

/** The axes `u_mm` and `v_mm` run along on this face. */
export function faceAxes(face: HingeEdge): [u: 0 | 1 | 2, v: 0 | 1 | 2] {
  const [axis] = AXIS[face]
  return ([0, 1, 2] as const).filter(a => a !== axis) as [0 | 1 | 2, 0 | 1 | 2]
}

export function faceName(axis: number, side: number): HingeEdge {
  return (Object.keys(AXIS) as HingeEdge[]).find(face => AXIS[face][0] === axis && AXIS[face][1] === Math.sign(side))!
}

/** The head of the fastener on the part's face, in furniture millimetres. */
export function fastenerPoint(part: FurniturePart, fastener: Pick<PartFastener, 'face' | 'u_mm' | 'v_mm'>): Triple {
  const [axis, side] = AXIS[fastener.face]
  const [u, v] = faceAxes(fastener.face)
  const point: Triple = [part.x_mm, part.y_mm, part.z_mm]
  point[u] += fastener.u_mm
  point[v] += fastener.v_mm
  if (side === 1)
    point[axis] += part[SIZE[axis]]

  return toFurniture(part, point)
}

/** Which way a fastener on this face of the part is driven. */
export function fastenerDirection(part: FurniturePart, face: HingeEdge): Triple {
  const [axis, side] = AXIS[face]

  return ownDirection(part, axis, -side as 1 | -1)
}

/** The position on this face of a point in furniture millimetres, kept on the part. */
export function onFace(part: FurniturePart, face: HingeEdge, point: readonly number[]): { u_mm: number, v_mm: number } {
  const own = toOwnFrame(part, point as Triple)
  const [u, v] = faceAxes(face).map(a => round(clamp(own[a]! - part[POSITION[a]], part[SIZE[a]]))) as [number, number]

  return { u_mm: u, v_mm: v }
}

/**
 * The part's fasteners after its size changed: each keeps its distance to the
 * nearer end, and one in the middle stays in the middle.
 */
export function refitted(before: FurniturePart, after: FurniturePart): FurniturePart {
  if (!before.fasteners?.length)
    return after

  const refit = (value: number, axis: 0 | 1 | 2) => {
    const [old, size] = [before[SIZE[axis]], after[SIZE[axis]]]
    if (Math.abs(value - old / 2) < 0.6)
      return round(value + (size - old) / 2)
    return round(clamp(value > old / 2 ? size - (old - value) : value, size))
  }

  return {
    ...after,
    fasteners: before.fasteners.map((f) => {
      const [u, v] = faceAxes(f.face)
      return { ...f, u_mm: refit(f.u_mm, u), v_mm: refit(f.v_mm, v) }
    }),
  }
}

/** The fasteners after the part (not tilted) turned about its centre into `after`; `matrix` is a row-major quarter rotation. */
export function turnedFasteners(before: FurniturePart, after: FurniturePart, matrix: readonly number[]): PartFastener[] {
  const turn = (v: Triple) => [0, 1, 2].map(row => [0, 1, 2].reduce((sum, col) => sum + Math.round(matrix[row * 3 + col] ?? 0) * v[col]!, 0)) as Triple
  const centre = (part: FurniturePart) => [0, 1, 2].map(a => part[POSITION[a]!] + part[SIZE[a]!] / 2) as Triple
  const [from, to] = [centre(before), centre(after)]

  return (before.fasteners ?? []).map((f) => {
    const point = turn(fastenerPoint(before, f).map((value, a) => value - from[a]!) as Triple).map((value, a) => value + to[a]!)
    const out = turn(fastenerDirection(before, f.face)).map(value => -value)
    const axis = out.findIndex(value => value !== 0)
    const face = faceName(axis, out[axis]!)

    return { ...f, face, ...onFace(after, face, point) }
  })
}

function clamp(value: number, max: number): number {
  return Math.min(Math.max(value, 0), max)
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
