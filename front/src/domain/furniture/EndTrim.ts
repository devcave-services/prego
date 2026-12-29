import type { PartAxis } from './geometry'
import type { Vec3 } from '@/engine/types'
import type { FurniturePart, Mounting, PartCut } from '@/types'
import { CONTACT_TOLERANCE_MM } from '@/engine/geometry'
import { inverse, matrixOf, middleOf, ownDirection, turn } from '@/engine/rotation'
import { dot, PartSolid } from '@/engine/solid'
import { faceName, refitted } from './fixings'
import { featureAxis, shifted, sizeOf } from './geometry'

/** How far past its end the part looks for something to rest on. */
const REACH_MM = 400
/** Closer to the middle of the part than this, there would be no part left. */
const LEAST_HALF_MM = 10
/** Up to this, the saw goes square (degrees). */
const SQUARE_DEG = 0.3
/** What a saw can do, and the API takes. */
const STEEPEST_DEG = 80
/** How far off a single slant the cut may be (~1°). */
const TWIST = 0.02

const SIZE = ['width_mm', 'height_mm', 'depth_mm'] as const

/** What one end of the part points at. */
interface Target {
  /** The other part; null for the floor or the wall. */
  uid: string | null
  name: string
  /** From the middle of the part, along its length. */
  distance: number
  /** Which way the face it hits looks. */
  normal: Vec3
}

/** One end after the trim: how far from the middle it goes, and the cut that makes it lie flat. */
interface End {
  reach: number
  cut: PartCut | null
}

/**
 * A bar (or board) with its ends taken to whatever they point at and cut at the
 * angle that makes them lie flat against it: a brace between a leg and a top, or
 * a shelf between two legs that lean. An end that points at nothing near stays.
 */
export class EndTrim {
  readonly part: FurniturePart
  /** What the ends now lie against, e.g. `["Perna", "o chão"]`. */
  readonly against: string[]
  /** Ends that meet a face slanted two ways, which no single cut fits. */
  readonly twisted: number

  private constructor(part: FurniturePart, against: string[], twisted: number) {
    this.part = part
    this.against = against
    this.twisted = twisted
  }

  static of(part: FurniturePart, parts: FurniturePart[], mounting: Mounting, sides: ReadonlyArray<1 | -1> = [-1, 1]): EndTrim {
    const others = parts.filter(p => p.uid !== part.uid).map(p => ({ part: p, solid: new PartSolid(p) }))
    const axis = featureAxis(part, 'longest')
    const half = sizeOf(part)[axis] / 2
    const against: string[] = []
    let twisted = 0

    const [low, high] = ([-1, 1] as const).map((side) => {
      const kept = EndTrim.now(part, axis, side)
      const target = sides.includes(side) && EndTrim.target(part, ownDirection(part, axis, side), half, others, mounting)
      if (!target)
        return kept

      const end = EndTrim.end(part, axis, side, target)
      if (!end)
        twisted += 1
      else
        against.push(target.name)

      return end ?? kept
    }) as [End, End]

    return new EndTrim(against.length ? EndTrim.cutTo(part, axis, low, high) : part, against, twisted)
  }

  /** The ends that already lie flat against what they point at. */
  static flush(part: FurniturePart, parts: FurniturePart[], mounting: Mounting): Array<1 | -1> {
    const axis = featureAxis(part, 'longest')

    return ([-1, 1] as const).filter((side) => {
      const trim = EndTrim.of(part, parts, mounting, [side])
      const [now, then] = [part, trim.part].map(p => EndTrim.now(p, axis, side)) as [End, End]
      return trim.against.length > 0
        && Math.abs(sizeOf(trim.part)[axis] - sizeOf(part)[axis]) < CONTACT_TOLERANCE_MM
        && now.cut?.long_side === then.cut?.long_side
        && Math.abs((now.cut?.angle_deg ?? 0) - (then.cut?.angle_deg ?? 0)) < 0.5
    })
  }

  private static now(part: FurniturePart, axis: PartAxis, side: 1 | -1): End {
    return { reach: sizeOf(part)[axis] / 2, cut: part.cuts.find(c => c.end === faceName(axis, side)) ?? null }
  }

  /** The nearest face the line through the middle of the part runs into. */
  private static target(part: FurniturePart, direction: Vec3, half: number, others: Array<{ part: FurniturePart, solid: PartSolid }>, mounting: Mounting): Target | null {
    const middle = middleOf(part)
    const found: Target[] = others.flatMap(({ part: other, solid }) => {
      const [distance = 0] = solid.crossing(middle, direction) ?? []
      if (distance <= LEAST_HALF_MM)
        return []
      // The face it goes in by is the one it reaches last of those that look back at it...
      const face = solid.faces
        .filter(f => dot(f.plane.normal, direction) < -1e-6)
        .map(f => ({ normal: f.plane.normal, at: (f.plane.offset - dot(f.plane.normal, middle)) / dot(f.plane.normal, direction) }))
        .sort((a, b) => b.at - a.at)[0]
      return face ? [{ uid: other.uid, name: `"${other.name}"`, distance, normal: face.normal }] : []
    })
    if (direction[1] < -0.02 && mounting !== 'wall')
      found.push({ uid: null, name: 'o chão', distance: middle[1] / -direction[1], normal: [0, 1, 0] })
    if (direction[2] < -0.02 && mounting !== 'floor')
      found.push({ uid: null, name: 'a parede', distance: middle[2] / -direction[2], normal: [0, 0, 1] })

    return found
      .filter(t => t.distance > LEAST_HALF_MM && t.distance <= half + REACH_MM)
      .sort((a, b) => a.distance - b.distance)[0] ?? null
  }

  /** Where the end goes to lie against the target; null when it would take a cut slanted two ways, or too steep. */
  private static end(part: FurniturePart, axis: PartAxis, side: 1 | -1, target: Target): End | null {
    // The face the end must have, seen from the part's own frame...
    const facing = turn(inverse(matrixOf(part.rotation)), target.normal.map(n => -n) as Vec3)
    const [across, other] = ([0, 1, 2] as PartAxis[]).filter(a => a !== axis).sort((a, b) => Math.abs(facing[b]) - Math.abs(facing[a])) as [PartAxis, PartAxis]
    const slope = Math.abs(facing[across]) / Math.abs(facing[axis])
    const angle = Math.round((Math.atan(slope) * 180 / Math.PI) * 100) / 100
    if (Math.abs(facing[other]) > TWIST || angle > STEEPEST_DEG)
      return null
    if (angle < SQUARE_DEG)
      return { reach: target.distance, cut: null }

    return {
      // Sizes go from long point to long point...
      reach: target.distance + (slope * sizeOf(part)[across]) / 2,
      cut: { end: faceName(axis, side), long_side: faceName(across, facing[across] > 0 ? -1 : 1), angle_deg: angle },
    }
  }

  private static cutTo(part: FurniturePart, axis: PartAxis, low: End, high: End): FurniturePart {
    const size = Math.round((low.reach + high.reach) * 10) / 10
    const grown = size - sizeOf(part)[axis]
    const forward = (high.reach - low.reach) / 2
    // The middle goes along the length; the part's own corner also goes back by half of what it grew...
    const moved = ownDirection(part, axis).map((d, a) => d * forward - (a === axis ? grown / 2 : 0)) as Vec3
    const ends = [faceName(axis, -1), faceName(axis, 1)]
    const cuts = [...part.cuts.filter(c => !ends.includes(c.end)), ...[low.cut, high.cut].filter(c => c !== null)]

    return refitted(part, shifted({ ...part, [SIZE[axis]]: size, cuts }, moved))
  }
}
