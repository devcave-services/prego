import type { FurniturePart, PartCut } from '@/types'
import type { Axis, Box, Check, Vec3 } from './types'
import { edgeAxis } from './doors'
import { AXES, center, extent, ownBox } from './geometry'
import { isTilted, matrixOf, turn } from './rotation'
import { LIMITS } from './rules'

/** The part lies where `normal · p ≤ offset`. */
export interface Plane {
  normal: Vec3
  offset: number
}

export interface Face {
  plane: Plane
  /** Corners in order, counterclockwise seen from outside. */
  corners: Vec3[]
}

const EPSILON = 1e-6

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const along = (p: Vec3, d: Vec3, t: number): Vec3 => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t]

/** Which way each side of the part faces, and which of its neighbours stays long. */
function sides(cut: PartCut) {
  return { end: edgeAxis(cut.end), long: edgeAxis(cut.long_side) }
}

/** How far the saw goes into the part, along the axis of the side it cuts, if the part were long enough. */
export function wantedDepth(box: Box, cut: PartCut): number {
  return Math.tan((cut.angle_deg * Math.PI) / 180) * extent(box, sides(cut).long.axis)
}

/** The steepest angle that still fits on this end, in degrees. */
export function steepestAngle(box: Box, cut: Pick<PartCut, 'end' | 'long_side'>): number {
  const { end, long } = sides({ ...cut, angle_deg: 0 })
  return Math.min(LIMITS.cut_max_deg, (Math.atan2(extent(box, end.axis), extent(box, long.axis)) * 180) / Math.PI)
}

/**
 * What the saw takes off, along the part. A part shortened after its ends were
 * cut may not have room for the angle any more: the cuts then share what there is.
 */
export function cutDepth(box: Box, cuts: PartCut[], cut: PartCut): number {
  const { end, long } = sides(cut)
  const length = extent(box, end.axis)
  const wanted = wantedDepth(box, cut)
  const opposite = cuts.find(c => c !== cut && edgeAxis(c.end).axis === end.axis && c.end !== cut.end)
  // Two parallel cuts (a brace) never cross; any other pair would...
  const parallel = opposite && edgeAxis(opposite.long_side).axis === long.axis && opposite.long_side !== cut.long_side
  if (!opposite || parallel)
    return Math.min(wanted, length)

  const total = wanted + wantedDepth(box, opposite)
  return total < length ? wanted : (wanted / total) * length * 0.999
}

/**
 * The real shape of a part where it stands: its box minus what its angled cuts
 * take off, tilted. Always convex, so contacts, overlaps and screws can be
 * worked out exactly.
 */
export class PartSolid {
  readonly faces: Face[]
  readonly cut: boolean
  /** Before it's tilted: the frame of the cuts. */
  private readonly own: Box

  constructor(part: FurniturePart) {
    const cuts = part.cuts ?? []
    this.own = ownBox(part)
    this.cut = cuts.length > 0
    const faces = cuts.reduce((faces, cut) => clip(faces, this.planeOf(cuts, cut), true), boxFaces(this.own))
    this.faces = isTilted(part) ? turnedFaces(faces, part, center(this.own)) : faces
  }

  /** The box around it in the furniture. */
  get box(): Box {
    return boundsOf(this.faces.flatMap(f => f.corners))
  }

  /** Volume over the volume of the box. */
  get fraction(): number {
    if (!this.cut)
      return 1

    const origin = this.own.min
    const volume = this.faces.reduce((sum, { corners }) => {
      for (let i = 1; i < corners.length - 1; i++) {
        const [a, b, c] = [corners[0]!, corners[i]!, corners[i + 1]!].map(p => along(p, origin, -1)) as [Vec3, Vec3, Vec3]
        sum += dot(a, cross(b, c)) / 6
      }
      return sum
    }, 0)

    return volume / Math.max(EPSILON, extent(this.own, 0) * extent(this.own, 1) * extent(this.own, 2))
  }

  /** The stretch of the line `from + t · direction` inside the part. */
  crossing(from: Vec3, direction: Vec3): [enter: number, leave: number] | null {
    let enter = -Infinity
    let leave = Infinity
    for (const { plane } of this.faces) {
      const speed = dot(plane.normal, direction)
      const room = plane.offset - dot(plane.normal, from)
      if (Math.abs(speed) < EPSILON) {
        if (room < 0)
          return null
      }
      else if (speed > 0) {
        leave = Math.min(leave, room / speed)
      }
      else {
        enter = Math.max(enter, room / speed)
      }
    }

    return leave > enter ? [enter, leave] : null
  }

  /** Size along each axis of what the two parts share, ignoring faces that go `tolerance` into each other; null when apart. */
  overlap(other: PartSolid, tolerance: number): Vec3 | null {
    let faces = this.faces
    for (const { plane } of other.faces) {
      faces = clip(faces, { ...plane, offset: plane.offset - tolerance }, true)
      if (!faces.length)
        return null
    }

    const { min, max } = boundsOf(faces.flatMap(f => f.corners))
    const size = AXES.map(a => max[a] - min[a]) as Vec3

    return size.every(s => s > 0.05) ? size.map(s => s + tolerance) as Vec3 : null
  }

  /** The area where a face of each lies flat against the other, with the normal pointing into `other`. */
  touching(other: PartSolid, tolerance: number): { normal: Vec3, corners: Vec3[] } | null {
    let best: { normal: Vec3, corners: Vec3[], area: number } | null = null

    for (const face of this.faces) {
      for (const facing of other.faces) {
        if (dot(face.plane.normal, facing.plane.normal) > -0.9998)
          continue

        let corners = face.corners
        for (const side of other.faces) {
          if (side !== facing)
            corners = clipPolygon(corners, side.plane)
        }
        // Measured on the corners: far from the origin, a hair of an angle would throw the planes' offsets off...
        const apart = corners.some(p => Math.abs(dot(facing.plane.normal, p) - facing.plane.offset) > tolerance)
        const area = areaOf(corners)
        if (corners.length >= 3 && !apart && (!best || area > best.area))
          best = { normal: face.plane.normal, corners, area }
      }
    }

    return best && best.area >= 4 ? best : null
  }

  private planeOf(cuts: PartCut[], cut: PartCut): Plane {
    const { end, long } = sides(cut)
    const depth = cutDepth(this.own, cuts, cut)
    const across = extent(this.own, long.axis)
    const length = Math.hypot(across, depth) || 1
    const normal: Vec3 = [0, 0, 0]
    normal[end.axis] = (end.side * across) / length
    normal[long.axis] = (-long.side * depth) / length
    const at = (axis: Axis, side: 1 | -1) => (side === 1 ? this.own.max : this.own.min)[axis]

    return { normal, offset: normal[end.axis] * at(end.axis, end.side) + normal[long.axis] * at(long.axis, long.side) }
  }
}

export function boundsOf(points: Vec3[]): Box {
  return {
    min: AXES.map(a => Math.min(...points.map(p => p[a]))) as Vec3,
    max: AXES.map(a => Math.max(...points.map(p => p[a]))) as Vec3,
  }
}

function turnedFaces(faces: Face[], part: FurniturePart, pivot: Vec3): Face[] {
  const matrix = matrixOf(part.rotation)

  return faces.map(({ plane, corners }) => {
    const normal = turn(matrix, plane.normal)
    const turned = corners.map(p => along(pivot, turn(matrix, along(p, pivot, -1)), 1))
    return { plane: { normal, offset: dot(normal, turned[0]!) }, corners: turned }
  })
}

function boxFaces(box: Box): Face[] {
  return AXES.flatMap((axis) => {
    const [u, v] = [((axis + 1) % 3) as Axis, ((axis + 2) % 3) as Axis]
    return ([1, -1] as const).map((side) => {
      const normal: Vec3 = [0, 0, 0]
      normal[axis] = side
      const level = side === 1 ? box.max[axis] : box.min[axis]
      const corners = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([i, j]) => {
        const p: Vec3 = [0, 0, 0]
        p[axis] = level
        p[u] = i ? box.max[u] : box.min[u]
        p[v] = j ? box.max[v] : box.min[v]
        return p
      })
      return { plane: { normal, offset: side * level }, corners: side === 1 ? corners : corners.reverse() }
    })
  })
}

/** Keeps what is behind the plane; `cap` closes the opening with a new face. */
function clip(faces: Face[], plane: Plane, cap: boolean): Face[] {
  const kept: Face[] = []
  const rim: Vec3[] = []
  for (const face of faces) {
    const corners = clipPolygon(face.corners, plane)
    if (corners.length >= 3 && areaOf(corners) > EPSILON)
      kept.push({ plane: face.plane, corners })
    rim.push(...corners.filter(p => Math.abs(dot(plane.normal, p) - plane.offset) < 1e-4))
  }

  if (cap && kept.length) {
    const corners = around(rim, plane.normal)
    const flush = kept.some(f => dot(f.plane.normal, plane.normal) > 1 - 1e-9 && Math.abs(f.plane.offset - plane.offset) < 1e-4)
    if (corners.length >= 3 && areaOf(corners) > EPSILON && !flush)
      kept.push({ plane, corners })
  }

  return kept.length >= 4 ? kept : []
}

function clipPolygon(corners: Vec3[], { normal, offset }: Plane): Vec3[] {
  const result: Vec3[] = []
  corners.forEach((from, i) => {
    const to = corners[(i + 1) % corners.length]!
    const [a, b] = [dot(normal, from) - offset, dot(normal, to) - offset]
    if (a <= EPSILON)
      result.push(from)
    if ((a < -EPSILON && b > EPSILON) || (a > EPSILON && b < -EPSILON))
      result.push(along(from, along(to, from, -1), a / (a - b)))
  })

  return result
}

/** The distinct points, in order around their middle, counterclockwise about `normal`. */
function around(points: Vec3[], normal: Vec3): Vec3[] {
  const distinct = points.filter((p, i) => points.findIndex(q => Math.hypot(...along(p, q, -1)) < 1e-3) === i)
  if (distinct.length < 3)
    return []

  const middle = distinct.reduce<Vec3>((sum, p) => along(sum, p, 1 / distinct.length), [0, 0, 0])
  const u = along(distinct[0]!, middle, -1)
  const v = cross(normal, u)
  const angle = (p: Vec3) => Math.atan2(dot(along(p, middle, -1), v) / Math.hypot(...v), dot(along(p, middle, -1), u) / Math.hypot(...u))

  return distinct.sort((p, q) => angle(p) - angle(q))
}

function areaOf(corners: Vec3[]): number {
  let sum: Vec3 = [0, 0, 0]
  for (let i = 1; i < corners.length - 1; i++)
    sum = along(sum, cross(along(corners[i]!, corners[0]!, -1), along(corners[i + 1]!, corners[0]!, -1)), 0.5)

  return Math.hypot(...sum)
}

/** Cuts that don't fit on their part any more, e.g. after it was shortened. */
export function checkCuts(parts: FurniturePart[]): Check[] {
  return parts.flatMap((part) => {
    const box = ownBox(part)
    const cuts = part.cuts ?? []
    if (cuts.every(cut => cutDepth(box, cuts, cut) >= wantedDepth(box, cut) - 0.5))
      return []

    return [{
      id: `cut:${part.uid}`,
      level: 'warning' as const,
      code: 'cut' as const,
      title: 'Corte não cabe na peça',
      message: `"${part.name}" é curta demais para os cortes em ângulo que tem.`,
      hint: 'Aumente a peça ou diminua o ângulo do corte.',
      part_uids: [part.uid],
    }]
  })
}
