import type { Box, Vec3 } from '@/engine/types'
import type { FurniturePart } from '@/types'
import { DRAWER_ROLES } from '@/engine/context'
import { clusters, CONTACT_TOLERANCE_MM, extent, overlapOn, partBox, thicknessAxis, union } from '@/engine/geometry'

/** Size of a furniture (X, Y, Z) while its first pieces don't tell it. */
export const FIRST_SIZE_MM: Vec3 = [600, 720, 300]
/** Up to this, a direction only shows a panel's thickness. */
const EDGE_ON_MM = 50
/** Above this, what stands on the floor is a tower, not a cabinet with a counter on it. */
const COUNTER_LIMIT_MM = 1100
/** Rails lie a little below the top of the sides. */
const TOP_REACH_MM = 60
const SLIVER_MM = 1

/**
 * The room there is in and around some parts of a furniture: its outline, the
 * bay between the outermost sides, the tallest gap in it and the runs of low
 * cabinets that share a counter.
 */
export class FurnitureSpace {
  readonly parts: FurniturePart[]
  /** Around all the parts; at the origin when there are none. */
  readonly outline: Box

  constructor(parts: FurniturePart[]) {
    this.parts = parts
    this.outline = union(parts.map(partBox)) ?? { min: [0, 0, 0], max: [0, 0, 0] }
  }

  get isEmpty(): boolean {
    return !this.parts.length
  }

  /** Whether the parts are a cabinet something can be put in. */
  get isCarcass(): boolean {
    return this.uprights.length >= 2
  }

  /** As the furniture is now, with the usual first size where only the edge of a panel shows. */
  get size(): Vec3 {
    return FIRST_SIZE_MM.map((first, axis) => {
      const span = extent(this.outline, axis as 0 | 1 | 2)
      return span > EDGE_ON_MM ? span : first
    }) as Vec3
  }

  /** Only one panel so far, seen edge-on: the width isn't known yet. */
  get isSingleUpright(): boolean {
    return !this.isEmpty && extent(this.outline, 0) <= EDGE_ON_MM
  }

  /** Without the doors and drawers that cover the front. */
  get carcass(): FurnitureSpace {
    const fixed = this.parts.filter(p => p.role !== 'door' && !DRAWER_ROLES.includes(p.role))
    return fixed.length ? new FurnitureSpace(fixed) : this
  }

  /** Without what hangs over the rest. */
  get standing(): FurnitureSpace {
    const bottom = this.outline.min[1]
    const groups = clusters(this.parts.map(partBox)).map(group => group.map(i => this.parts[i]!))

    return new FurnitureSpace(groups.filter(group => group.some(p => p.y_mm <= bottom + CONTACT_TOLERANCE_MM)).flat())
  }

  /** Whether a side stands at this X, by its left or its right face. */
  hasSideAt(face: 'min' | 'max', x: number): boolean {
    return this.parts.map(partBox).some(box => thicknessAxis(box) === 0 && Math.abs(box[face][0] - x) <= CONTACT_TOLERANCE_MM)
  }

  /** Whether a horizontal panel already closes the bottom. */
  get hasBase(): boolean {
    return this.parts.some(p => p.role !== 'door' && thicknessAxis(partBox(p)) === 1 && p.y_mm < this.outline.min[1] + EDGE_ON_MM)
  }

  /**
   * Between the outermost sides, in front of the back, from the base to the
   * underside of the top. Null until there are two sides.
   */
  get bay(): Box | null {
    if (!this.isCarcass)
      return null

    const { min, max } = this.opening
    const [floor, ceiling] = [this.outline.min[1], this.outline.max[1]]
    const across = this.levels.filter(box => box.min[0] < max[0] && box.max[0] > min[0])
    const base = Math.max(floor, ...across.filter(box => box.min[1] <= floor + CONTACT_TOLERANCE_MM).map(box => box.max[1]))
    const top = Math.min(
      ...this.uprights.map(box => box.max[1]),
      ...across.filter(box => box.min[1] > base + CONTACT_TOLERANCE_MM && box.max[1] >= ceiling - TOP_REACH_MM).map(box => box.min[1]),
    )

    return { min: [min[0], base, min[2]], max: [max[0], Math.max(top, base + SLIVER_MM), max[2]] }
  }

  /** The tallest gap of the opening that no shelf or drawer takes. */
  get gap(): Box {
    const { min, max } = this.opening
    const taken = this.parts
      .filter(p => p.role !== 'door' && (DRAWER_ROLES.includes(p.role) || thicknessAxis(partBox(p)) === 1))
      .map(partBox)
      .filter(box => box.min[0] < max[0] && box.max[0] > min[0])
      .sort((a, b) => a.min[1] - b.min[1])

    let [from, to] = [min[1], min[1]]
    let cursor = min[1]
    for (const [bottom, top] of [...taken.map(box => [box.min[1], box.max[1]] as const), [max[1], max[1]] as const]) {
      if (bottom - cursor > to - from)
        [from, to] = [cursor, bottom]
      cursor = Math.max(cursor, top)
    }

    return { min: [min[0], from, min[2]], max: [max[0], to, max[2]] }
  }

  /**
   * The runs of low cabinets that share one counter: what stands on the floor,
   * split where a tower interrupts it. With only tall furniture, its whole top.
   */
  get counters(): Box[] {
    const { outline, parts } = this.standing
    const limit = outline.min[1] + COUNTER_LIMIT_MM
    const boxes = parts.map(partBox)
    const towers = FurnitureSpace.sideBySide(boxes.filter(box => box.min[1] < limit && box.max[1] > limit), 0)
    const low = boxes.filter(box => box.max[1] <= limit
      && !towers.some(tower => box.min[0] >= tower.min[0] - CONTACT_TOLERANCE_MM && box.max[0] <= tower.max[0] + CONTACT_TOLERANCE_MM))

    return low.length ? FurnitureSpace.sideBySide(low).filter(box => extent(box, 0) > EDGE_ON_MM) : [outline]
  }

  /** The largest fixed panel that faces the front, for what is put on it. */
  facingPanel(least: number): FurniturePart | undefined {
    return this.parts
      .filter(p => p.role === 'structure' && thicknessAxis(partBox(p)) === 2 && Math.min(p.width_mm, p.height_mm) >= least)
      .sort((a, b) => b.width_mm * b.height_mm - a.width_mm * a.height_mm)[0]
  }

  private get uprights(): Box[] {
    return this.structure(0)
  }

  /** Horizontal panels of the structure, not the shelves. */
  private get levels(): Box[] {
    return this.structure(1)
  }

  private structure(axis: 0 | 1): Box[] {
    return this.parts.filter(p => p.role === 'structure').map(partBox).filter(box => thicknessAxis(box) === axis)
  }

  /** Between the outermost sides and in front of the back, at full height. */
  private get opening(): Box {
    const { min, max } = this.outline
    const sides = this.uprights.sort((a, b) => a.min[0] - b.min[0])
    const backs = this.parts.filter(p => p.role === 'back').map(partBox)
    const [left, right] = sides.length >= 2 ? [sides[0]!.max[0], sides.at(-1)!.min[0]] : [min[0], max[0]]
    const front = sides.length ? Math.min(...sides.map(box => box.max[2])) : max[2]
    const back = backs.length ? Math.max(...backs.map(box => box.max[2])) : min[2]

    return { min: [left, min[1], back], max: [Math.max(right, left + SLIVER_MM), max[1], Math.max(front, back + SLIVER_MM)] }
  }

  /** Boxes joined wherever they touch seen from the front, whatever their height and depth. */
  private static sideBySide(boxes: Box[], reach?: number): Box[] {
    const spans = boxes.map((box): Box => ({ min: [box.min[0], 0, 0], max: [box.max[0], 1, 1] }))
    return clusters(spans, reach).map(group => union(group.map(i => boxes[i]!))!)
  }
}

/** Whether two boxes share more than a touch. */
export function overlaps(a: Box, b: Box): boolean {
  return ([0, 1, 2] as const).every(axis => overlapOn(a, b, axis) > CONTACT_TOLERANCE_MM)
}
