import type { Matrix } from '@/engine/rotation'
import type { MaterialSpec } from '@/domain/material'
import type { Box, Vec3 } from '@/engine/types'
import type { FurniturePart, PartRotation } from '@/types'
import { turnedEdges } from '@/domain/production/EdgeBanding'
import { partBox, union } from '@/engine/geometry'
import { anglesOf, compose, inverse, isTilted, matrixOf, middleOf, NO_ROTATION, ownDirection, turn, untilted } from '@/engine/rotation'
import { refitted, turnedFasteners } from './fixings'

/** 0 = X (width), 1 = Y (height), 2 = Z (depth). */
export type PartAxis = 0 | 1 | 2

const SIZE = ['width_mm', 'height_mm', 'depth_mm'] as const
const POSITION = ['x_mm', 'y_mm', 'z_mm'] as const
const AXES: PartAxis[] = [0, 1, 2]

/** Smallest length a part can be stretched or shrunk to (mm). */
export const MIN_PART_SIZE_MM = 1

export function sizeOf(part: FurniturePart): [number, number, number] {
  return [part.width_mm, part.height_mm, part.depth_mm]
}

/** The part moved by this much, in the furniture. */
export function shifted(part: FurniturePart, [x, y, z]: readonly [number, number, number]): FurniturePart {
  return { ...part, x_mm: round(part.x_mm + x), y_mm: round(part.y_mm + y), z_mm: round(part.z_mm + z) }
}

/** The part with this size, keeping its centre. */
function resizedAboutCentre(part: FurniturePart, size: [number, number, number]): FurniturePart {
  const centre = middleOf(part)
  const next = { ...part }
  for (const a of AXES) {
    next[SIZE[a]] = round(size[a])
    next[POSITION[a]] = round(centre[a] - size[a] / 2)
  }

  return next
}

/** The parts lifted together until none is under the floor. */
export function aboveFloor(parts: FurniturePart[]): FurniturePart[] {
  const lift = -Math.min(0, ...parts.map(p => partBox(p).min[1]))
  // Rounded up, so a tilted corner doesn't stay a hair below...
  return lift > 1e-6 ? parts.map(part => ({ ...part, y_mm: round(part.y_mm + Math.ceil(lift * 10 - 1e-6) / 10) })) : parts
}

/** Every way of laying a box along the axes, starting with leaving it as it is. */
const QUARTERS: Matrix[] = (() => {
  const orders = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]]
  const all = orders.flatMap((order, k) => Array.from({ length: 8 }, (_, flips) => {
    const signs = [0, 1, 2].map(i => ((flips >> i) & 1 ? -1 : 1))
    // Mirrors aren't turns...
    return signs[0]! * signs[1]! * signs[2]! === (k < 3 ? 1 : -1)
      ? [order.flatMap((col, row) => [0, 1, 2].map(c => (c === col ? signs[row]! : 0)))]
      : []
  }).flat())

  return all
})()

/**
 * The part standing at this angle (row-major 3 × 3), about its centre. Quarter
 * turns swap its sizes, so a part only carries an angle for what they can't do.
 */
function posed(part: FurniturePart, matrix: Matrix): FurniturePart {
  const [best] = QUARTERS
    .map((quarter) => {
      const rotation = anglesOf(compose(matrix, inverse(quarter)))
      return { quarter, rotation, angles: Object.values(rotation).filter(deg => deg !== 0).length }
    })
    // The sort is stable: between equals, the sizes stay as they are...
    .sort((a, b) => a.angles - b.angles)

  return { ...swapped(untilted(part), best!.quarter), rotation: best!.angles ? best!.rotation : NO_ROTATION }
}

/** A part that isn't tilted, after a turn made of quarter turns: its sizes change places, and what's on it goes along. */
function swapped(part: FurniturePart, quarter: Matrix): FurniturePart {
  if (quarter === QUARTERS[0])
    return part

  const size = sizeOf(part)
  const turned = AXES.map(row => AXES.reduce<number>((sum, col) => sum + Math.abs(Math.round(quarter[row * 3 + col]!)) * size[col], 0)) as [number, number, number]

  return turnedExtras(part, resizedAboutCentre(part, turned), quarter)
}

/** Edge tape, angled cuts and fasteners turn with the part. */
function turnedExtras(before: FurniturePart, after: FurniturePart, matrix: Matrix): FurniturePart {
  return {
    ...after,
    banded_edges: turnedEdges(before.banded_edges, matrix),
    cuts: (before.cuts ?? []).map((cut) => {
      const [end, long_side] = turnedEdges([cut.end, cut.long_side], matrix)
      return { ...cut, end: end!, long_side: long_side! }
    }),
    fasteners: turnedFasteners(before, after, matrix),
  }
}

/** The part turned by any angle about its centre, and lifted if a corner would go under the floor. */
export function rotated(part: FurniturePart, matrix: Matrix): FurniturePart {
  return aboveFloor([posed(part, compose(matrix, matrixOf(part.rotation)))])[0]!
}

/** The part at exactly these angles, for typing them; `settled` tidies up once they're typed. */
export function tilted(part: FurniturePart, rotation: PartRotation): FurniturePart {
  return aboveFloor([{ ...part, rotation }])[0]!
}

/** The same part with any quarter turn in its angles made a swap of sizes. */
export function settled(part: FurniturePart): FurniturePart {
  return isTilted(part) ? posed(part, matrixOf(part.rotation)) : part
}

/**
 * Several parts turned as one block about the centre of the box around them, so
 * they keep their arrangement. The block is lifted if it would cross the floor.
 */
export function rotatedTogether(parts: FurniturePart[], matrix: Matrix): FurniturePart[] {
  const box = groupBox(parts)
  const pivot = AXES.map(a => (box.min[a] + box.max[a]) / 2) as Vec3

  return aboveFloor(parts.map((part) => {
    const next = posed(part, compose(matrix, matrixOf(part.rotation)))
    const [from, to] = [middleOf(next), turn(matrix, middleOf(part).map((value, a) => value - pivot[a]!) as Vec3)]

    return shifted(next, to.map((value, a) => pivot[a]! + value - from[a]!) as Vec3)
  }))
}

/**
 * The part turned so its longest side (a bar's length) or its shortest side (a
 * sheet's thickness) runs along `axis`, about its centre and no longer tilted.
 * The other two sizes keep their order.
 */
export function oriented(part: FurniturePart, axis: PartAxis, side: 'longest' | 'shortest'): FurniturePart {
  const flat = untilted(part)
  const size = sizeOf(flat)
  const current = featureAxis(flat, side)
  if (current === axis)
    return flat === part ? part : aboveFloor([flat])[0]!

  const feature = size[current]
  const rest = AXES.filter(a => a !== current).map(a => size[a])
  const next = [0, 0, 0] as [number, number, number]
  const matrix = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  const others = AXES.filter(a => a !== current)
  next[axis] = feature
  matrix[axis * 3 + current] = 1
  AXES.filter(a => a !== axis).forEach((a, i) => {
    next[a] = rest[i]!
    matrix[a * 3 + others[i]!] = 1
  })

  return aboveFloor([turnedExtras(flat, resizedAboutCentre(flat, next), matrix)])[0]!
}

/** Axis of the part's longest side (a bar's length) or shortest (a sheet's thickness), before it's tilted; the first one on a tie. */
export function featureAxis(part: FurniturePart, side: 'longest' | 'shortest'): PartAxis {
  const size = sizeOf(part)
  return AXES.reduce((best, a) => (side === 'longest' ? size[a] > size[best] : size[a] < size[best]) ? a : best, 0 as PartAxis)
}

/**
 * The part with one face moved to `coordinate` along `axis` (`side` 1 = the
 * max face, -1 = the min face); the opposite face stays where it is. Axis and
 * coordinate are the part's own, from before it's tilted. The part never gets
 * thinner than `MIN_PART_SIZE_MM` nor goes below the floor.
 */
export function withFaceAt(part: FurniturePart, axis: PartAxis, side: 1 | -1, coordinate: number): FurniturePart {
  const size = part[SIZE[axis]]
  if (isTilted(part))
    return stretchedTilted(part, axis, side, (coordinate - faceCoordinate(part, axis, side)) * side)

  const start = part[POSITION[axis]]
  const end = start + size
  const next = { ...part }
  if (side === 1) {
    next[SIZE[axis]] = round(Math.max(coordinate - start, MIN_PART_SIZE_MM))
  }
  else {
    const floor = axis === 1 ? 0 : -Infinity
    const min = Math.min(Math.max(coordinate, floor), end - MIN_PART_SIZE_MM)
    next[POSITION[axis]] = round(min)
    next[SIZE[axis]] = round(end - min)
  }

  return refitted(part, next)
}

/** One face of a tilted part pulled `by` mm outwards, as far as the floor lets it. */
function stretchedTilted(part: FurniturePart, axis: PartAxis, side: 1 | -1, by: number): FurniturePart {
  const size = part[SIZE[axis]]
  const direction = ownDirection(part, axis, side)
  const pulled = (amount: number) => {
    const next = round(Math.max(size + amount, MIN_PART_SIZE_MM))
    // The part turns about its middle, which goes half as far as the face, the way the face looks...
    const moved = direction.map((d, a) => d * (next - size) / 2 - (a === axis ? (next - size) / 2 : 0)) as Vec3
    return refitted(part, shifted({ ...part, [SIZE[axis]]: next }, moved))
  }

  const next = pulled(by)
  const [before, after] = [partBox(part).min[1], partBox(next).min[1]]
  // The lowest point goes down ever faster, so stopping in proportion never goes too far...
  return by > 0 && after < -0.05 && before > after ? pulled(by * Math.max(0, before) / (before - after)) : next
}

/** Where a face of the part is along its axis, before it's tilted. */
export function faceCoordinate(part: FurniturePart, axis: PartAxis, side: 1 | -1): number {
  return part[POSITION[axis]] + (side === 1 ? part[SIZE[axis]] : 0)
}

/** The box around all the parts, where they stand. */
export function groupBox(parts: FurniturePart[]): Box {
  return union(parts.map(partBox)) ?? { min: [0, 0, 0], max: [0, 0, 0] }
}

/**
 * Sides that can be stretched without fighting the material: a bar only along
 * its length (the section comes from the tube), a sheet or board only across
 * its faces (the thickness comes from the stock), anything else (or a part
 * whose material was deleted) every way.
 */
export function stretchableAxes(part: FurniturePart, spec: MaterialSpec): PartAxis[] {
  if (spec.isBar)
    return [featureAxis(part, 'longest')]
  if (spec.isCuttable && spec.material) {
    const thin = featureAxis(part, 'shortest')
    return AXES.filter(a => a !== thin)
  }

  return [...AXES]
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
