import type { PartAxis } from './geometry'
import type { Box } from '@/engine'
import type { FurnitureInput, FurniturePart, Material } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { AXES, CONTACT_TOLERANCE_MM, clusters, overlapOn, partBox } from '@/engine/geometry'
import { isTilted } from '@/engine/rotation'
import { matchMaterial } from '@/lib/parts'
import { EndTrim } from './EndTrim'
import { refitted } from './fixings'
import { MIN_PART_SIZE_MM, sizeOf, stretchableAxes } from './geometry'
import { MiterJoin } from './MiterJoin'

const SIZE = ['width_mm', 'height_mm', 'depth_mm'] as const
const POSITION = ['x_mm', 'y_mm', 'z_mm'] as const

/** Gaps up to this are there for a slide or a door to move, and stay as they are; wider ones are just room. */
const WORKING_GAP_MM = 14
/** Two faces are in the same plane when they're this close. */
const SAME_PLANE_MM = 0.05
/** Fewer than this shared by two parts, and one doesn't push the other. */
const MIN_SHARED_MM = 0.5
/** Shorter than this, a part gives way less than the others. */
const COMFORTABLE_MM = 100

/**
 * How much each wish counts when they can't all come true. Far enough apart
 * that a lesser one only decides what the greater ones leave open.
 */
const WEIGHT = {
  /** Parts that touch go on touching. */
  touch: 1e8,
  /** The furniture is as wide, tall and deep as it was. */
  end: 1e6,
  /** Doors and slides keep the room they have. */
  gap: 1e5,
  /** A side with nothing against it doesn't move: the part grows, or gives way, on the other. */
  freeSide: 1e3,
  /** Sides in the same plane stay so. */
  flush: 1e2,
  /** A divider stays in the middle of where it was, and what rests on another part at the same height. */
  centre: 50,
  /** What is left is shared between the parts that can be cut longer or shorter. */
  length: 1,
  stay: 1e-3,
}

/** `move(face) - move(from) = target`, as far as `weight` insists; `sum` adds the two moves instead. */
interface Wish {
  face: Face
  /** What doesn't move at all, when left out. */
  from?: Face
  sum?: true
  target: number
  weight: number
}

/** A face of a part along the axis: twice its index, plus one for the far face. */
type Face = number

const near = (part: number): Face => part * 2
const far = (part: number): Face => part * 2 + 1

type Subject = Pick<FurnitureInput, 'parts' | 'mechanisms' | 'mounting'>

/**
 * Some parts of a furniture given another material, with everything around them
 * following: when the sheet goes from 15 to 18 mm the shelves get shorter, the
 * drawers keep the gap of their slides, the corners stay closed and the
 * furniture is as wide, tall and deep as before.
 *
 * Works on each axis on its own. The faces that touch move as one, and the
 * moves are the ones that best fulfil a list of wishes (see `WEIGHT`), solved
 * by least squares. Tilted parts only take part along the axis they turn about:
 * across it they grow about their middle, and the ends that lay flat against a
 * neighbour are cut again to do so.
 */
export class MaterialRefit {
  /** The furniture's parts after the change, in the same order. */
  readonly parts: FurniturePart[]
  /** Parts of other materials, or not chosen, that had to change size or place. */
  readonly followed: string[]

  constructor(furniture: Subject, uids: Iterable<string>, material: Material, materials: Map<number, Material>) {
    const chosen = new Set(uids)
    const before = furniture.parts
    const fitted = before.map(part => (chosen.has(part.uid) ? made(part, material) : part))
    // From the sizes as they were: a strip can end up as thick as it is wide...
    const soft = before.map((part, i) => softAxes({ ...part, material_id: fitted[i]!.material_id }, materials))
    const moving = new Set(furniture.mechanisms.flatMap(m => m.part_uids))
    const opens = before.map(part => moving.has(part.uid) || isFront(part))

    const moved = AXES.reduce((parts, axis) => {
      const along = before.flatMap((part, i) => (runsAlong(part, axis) ? [i] : []))
      const pick = <T>(list: T[]) => along.map(i => list[i]!)
      const refit = new AxisRefit(pick(before), pick(fitted), axis, i => soft[along[i]!]!.includes(axis), pick(opens))
      const changed = new Map(refit.applyTo(pick(parts)).map((part, i) => [along[i]!, part]))

      return parts.map((part, i) => changed.get(i) ?? part)
    }, fitted)
    this.parts = trimmed(furniture, mitred(before, moved, materials)).map((part, i) => refitted(before[i]!, part))
    this.followed = this.parts.filter((part, i) => !chosen.has(part.uid) && differs(part, before[i]!)).map(part => part.uid)
  }
}

/** The part of this material, with its thickness or section. */
function made(part: FurniturePart, material: Material): FurniturePart {
  const next = matchMaterial({ ...part, material_id: material.id }, material)
  if (!isTilted(part))
    return next

  const [was, is] = [sizeOf(part), sizeOf(next)]
  return AXES.filter(axis => !runsAlong(part, axis))
    .reduce((result, axis) => ({ ...result, [POSITION[axis]]: round(result[POSITION[axis]] - (is[axis] - was[axis]) / 2) }), next)
}

/** Whether the part's own axis is the furniture's: always, unless it's tilted about another one. */
function runsAlong(part: FurniturePart, axis: PartAxis): boolean {
  const angles = part.rotation ? [part.rotation.x_deg, part.rotation.y_deg, part.rotation.z_deg] : []
  return angles.every((deg, about) => deg === 0 || about === axis)
}

/** Tilted parts whose ends lay flat against their neighbours, cut to do so again. */
function trimmed({ parts: before, mounting }: Subject, after: FurniturePart[]): FurniturePart[] {
  const result = [...after]
  after.forEach((part, i) => {
    const flush = isTilted(part) ? EndTrim.flush(before[i]!, before, mounting) : []
    if (flush.length)
      result[i] = EndTrim.of(part, result, mounting, flush).part
  })

  return result
}

/** The changes along one axis. */
class AxisRefit {
  private readonly before: FurniturePart[]
  private readonly after: FurniturePart[]
  private readonly axis: PartAxis
  private readonly soft: (part: number) => boolean
  /** Parts that open, with everything on them: they don't say where the furniture ends. */
  private readonly opens: boolean[]
  private readonly boxes: Box[]
  private readonly blocks: Blocks

  constructor(before: FurniturePart[], after: FurniturePart[], axis: PartAxis, soft: (part: number) => boolean, opens: boolean[]) {
    this.before = before
    this.after = after
    this.axis = axis
    this.soft = soft
    this.opens = opens
    this.boxes = before.map(partBox)
    this.blocks = this.joinFaces()
  }

  applyTo(parts: FurniturePart[]): FurniturePart[] {
    if (this.before.every((_, i) => Math.abs(this.growth(i)) < SAME_PLANE_MM))
      return parts

    const wishes = this.wishes()
    const stiff = new Set<number>()
    // A part too short to give way as much as asked keeps its size, and the others share its part...
    for (let attempt = 0; ; attempt++) {
      const moves = this.blocks.solve([...wishes, ...this.lengthWishes(stiff)])
      const short = this.before.flatMap((_, i) => (this.soft(i) && !stiff.has(i) && this.lengthAfter(i, moves) < this.leastLength(i) ? [i] : []))
      if (!short.length || attempt === 5)
        return this.moved(parts, moves)
      short.forEach(i => stiff.add(i))
    }
  }

  private moved(parts: FurniturePart[], moves: number[]): FurniturePart[] {
    return parts.map((part, i) => {
      const from = round(this.boxes[i]!.min[this.axis] + moves[near(i)]!)
      const to = round(this.boxes[i]!.max[this.axis] + moves[far(i)]!)
      const size = this.soft(i) ? Math.max(MIN_PART_SIZE_MM, round(to - from)) : sizeOf(this.after[i]!)[this.axis]
      if (Math.abs(from - this.before[i]![POSITION[this.axis]]) < SAME_PLANE_MM && Math.abs(size - sizeOf(part)[this.axis]) < SAME_PLANE_MM)
        return part

      return { ...part, [POSITION[this.axis]]: this.axis === 1 ? Math.max(0, from) : from, [SIZE[this.axis]]: size }
    })
  }

  /** How much thicker the new material makes the part along the axis. */
  private growth(i: number): number {
    return this.soft(i) ? 0 : sizeOf(this.after[i]!)[this.axis] - sizeOf(this.before[i]!)[this.axis]
  }

  /** Drawers are as long as their slides, sold in set sizes: they rather move back than get shorter. */
  private slides(i: number): boolean {
    return this.axis === 2 && this.before[i]!.role === 'drawer'
  }

  private lengthAfter(i: number, moves: number[]): number {
    return sizeOf(this.before[i]!)[this.axis] + moves[far(i)]! - moves[near(i)]!
  }

  private leastLength(i: number): number {
    return Math.min(10, sizeOf(this.before[i]!)[this.axis] / 2)
  }

  private wishes(): Wish[] {
    const attached = this.before.map(() => ({ behind: false, ahead: false }))
    /** Whether something, however far, faces each side of the part. */
    const faced = this.before.map(() => ({ behind: false, ahead: false }))
    const wishes: Wish[] = [...this.stay(this.limits(1), WEIGHT.end), ...this.flushWishes()]

    this.facing((i, j, gap) => {
      faced[i]!.ahead = true
      faced[j]!.behind = true
      if (gap > WORKING_GAP_MM)
        return
      attached[i]!.ahead = true
      attached[j]!.behind = true
      wishes.push({ face: near(j), from: far(i), target: 0, weight: Math.abs(gap) <= CONTACT_TOLERANCE_MM ? WEIGHT.touch : WEIGHT.gap })
    })
    this.before.forEach((part, i) => {
      const grows = Math.abs(this.growth(i)) >= SAME_PLANE_MM
      const { behind, ahead } = (grows ? faced : attached)[i]!
      if (grows && behind === ahead) {
        // A base on its kickboard takes the thickness from the room above it...
        const rests = this.axis === 1 && attached[i]!.behind && !attached[i]!.ahead
        wishes.push(rests
          ? { face: near(i), target: 0, weight: WEIGHT.centre }
          : { face: near(i), from: far(i), sum: true, target: 0, weight: WEIGHT.centre })
      }
      if (this.slides(i) && this.soft(i) && !behind)
        wishes.push({ face: far(i), from: near(i), target: 0, weight: WEIGHT.freeSide })
      // Getting thicker, a door or a front comes forward, with the handle on it...
      if (this.slides(i) || (grows ? behind === ahead || isFront(part) : !this.soft(i) && this.opens[i]))
        return
      if (!behind)
        wishes.push({ face: near(i), target: 0, weight: WEIGHT.freeSide })
      if (!ahead)
        wishes.push({ face: far(i), target: 0, weight: WEIGHT.freeSide })
    })

    return [...wishes, ...this.stay(this.before.flatMap((_, i) => [near(i), far(i)]), WEIGHT.stay)]
  }

  /** Parts that can be cut to another length, each stretch counted once however many parts span it. */
  private lengthWishes(stiff: Set<number>): Wish[] {
    const spans = new Map<string, Wish>()
    this.before.forEach((part, i) => {
      if (!this.soft(i))
        return
      const weight = stiff.has(i) ? WEIGHT.gap : WEIGHT.length * Math.max(1, COMFORTABLE_MM / sizeOf(part)[this.axis]) ** 2
      const span = `${this.blocks.of(near(i))}|${this.blocks.of(far(i))}`
      const known = spans.get(span)
      if (!known || known.weight < weight)
        spans.set(span, { face: far(i), from: near(i), target: 0, weight })
    })

    return [...spans.values()]
  }

  /** Where each separate piece of furniture starts (-1) or ends (1), as said by what doesn't open. */
  private limits(side: 1 | -1): Face[] {
    const at = (i: number) => (side === 1 ? this.boxes[i]!.max : this.boxes[i]!.min)[this.axis] * side
    return clusters(this.boxes, WORKING_GAP_MM).flatMap((group) => {
      const still = group.filter(i => !this.opens[i])
      const members = still.length ? still : group
      const limit = Math.max(...members.map(at))

      return members.filter(i => limit - at(i) < SAME_PLANE_MM).map(side === 1 ? far : near)
    })
  }

  /** These faces don't move; the ones that go together count as one. */
  private stay(faces: Face[], weight: number): Wish[] {
    const blocks = new Map(faces.map(face => [this.blocks.of(face), face]))
    return [...blocks.values()].map(face => ({ face, target: 0, weight }))
  }

  private flushWishes(): Wish[] {
    return [near, far].flatMap((face) => {
      const at = (i: number) => (face === near ? this.boxes[i]!.min : this.boxes[i]!.max)[this.axis]
      const order = this.boxes.map((_, i) => i).sort((a, b) => at(a) - at(b))

      return order.slice(1).flatMap((i, k): Wish[] => (at(i) - at(order[k]!) < SAME_PLANE_MM
        ? [{ face: face(i), from: face(order[k]!), target: 0, weight: WEIGHT.flush }]
        : []))
    })
  }

  /**
   * Calls back with every pair where `i` ends before `j` starts, or a little inside it (a groove).
   * Sharing just an edge counts: a shelf that starts where the leg beside it ends goes on doing so.
   */
  private facing(found: (i: number, j: number, gap: number) => void): void {
    const others = AXES.filter(axis => axis !== this.axis)
    this.boxes.forEach((a, i) => this.boxes.forEach((b, j) => {
      const shared = others.map(axis => overlapOn(a, b, axis))
      if (i === j || Math.min(...shared) < -SAME_PLANE_MM || Math.max(...shared) < MIN_SHARED_MM)
        return
      const gap = b.min[this.axis] - a.max[this.axis]
      const thinner = Math.min(sizeOf(this.before[i]!)[this.axis], sizeOf(this.before[j]!)[this.axis])
      const meets = Math.abs(gap) < SAME_PLANE_MM || Math.min(...shared) >= MIN_SHARED_MM
      if (meets && gap > -Math.max(SAME_PLANE_MM, thinner / 2))
        found(i, j, gap)
    }))
  }

  private joinFaces(): Blocks {
    const blocks = new Blocks(this.boxes.length * 2)
    this.before.forEach((_, i) => {
      if (!this.soft(i))
        blocks.join(near(i), far(i), this.growth(i))
    })
    this.limits(-1).forEach(face => blocks.hold(face))
    this.facing((i, j, gap) => {
      if (Math.abs(gap) < SAME_PLANE_MM)
        blocks.join(far(i), near(j), 0)
    })

    return blocks
  }
}

/** Faces that can only move together, because they touch or have a material's thickness between them. */
class Blocks {
  /** Another face of the block, and how much more than it this one moves. */
  private readonly links: Array<[to: Face, by: number]>
  /** Stands for what never moves: the floor, the wall… */
  private readonly ground: Face

  constructor(faces: number) {
    this.ground = faces
    this.links = Array.from({ length: faces + 1 }, (_, face): [Face, number] => [face, 0])
  }

  /** `b` moves `by` more than `a`; ignored when they're already tied some other way. */
  join(a: Face, b: Face, by: number): void {
    const [from, to] = [this.root(a), this.root(b)]
    if (from[0] !== to[0])
      this.links[to[0]] = [from[0], from[1] + by - to[1]]
  }

  /** The face stays where it is. */
  hold(face: Face): void {
    this.join(this.ground, face, 0)
  }

  /** The block a face is in. */
  of(face: Face): number {
    return this.root(face)[0]
  }

  /** How much each face moves to leave the least weighted square error. */
  solve(wishes: Wish[]): number[] {
    const roots = this.links.map((_, face) => this.root(face))
    const numbers = new Map([...new Set(roots.map(([root]) => root))].map((root, i) => [root, i]))
    const matrix = Array.from(numbers, () => new Float64Array(numbers.size))
    const right = new Float64Array(numbers.size)
    const row = (face: Face) => numbers.get(roots[face]![0])!

    // What stays where it is only shows in the differences, so any firm hold will do...
    matrix[row(this.ground)]![row(this.ground)] = 1
    for (const { face, from = this.ground, sum, target, weight } of wishes) {
      const terms = sum ? [[face, 1], [from, 1], [this.ground, -2]] as const : [[face, 1], [from, -1]] as const
      const known = terms.reduce((total, [of, sign]) => total + sign * roots[of]![1], 0)
      for (const [of, sign] of terms) {
        right[row(of)]! += weight * sign * (target - known)
        for (const [other, otherSign] of terms)
          matrix[row(of)]![row(other)]! += weight * sign * otherSign
      }
    }

    const moves = solveSymmetric(matrix, right)
    const still = moves[row(this.ground)]! + roots[this.ground]![1]

    return roots.map(([root, by]) => moves[numbers.get(root)!]! + by - still)
  }

  private root(face: Face): [root: Face, by: number] {
    const [to, by] = this.links[face]!
    if (to === face)
      return [face, 0]
    const [root, more] = this.root(to)
    this.links[face] = [root, by + more]

    return [root, by + more]
  }
}

/** It stands in front of the furniture. */
function isFront(part: FurniturePart): boolean {
  return part.role === 'door' || part.role === 'drawer_front'
}

/** Axes along which this part can be cut to another size; hardware is as big as it comes. */
function softAxes(part: FurniturePart, materials: Map<number, Material>): PartAxis[] {
  const spec = MaterialSpec.of(materials.get(part.material_id))
  return spec.material && !spec.isCuttable ? [] : stretchableAxes(part, spec)
}

/** Corners that were closed at an angle are cut again for the new widths. */
function mitred(before: FurniturePart[], after: FurniturePart[], materials: Map<number, Material>): FurniturePart[] {
  const parts = [...after]
  before.forEach((a, i) => {
    for (let j = i + 1; j < before.length; j++) {
      const b = before[j]!
      if (!a.cuts.length || !b.cuts.length || (sameSize(a, parts[i]!) && sameSize(b, parts[j]!)))
        continue
      const joined = MiterJoin.between(a, b, materials)?.apply()
      if (!joined || !sameCuts(joined[0], a) || !sameCuts(joined[1], b))
        continue
      const again = MiterJoin.between(parts[i]!, parts[j]!, materials)?.apply()
      if (again)
        [parts[i], parts[j]] = again
    }
  })

  return parts
}

function sameCuts(a: FurniturePart, b: FurniturePart): boolean {
  return a.cuts.every(cut => b.cuts.some(c => c.end === cut.end && c.long_side === cut.long_side && Math.abs(c.angle_deg - cut.angle_deg) < 0.1))
}

function sameSize(a: FurniturePart, b: FurniturePart): boolean {
  return SIZE.every(size => a[size] === b[size])
}

function differs(a: FurniturePart, b: FurniturePart): boolean {
  return !sameSize(a, b) || POSITION.some(position => a[position] !== b[position])
}

/** `matrix · x = right` for a symmetric positive matrix, by Cholesky. */
function solveSymmetric(matrix: Float64Array[], right: Float64Array): Float64Array {
  const count = right.length
  for (let i = 0; i < count; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = matrix[i]![j]!
      for (let k = 0; k < j; k++)
        sum -= matrix[i]![k]! * matrix[j]![k]!
      matrix[i]![j] = i === j ? Math.sqrt(Math.max(sum, 1e-12)) : sum / matrix[j]![j]!
    }
  }

  const result = Float64Array.from(right)
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < i; k++)
      result[i]! -= matrix[i]![k]! * result[k]!
    result[i]! /= matrix[i]![i]!
  }
  for (let i = count - 1; i >= 0; i--) {
    for (let k = i + 1; k < count; k++)
      result[i]! -= matrix[k]![i]! * result[k]!
    result[i]! /= matrix[i]![i]!
  }

  return result
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
