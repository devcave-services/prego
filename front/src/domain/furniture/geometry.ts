import type { MaterialSpec } from '@/domain/material'
import type { FurniturePart } from '@/types'
import { turnedEdges } from '@/domain/production/EdgeBanding'
import { refitted, turnedFasteners } from './fixings'

/** 0 = X (width), 1 = Y (height), 2 = Z (depth). */
export type PartAxis = 0 | 1 | 2

/** A 3 × 3 rotation made of quarter turns, row-major (each entry -1, 0 or 1). */
export type QuarterRotation = readonly number[]

const SIZE = ['width_mm', 'height_mm', 'depth_mm'] as const
const POSITION = ['x_mm', 'y_mm', 'z_mm'] as const
const AXES: PartAxis[] = [0, 1, 2]

/** Smallest length a part can be stretched or shrunk to (mm). */
export const MIN_PART_SIZE_MM = 1

export function sizeOf(part: FurniturePart): [number, number, number] {
  return [part.width_mm, part.height_mm, part.depth_mm]
}

function centreOf(part: FurniturePart): [number, number, number] {
  return AXES.map(a => part[POSITION[a]] + part[SIZE[a]] / 2) as [number, number, number]
}

/** The part with this size, keeping its centre (and staying on or above the floor). */
function resizedAboutCentre(part: FurniturePart, size: [number, number, number]): FurniturePart {
  const centre = centreOf(part)
  const next = { ...part }
  for (const a of AXES) {
    next[SIZE[a]] = round(size[a])
    next[POSITION[a]] = round(centre[a] - size[a] / 2)
  }
  next.y_mm = Math.max(0, next.y_mm)

  return next
}

/**
 * The part turned about its centre. Parts are boxes along the axes, so only
 * quarter turns make sense: the matrix entries are rounded to -1, 0 or 1 and
 * the sizes are swapped between axes accordingly.
 */
export function rotated(part: FurniturePart, matrix: QuarterRotation): FurniturePart {
  const size = sizeOf(part)
  const turned = AXES.map(row => AXES.reduce<number>((sum, col) => sum + Math.abs(Math.round(matrix[row * 3 + col] ?? 0)) * size[col], 0)) as [number, number, number]
  // Not a quarter turn (all entries rounded away): leave the part alone...
  if (turned.some(s => s <= 0))
    return part

  return turnedExtras(part, resizedAboutCentre(part, turned), matrix)
}

/** Edge tape, angled cuts and fasteners turn with the part. */
function turnedExtras(before: FurniturePart, after: FurniturePart, matrix: QuarterRotation): FurniturePart {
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

/** One quarter turn about an axis, as a matrix. */
export function quarterRotation(axis: PartAxis): QuarterRotation {
  const [a, b] = [((axis + 1) % 3) as PartAxis, ((axis + 2) % 3) as PartAxis]
  // It takes `a` to `b` and `b` to `-a`...
  const matrix = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  matrix[axis * 3 + axis] = 1
  matrix[b * 3 + a] = 1
  matrix[a * 3 + b] = -1

  return matrix
}

/** A quarter turn about one axis through the part's centre. */
export function quarterTurn(part: FurniturePart, axis: PartAxis): FurniturePart {
  return rotated(part, quarterRotation(axis))
}

/**
 * Several parts turned as one block about the centre of the box around them, so
 * they keep their arrangement. The block is lifted if it would cross the floor.
 */
export function rotatedTogether(parts: FurniturePart[], matrix: QuarterRotation): FurniturePart[] {
  const pivot = AXES.map((a) => {
    const from = Math.min(...parts.map(p => p[POSITION[a]]))
    const to = Math.max(...parts.map(p => p[POSITION[a]] + p[SIZE[a]]))
    return (from + to) / 2
  })

  const turned = parts.map((part) => {
    const centre = centreOf(part)
    const next = { ...rotated(part, matrix) }
    for (const row of AXES) {
      const offset = AXES.reduce<number>((sum, col) => sum + Math.round(matrix[row * 3 + col] ?? 0) * (centre[col] - pivot[col]!), 0)
      next[POSITION[row]] = round(pivot[row]! + offset - next[SIZE[row]] / 2)
    }
    return next
  })

  const lift = Math.max(0, -Math.min(...turned.map(p => p.y_mm)))
  return turned.map(part => ({ ...part, y_mm: round(part.y_mm + lift) }))
}

/**
 * The part turned so its longest side (a bar's length) or its shortest side (a
 * sheet's thickness) runs along `axis`, about its centre. The other two sizes
 * keep their order.
 */
export function oriented(part: FurniturePart, axis: PartAxis, side: 'longest' | 'shortest'): FurniturePart {
  const size = sizeOf(part)
  const current = featureAxis(part, side)
  if (current === axis)
    return part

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

  return turnedExtras(part, resizedAboutCentre(part, next), matrix)
}

/** Axis of the part's longest side (a bar's length) or shortest (a sheet's thickness); the first one on a tie. */
export function featureAxis(part: FurniturePart, side: 'longest' | 'shortest'): PartAxis {
  const size = sizeOf(part)
  return AXES.reduce((best, a) => (side === 'longest' ? size[a] > size[best] : size[a] < size[best]) ? a : best, 0 as PartAxis)
}

/**
 * The part with one face moved to `coordinate` along `axis` (`side` 1 = the
 * max face, -1 = the min face); the opposite face stays where it is. The part
 * never gets thinner than `MIN_PART_SIZE_MM` nor goes below the floor.
 */
export function withFaceAt(part: FurniturePart, axis: PartAxis, side: 1 | -1, coordinate: number): FurniturePart {
  const start = part[POSITION[axis]]
  const end = start + part[SIZE[axis]]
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

/** Where a face of the part is along its axis. */
export function faceCoordinate(part: FurniturePart, axis: PartAxis, side: 1 | -1): number {
  return part[POSITION[axis]] + (side === 1 ? part[SIZE[axis]] : 0)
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
