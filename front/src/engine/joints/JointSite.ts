import type { Context } from '../context'
import type { Contact } from '../geometry'
import type { Axis, Box, FastenerKind, FastenerMarker, Joint, Level, Vec3 } from '../types'
import type { MaterialSpec } from '@/domain/material'
import type { FurniturePart } from '@/types'
import { jointKey } from '@/domain/furniture'
import { CONTACT_TOLERANCE_MM, extent, planeAxes, spread, spreadCount, thicknessAxis } from '../geometry'
import { RULES } from '../rules'

/** Panels this thin (backs, drawer bottoms) are nailed or fitted in a groove, never screwed into. */
export const THIN_PANEL_MM = RULES.thin_sheet_mm

/** Fasteners driven through `through` into `into`; `dir` points from the first into the second along the contact axis. */
export interface Direction {
  through: FurniturePart
  throughBox: Box
  throughSpec: MaterialSpec
  into: FurniturePart
  intoBox: Box
  intoSpec: MaterialSpec
  dir: 1 | -1
}

export function at(values: Partial<Record<Axis, number>>): Vec3 {
  return [values[0] ?? 0, values[1] ?? 0, values[2] ?? 0]
}

const LEVELS: Level[] = ['ok', 'info', 'warning', 'error']

export function worstLevel(levels: Level[]): Level {
  return LEVELS[Math.max(0, ...levels.map(level => LEVELS.indexOf(level)))]!
}

/** Only alike metals weld together, and aluminium takes more than a home workshop has. */
export function canWeld(a: MaterialSpec, b: MaterialSpec): boolean {
  return a.isMetal && b.isMetal && a.family === b.family && a.family !== 'aluminum'
}

/** A joint with the optional fields filled with "nothing yet". */
export function joint(fields: Omit<Joint, 'extras' | 'markers' | 'level' | 'notes' | 'fastener'> & Partial<Joint>): Joint {
  return { fastener: null, extras: [], markers: [], level: 'ok', notes: [], ...fields }
}

/**
 * Two touching parts seen from the joint's point of view: which faces touch,
 * what each part is made of, which way fasteners can go and where they line up.
 */
export class JointSite {
  readonly contact: Contact
  readonly ctx: Context
  readonly key: string
  readonly A: Box
  readonly B: Box
  readonly specA: MaterialSpec
  readonly specB: MaterialSpec

  constructor(contact: Contact, ctx: Context) {
    this.contact = contact
    this.ctx = ctx
    this.key = jointKey(contact.a.uid, contact.b.uid)
    this.A = ctx.boxes.get(contact.a.uid)!
    this.B = ctx.boxes.get(contact.b.uid)!
    this.specA = ctx.specs.get(contact.a.uid)!
    this.specB = ctx.specs.get(contact.b.uid)!
  }

  get a(): FurniturePart {
    return this.contact.a
  }

  get b(): FurniturePart {
    return this.contact.b
  }

  get axis(): Axis {
    return this.contact.axis
  }

  /** Coordinate of the contact plane along the contact axis. */
  get plane(): number {
    return this.contact.patch.min[this.axis]
  }

  /** The patch's longer in-plane axis (fasteners line up along it) and the shorter one. */
  get long(): Axis {
    const [u, v] = planeAxes(this.axis)

    return extent(this.contact.patch, u) >= extent(this.contact.patch, v) ? u : v
  }

  get short(): Axis {
    return planeAxes(this.axis).find(a => a !== this.long)!
  }

  get length(): number {
    return extent(this.contact.patch, this.long)
  }

  get bothMetal(): boolean {
    return this.specA.isMetal && this.specB.isMetal
  }

  get hasMetal(): boolean {
    return this.specA.isMetal || this.specB.isMetal
  }

  get hasGlass(): boolean {
    return this.specA.isGlass || this.specB.isGlass
  }

  get bothWood(): boolean {
    return !this.hasMetal && !this.hasGlass
  }

  /** The contact plane is one of the part's big faces (not its edge). Bars have no "face": any side counts. */
  faceOf(box: Box, spec: MaterialSpec): boolean {
    return spec.isBar ? this.crossAxisOfBar(box) : thicknessAxis(box) === this.axis
  }

  get faceA(): boolean {
    return this.faceOf(this.A, this.specA)
  }

  get faceB(): boolean {
    return this.faceOf(this.B, this.specB)
  }

  /** A thin wooden panel (back, drawer bottom) lying with its face on the contact. */
  thin(box: Box, spec: MaterialSpec): boolean {
    return !spec.isBar && !spec.isMetal && !spec.isGlass && extent(box, thicknessAxis(box)) <= THIN_PANEL_MM
  }

  /** A tube or profile touching with its (open) end: nothing can be screwed into it there. */
  get barEnd(): boolean {
    return (this.specA.isBar && !this.crossAxisOfBar(this.A)) || (this.specB.isBar && !this.crossAxisOfBar(this.B))
  }

  get fromA(): Direction {
    return { through: this.a, throughBox: this.A, throughSpec: this.specA, into: this.b, intoBox: this.B, intoSpec: this.specB, dir: this.contact.side }
  }

  get fromB(): Direction {
    return { through: this.b, throughBox: this.B, throughSpec: this.specB, into: this.a, intoBox: this.A, intoSpec: this.specA, dir: -this.contact.side as 1 | -1 }
  }

  /**
   * Which part screws go through: metal into wood, a face into an edge, the
   * thinner of two faces. Null for two edges meeting (nothing to go through).
   */
  direction(): Direction | null {
    if (this.specA.isMetal !== this.specB.isMetal)
      return this.specA.isMetal ? this.fromA : this.fromB
    if (this.bothMetal)
      return this.wall(this.A, this.specA) <= this.wall(this.B, this.specB) ? this.fromA : this.fromB

    if (this.faceA && !this.faceB)
      return this.fromA
    if (this.faceB && !this.faceA)
      return this.fromB
    if (this.faceA && this.faceB)
      return extent(this.A, this.axis) <= extent(this.B, this.axis) ? this.fromA : this.fromB

    return null
  }

  /** Material a fastener crosses before reaching the other part: a bar's wall, or the whole panel. */
  wall(box: Box, spec: MaterialSpec): number {
    return spec.isBar ? spec.wall : extent(box, this.axis)
  }

  /** Positions along the joint: every `spacing` mm keeping `edge` mm from the ends, or exactly `count` of them. */
  positions(spacing: number, edge: number, min = 2, count: number | null = null): number[] {
    const start = this.contact.patch.min[this.long]
    const end = this.contact.patch.max[this.long]

    return count === null ? spread(start, end, spacing, edge, min) : spreadCount(start, end, count, edge)
  }

  /** Fastener markers at `positions`, running from `from` to `to` along the contact axis. */
  line(positions: number[], from: number, to: number, kind: FastenerKind, radius: number): FastenerMarker[] {
    const patch = this.contact.patch
    const mid = (patch.min[this.short] + patch.max[this.short]) / 2

    return positions.map(p => ({
      kind,
      radius,
      head: at({ [this.axis]: from, [this.long]: p, [this.short]: mid }),
      tip: at({ [this.axis]: to, [this.long]: p, [this.short]: mid }),
    }))
  }

  /** Whether a head at `coordinate` along the contact axis would show on the outside of the furniture. */
  isExterior(coordinate: number): boolean {
    const bounds = this.ctx.bounds
    // The underside (Y min) does not show...
    const faces = this.axis === 1 ? [bounds.max[1]] : this.axis === 2 ? [bounds.max[2]] : [bounds.min[0], bounds.max[0]]

    return faces.some(f => Math.abs(f - coordinate) <= CONTACT_TOLERANCE_MM)
  }

  /** Common identity fields of the joint. */
  get base(): Pick<Joint, 'id' | 'key' | 'a' | 'b' | 'contact'> {
    return {
      id: this.key,
      key: this.key,
      a: this.a.uid,
      b: this.b.uid,
      contact: { axis: this.axis, patch: this.contact.patch },
    }
  }

  private crossAxisOfBar(box: Box): boolean {
    const lengthAxis = ([0, 1, 2] as Axis[]).reduce((best, axis) => (extent(box, axis) > extent(box, best) ? axis : best), 0 as Axis)

    return lengthAxis !== this.axis
  }
}
