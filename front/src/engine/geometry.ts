import type { FurniturePart } from '@/types'
import type { Axis, Box, Vec3 } from './types'
import { isTilted } from './rotation'
import { RULES } from './rules'
import { boundsOf, PartSolid } from './solid'

/** Faces closer than this are considered touching (mm). */
export const CONTACT_TOLERANCE_MM = RULES.contact_tolerance_mm
/** Touching faces must overlap at least this much to form a joint (mm). */
const MIN_OVERLAP_MM = 2

export const AXES: readonly Axis[] = [0, 1, 2]
export const AXIS_NAMES = ['X', 'Y', 'Z'] as const

/** The box around the part where it stands in the furniture. */
export function partBox(part: FurniturePart): Box {
  return isTilted(part) ? new PartSolid(part).box : ownBox(part)
}

/** The part's own box, before it's tilted: what its sizes, cuts and edges refer to. */
export function ownBox(part: FurniturePart): Box {
  return {
    min: [part.x_mm, part.y_mm, part.z_mm],
    max: [part.x_mm + part.width_mm, part.y_mm + part.height_mm, part.z_mm + part.depth_mm],
  }
}

export function extent(box: Box, axis: Axis): number {
  return box.max[axis] - box.min[axis]
}

export function center(box: Box): Vec3 {
  return [0, 1, 2].map(a => (box.min[a]! + box.max[a]!) / 2) as Vec3
}

export function volume(box: Box): number {
  return extent(box, 0) * extent(box, 1) * extent(box, 2)
}

/** Axis of the smallest dimension: the panel's thickness. */
export function thicknessAxis(box: Box): Axis {
  return AXES.reduce((best, axis) => (extent(box, axis) < extent(box, best) ? axis : best), 0 as Axis)
}

/** The axis a panel's face looks along; null for a tilted one, which faces none of them. */
export function facingAxis(part: FurniturePart): Axis | null {
  return isTilted(part) ? null : thicknessAxis(ownBox(part))
}

export function thickness(box: Box): number {
  return extent(box, thicknessAxis(box))
}

/** The two axes perpendicular to `axis`. */
export function planeAxes(axis: Axis): [Axis, Axis] {
  return AXES.filter(a => a !== axis) as [Axis, Axis]
}

export function union(boxes: Box[]): Box | null {
  if (!boxes.length)
    return null

  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]

  for (const box of boxes) {
    for (const a of AXES) {
      min[a] = Math.min(min[a], box.min[a])
      max[a] = Math.max(max[a], box.max[a])
    }
  }

  return { min, max }
}

export function overlapOn(a: Box, b: Box, axis: Axis): number {
  return Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis])
}

/** Two parts touching face to face (or face to edge) across a plane perpendicular to `axis`. */
export interface Contact {
  a: FurniturePart
  b: FurniturePart
  axis: Axis
  /** +1 when `b` lies on the positive side of `a` along `axis`. */
  side: 1 | -1
  /** Shared rectangle; `min[axis] === max[axis]` is the contact plane. */
  patch: Box
  /**
   * The exact face they share, with the normal pointing into `b`, where it doesn't line up with the axes: both are cut
   * at an angle there, or one of them is tilted.
   */
  miter?: { normal: Vec3, corners: Vec3[] }
}

export interface Collision {
  a: FurniturePart
  b: FurniturePart
  overlap: Vec3
}

/** All-pairs contact and collision search; a few hundred parts take well under a millisecond. */
export function findContacts(parts: FurniturePart[]): { contacts: Contact[], collisions: Collision[] } {
  const boxes = parts.map(partBox)
  const contacts: Contact[] = []
  const collisions: Collision[] = []
  const solids = parts.map(p => (p.cuts?.length || isTilted(p) ? new PartSolid(p) : null))

  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const A = boxes[i]!
      const B = boxes[j]!
      const overlap = AXES.map(axis => overlapOn(A, B, axis)) as Vec3

      // Tilted parts and angled cuts don't fill their boxes: those pairs are worked out on the real shapes...
      if (solids[i] || solids[j]) {
        if (overlap.some(o => o < -CONTACT_TOLERANCE_MM))
          continue
        const shapes = [solids[i] ?? new PartSolid(parts[i]!), solids[j] ?? new PartSolid(parts[j]!)] as const
        const shared = shapes[0].overlap(shapes[1], CONTACT_TOLERANCE_MM)
        const contact = shared ? null : solidContact(parts[i]!, parts[j]!, ...shapes)
        if (shared)
          collisions.push({ a: parts[i]!, b: parts[j]!, overlap: shared })
        else if (contact)
          contacts.push(contact)
        continue
      }

      if (overlap.every(o => o > CONTACT_TOLERANCE_MM)) {
        collisions.push({ a: parts[i]!, b: parts[j]!, overlap })
        continue
      }

      const touching = AXES.filter(axis => Math.abs(overlap[axis]) <= CONTACT_TOLERANCE_MM)
      if (touching.length !== 1)
        continue

      const axis = touching[0]!
      const [u, v] = planeAxes(axis)
      if (overlap[u] < MIN_OVERLAP_MM || overlap[v] < MIN_OVERLAP_MM)
        continue

      const side = Math.abs(A.max[axis] - B.min[axis]) <= CONTACT_TOLERANCE_MM ? 1 : -1
      const plane = side === 1 ? (A.max[axis] + B.min[axis]) / 2 : (A.min[axis] + B.max[axis]) / 2
      const patch: Box = { min: [0, 0, 0], max: [0, 0, 0] }

      patch.min[axis] = plane
      patch.max[axis] = plane
      for (const a of [u, v]) {
        patch.min[a] = Math.max(A.min[a], B.min[a])
        patch.max[a] = Math.min(A.max[a], B.max[a])
      }

      contacts.push({ a: parts[i]!, b: parts[j]!, axis, side, patch })
    }
  }

  return { contacts, collisions }
}

function solidContact(a: FurniturePart, b: FurniturePart, A: PartSolid, B: PartSolid): Contact | null {
  const touching = A.touching(B, CONTACT_TOLERANCE_MM)
  if (!touching)
    return null

  const { normal, corners } = touching
  // On a 45° corner the sideways axis wins: that's how the part at the top is held by the upright...
  const axis = ([0, 2, 1] as Axis[]).reduce((best, a) => (Math.abs(normal[a]) > Math.abs(normal[best]) + 0.01 ? a : best), 0 as Axis)
  const patch = boundsOf(corners)
  if (planeAxes(axis).some(a => extent(patch, a) < MIN_OVERLAP_MM))
    return null

  const slanted = Math.abs(normal[axis]) < 0.9998 || isTilted(a) || isTilted(b)
  const plane = (patch.min[axis] + patch.max[axis]) / 2
  patch.min[axis] = plane
  patch.max[axis] = plane

  return { a, b, axis, side: normal[axis] > 0 ? 1 : -1, patch, ...(slanted ? { miter: { normal, corners } } : {}) }
}

/**
 * Offset that snaps a box being dragged along `axis` to the nearest face of
 * another box (or to the floor/wall/left planes at 0), within `threshold` mm.
 */
export function snapOffset(box: Box, others: Box[], axis: Axis, threshold = 10): number {
  const targets = [0, ...others.flatMap(o => [o.min[axis], o.max[axis]])]
  let best = 0
  let bestDistance = threshold + 1

  for (const edge of [box.min[axis], box.max[axis]]) {
    for (const target of targets) {
      const delta = target - edge
      if (Math.abs(delta) < bestDistance) {
        best = delta
        bestDistance = Math.abs(delta)
      }
    }
  }

  return bestDistance <= threshold ? best : 0
}

/** `count` positions spread between `start` and `end`, keeping `edge` mm from each end. */
export function spread(start: number, end: number, spacing: number, edge: number, min = 2): number[] {
  const length = end - start
  if (length <= 0)
    return []

  // Too short to keep the end distance and still space the fasteners apart...
  if (length - edge * 2 < 40) {
    return min >= 2 && length >= 60
      ? [start + length / 4, start + (length * 3) / 4]
      : [start + length / 2]
  }

  const count = Math.max(min, Math.ceil((length - edge * 2) / spacing) + 1)

  return spreadCount(start, end, count, edge)
}

/** Exactly `count` positions between `start` and `end`, keeping up to `edge` mm from each end. */
export function spreadCount(start: number, end: number, count: number, edge: number): number[] {
  const length = end - start
  if (count <= 0 || length <= 0)
    return []
  if (count === 1)
    return [start + length / 2]

  const margin = Math.min(edge, length / (count + 1))
  const step = (length - margin * 2) / (count - 1)

  return Array.from({ length: count }, (_, i) => start + margin + i * step)
}

export function point(axisValues: Partial<Record<Axis, number>>): Vec3 {
  return [axisValues[0] ?? 0, axisValues[1] ?? 0, axisValues[2] ?? 0]
}

/**
 * Groups of boxes that stand together: touching, or as close as a drawer is to
 * its slides or a door to its neighbour, except the pairs told to be `apart`.
 * Returns the indexes of each group.
 */
export function clusters(boxes: Box[], reach = 14, apart: (i: number, j: number) => boolean = () => false): number[][] {
  const group = boxes.map((_, i) => i)
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i]!)))

  boxes.forEach((a, i) => {
    for (let j = i + 1; j < boxes.length; j++) {
      if (AXES.every(axis => overlapOn(a, boxes[j]!, axis) >= -reach) && !apart(i, j))
        group[find(j)] = find(i)
    }
  })

  const byRoot = new Map<number, number[]>()
  boxes.forEach((_, i) => byRoot.set(find(i), [...(byRoot.get(find(i)) ?? []), i]))

  return [...byRoot.values()]
}
