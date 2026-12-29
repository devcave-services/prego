import type { PartAxis } from './geometry'
import type { Box } from '@/engine'
import type { FurniturePart, Material } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { ownBox, partBox } from '@/engine/geometry'
import { isTilted } from '@/engine/rotation'
import { refitted } from './fixings'
import { groupBox, stretchableAxes, withFaceAt } from './geometry'

type Interval = [from: number, to: number]

/** What the smallest stretchable part keeps when a group is shrunk to the limit (mm). */
const MIN_REMAINING_MM = 10

/**
 * Stretches one or more parts together by dragging one face of the box around
 * them; the opposite face stays put.
 *
 * Material can't be stretched across a sheet's thickness or a tube's section, so
 * those stay rigid and the length between them takes the change. Widening a
 * whole carcass keeps its sides 15 mm thick and still touching the shelves,
 * which get longer. Tilted parts stay as they are too, unless one is alone:
 * then its own faces are the ones that move.
 *
 * Built from the parts as they were when the drag started: `to` always works
 * from there, so a long drag doesn't pile up rounding errors.
 */
export class GroupStretch {
  /** Around the parts; a part alone has its own box, from before it's tilted. */
  readonly box: Box
  readonly axis: PartAxis
  readonly side: 1 | -1
  private readonly parts: FurniturePart[]
  private readonly stretchable: Set<string>
  /** Stretches of the axis that can grow or shrink, in order. */
  private readonly elastic: Interval[]

  constructor(parts: FurniturePart[], materials: Map<number, Material>, axis: PartAxis, side: 1 | -1) {
    this.parts = parts.map(part => ({ ...part }))
    this.axis = axis
    this.side = side
    this.box = GroupStretch.boxOf(this.parts)
    this.stretchable = new Set(this.parts.filter(p => stretchable(p, materials, axis, this.parts.length === 1)).map(p => p.uid))
    this.elastic = this.elasticIntervals()
  }

  /** Axes along which at least one of the parts can change size. */
  static axes(parts: FurniturePart[], materials: Map<number, Material>): PartAxis[] {
    return ([0, 1, 2] as PartAxis[]).filter(axis => parts.some(p => stretchable(p, materials, axis, parts.length === 1)))
  }

  /** The box whose faces are dragged. */
  static boxOf(parts: FurniturePart[]): Box {
    return parts.length === 1 ? ownBox(parts[0]!) : groupBox(parts)
  }

  /** Where the dragged face started (mm). */
  get start(): number {
    return this.side === 1 ? this.box.max[this.axis] : this.box.min[this.axis]
  }

  /** The parts with the dragged face at `coordinate`, as far as the material and the floor allow. */
  to(coordinate: number): FurniturePart[] {
    if (this.parts.length === 1 && this.stretchable.size === 1)
      return [withFaceAt(this.parts[0]!, this.axis, this.side, coordinate)]

    const length = this.elastic.reduce((sum, [from, to]) => sum + to - from, 0)
    if (!length)
      return this.parts

    const target = this.axis === 1 && this.side === -1 ? Math.max(0, coordinate) : coordinate
    const scale = Math.max(this.smallestScale(), 1 + ((target - this.start) * this.side) / length)

    return this.parts.map((part) => {
      const near = this.map(this.at(part, -1), scale)
      if (!this.stretchable.has(part.uid)) {
        // Rigid: no elastic stretch crosses it, so moving one face moves the whole part...
        const moved = near - this.at(part, -1)
        const field = (['x_mm', 'y_mm', 'z_mm'] as const)[this.axis]
        return { ...part, [field]: round(part[field] + moved) }
      }

      const far = this.map(this.at(part, 1), scale)
      return refitted(part, {
        ...part,
        [(['x_mm', 'y_mm', 'z_mm'] as const)[this.axis]]: round(near),
        [(['width_mm', 'height_mm', 'depth_mm'] as const)[this.axis]]: round(far - near),
      })
    })
  }

  /** Where a side of the part is along the axis. */
  private at(part: FurniturePart, side: 1 | -1): number {
    return partBox(part)[side === 1 ? 'max' : 'min'][this.axis]
  }

  /** Where a point of the axis goes: the elastic length between it and the fixed face is scaled. */
  private map(at: number, scale: number): number {
    const between = this.elastic.reduce((sum, [from, to]) => sum + (this.side === 1
      ? Math.max(0, Math.min(at, to) - from)
      : Math.max(0, to - Math.max(at, from))), 0)

    return at + this.side * between * (scale - 1)
  }

  /** Covered by some stretchable part and by no rigid one. */
  private elasticIntervals(): Interval[] {
    const intervals = (rigid: boolean): Interval[] => this.parts
      .filter(p => this.stretchable.has(p.uid) !== rigid)
      .map(p => [this.at(p, -1), this.at(p, 1)])
    const covers = (list: Interval[], at: number) => list.some(([from, to]) => from < at && at < to)

    const soft = intervals(false)
    const hard = intervals(true)
    const cuts = [...new Set([...soft, ...hard].flat())].sort((a, b) => a - b)

    return cuts.slice(1)
      .map((to, i): Interval => [cuts[i]!, to])
      .filter(([from, to]) => covers(soft, (from + to) / 2) && !covers(hard, (from + to) / 2))
  }

  private smallestScale(): number {
    const lengths = this.parts
      .filter(p => this.stretchable.has(p.uid))
      .map(p => this.elastic.reduce((sum, [from, to]) => sum + Math.max(0,
        Math.min(to, this.at(p, 1)) - Math.max(from, this.at(p, -1))), 0))
      .filter(length => length > 0)

    return Math.min(1, MIN_REMAINING_MM / Math.min(...lengths))
  }
}

function stretchable(part: FurniturePart, materials: Map<number, Material>, axis: PartAxis, alone: boolean): boolean {
  return (alone || !isTilted(part)) && stretchableAxes(part, MaterialSpec.of(materials.get(part.material_id))).includes(axis)
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
