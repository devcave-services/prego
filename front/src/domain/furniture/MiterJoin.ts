import type { PartAxis } from './geometry'
import type { FurniturePart, Material, PartCut } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { isTilted } from '@/engine/rotation'
import { faceName } from './fixings'
import { faceCoordinate, featureAxis, sizeOf, withFaceAt } from './geometry'

/** How far an end may be moved to reach the corner: more than this, the parts don't really meet there. */
const REACH_MM = 60

interface Side {
  part: FurniturePart
  /** The axis its cut end faces. */
  axis: PartAxis
}

/**
 * Two parts meeting in a corner, joined by cutting both at an angle ("meia-esquadria").
 * Both run to the outer corner and the cut splits it: 45° when they're equally
 * wide, otherwise the angle that goes from the inner corner to the outer one.
 *
 * Works for bars and boards in a frame, and for sheets meeting at their edges.
 */
export class MiterJoin {
  private readonly a: Side
  private readonly b: Side

  private constructor(a: Side, b: Side) {
    this.a = a
    this.b = b
  }

  /** Null when the two parts don't form a square corner. */
  static between(a: FurniturePart, b: FurniturePart, materials: Map<number, Material>): MiterJoin | null {
    if (isTilted(a) || isTilted(b))
      return null

    const [axisA, axisB] = endAxes(a, b, materials) ?? []
    if (axisA === undefined || axisB === undefined || axisA === axisB)
      return null

    const third = ([0, 1, 2] as PartAxis[]).find(axis => axis !== axisA && axis !== axisB)!
    const shared = Math.min(faceCoordinate(a, third, 1), faceCoordinate(b, third, 1)) - Math.max(faceCoordinate(a, third, -1), faceCoordinate(b, third, -1))
    const join = new MiterJoin({ part: a, axis: axisA }, { part: b, axis: axisB })

    return shared > 1 && join.meets(join.a, join.b) && join.meets(join.b, join.a) ? join : null
  }

  /** Joins every corner these parts form, e.g. the four of a frame. */
  static joinAll(parts: FurniturePart[], materials: Map<number, Material>): { parts: FurniturePart[], corners: number } {
    const result = [...parts]
    let corners = 0
    for (let i = 0; i < result.length; i++) {
      for (let j = i + 1; j < result.length; j++) {
        const joined = MiterJoin.between(result[i]!, result[j]!, materials)?.apply()
        if (!joined)
          continue
        ;[result[i], result[j]] = joined
        corners += 1
      }
    }

    return { parts: result, corners }
  }

  /** The two parts, reaching the outer corner and cut there. */
  apply(): [FurniturePart, FurniturePart] {
    return [this.cutTo(this.a, this.b), this.cutTo(this.b, this.a)]
  }

  private cutTo(own: Side, other: Side): FurniturePart {
    const end = this.endOf(own, other)
    // The outer side is the one away from where the other part goes...
    const outer = this.endOf(other, own)
    const part = withFaceAt(own.part, own.axis, end, faceCoordinate(other.part, own.axis, end))
    const angle = (Math.atan2(sizeOf(other.part)[own.axis], sizeOf(own.part)[other.axis]) * 180) / Math.PI
    const cut: PartCut = { end: faceName(own.axis, end), long_side: faceName(other.axis, outer), angle_deg: Math.round(angle * 100) / 100 }

    return { ...part, cuts: [...(part.cuts ?? []).filter(c => c.end !== cut.end), cut] }
  }

  /** Which end of `own` is at the corner. */
  private endOf(own: Side, other: Side): 1 | -1 {
    const middle = (part: FurniturePart) => (faceCoordinate(part, own.axis, 1) + faceCoordinate(part, own.axis, -1)) / 2
    return middle(other.part) >= middle(own.part) ? 1 : -1
  }

  /** Whether that end is close enough to the other part's outer face. */
  private meets(own: Side, other: Side): boolean {
    const end = this.endOf(own, other)
    const gap = Math.abs(faceCoordinate(own.part, own.axis, end) - faceCoordinate(other.part, own.axis, end))

    return gap <= sizeOf(other.part)[own.axis] + REACH_MM && sizeOf(own.part)[own.axis] > sizeOf(other.part)[own.axis]
  }
}

/** The axis each part's end faces: along the length in a frame, across the other's thickness for two sheets on edge. */
function endAxes(a: FurniturePart, b: FurniturePart, materials: Map<number, Material>): [PartAxis, PartAxis] | null {
  const isBar = (part: FurniturePart) => MaterialSpec.of(materials.get(part.material_id)).isBar
  if (!isBar(a) && !isBar(b)) {
    const [thinA, thinB] = [featureAxis(a, 'shortest'), featureAxis(b, 'shortest')]
    if (thinA !== thinB)
      return [thinB, thinA]
  }
  else if (isBar(a) !== isBar(b)) {
    return null
  }

  return [featureAxis(a, 'longest'), featureAxis(b, 'longest')]
}
