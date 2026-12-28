import type { Point, Rect } from './geometry'
import type { FreeWall, Opening, Room, WallSide } from '@/types'
import { Footprint } from './geometry'

/** Rooms draw their own walls this thick, inside their rectangle (two rooms side by side get a double wall). */
export const WALL_THICKNESS_MM = 60

/**
 * One of the four walls of a room. Positions along the wall are absolute plan
 * coordinates (X for the top and bottom walls, Z for the left and right ones);
 * openings are placed by their offset from the wall's start.
 */
export class Wall {
  readonly room: Room
  readonly side: WallSide

  constructor(room: Room, side: WallSide) {
    this.room = room
    this.side = side
  }

  /** Top and bottom walls run along X. */
  get horizontal(): boolean {
    return this.side === 'top' || this.side === 'bottom'
  }

  get length(): number {
    return this.horizontal ? this.room.width_mm : this.room.depth_mm
  }

  /** Where the wall starts along its own direction (min X or min Z). */
  get start(): number {
    return this.horizontal ? this.room.x_mm : this.room.z_mm
  }

  get end(): number {
    return this.start + this.length
  }

  /** The room's edge the wall stands on (a Z for horizontal walls, an X for vertical ones). */
  get line(): number {
    switch (this.side) {
      case 'top': return this.room.z_mm
      case 'bottom': return this.room.z_mm + this.room.depth_mm
      case 'left': return this.room.x_mm
      case 'right': return this.room.x_mm + this.room.width_mm
    }
  }

  /** Unit vector pointing into the room. */
  get inward(): Point {
    switch (this.side) {
      case 'top': return { x: 0, z: 1 }
      case 'bottom': return { x: 0, z: -1 }
      case 'left': return { x: 1, z: 0 }
      case 'right': return { x: -1, z: 0 }
    }
  }

  /** +1 when going into the room increases the coordinate across the wall. */
  get sign(): 1 | -1 {
    return this.side === 'top' || this.side === 'left' ? 1 : -1
  }

  /** The face furniture leans against. */
  get innerLine(): number {
    return this.line + this.sign * WALL_THICKNESS_MM
  }

  /** Rotation that makes furniture face into the room with its back on this wall. */
  get facingDeg(): number {
    switch (this.side) {
      case 'top': return 0
      case 'bottom': return 180
      case 'left': return 90
      case 'right': return -90
    }
  }

  /** A point given by a position along the wall and a coordinate across it. */
  point(along: number, across: number): Point {
    return this.horizontal ? { x: along, z: across } : { x: across, z: along }
  }

  /** The wall's slab on the plan. */
  rect(): Rect {
    const a = this.line
    const b = this.innerLine
    const [min, max] = [Math.min(a, b), Math.max(a, b)]

    return this.horizontal
      ? { minX: this.start, maxX: this.end, minZ: min, maxZ: max }
      : { minX: min, maxX: max, minZ: this.start, maxZ: this.end }
  }

  /** The same wall seen from the neighbouring room: same line, facing the other way, overlapping along it. */
  backToBack(other: Wall): boolean {
    return other.room.uid !== this.room.uid
      && other.horizontal === this.horizontal
      && other.sign !== this.sign
      && Math.abs(other.line - this.line) <= 1
      && other.start < this.end - 1
      && this.start < other.end - 1
  }

  /** Distance from a point to the wall's inner face, positive inside the room. */
  distanceInside(point: Point): number {
    const across = this.horizontal ? point.z : point.x
    return (across - this.innerLine) * this.sign
  }

  /** Whether a position along the wall falls within its inner span (between the side walls). */
  spans(along: number, margin = 0): boolean {
    return along >= this.start + WALL_THICKNESS_MM + margin && along <= this.end - WALL_THICKNESS_MM - margin
  }
}

/** Loose walls stand on their own, so they're as thick as the double wall between two rooms. */
export const FREE_WALL_THICKNESS_MM = 2 * WALL_THICKNESS_MM

/** A loose wall as geometry: straight between two points, at any angle. */
export class LooseWall {
  readonly wall: FreeWall

  constructor(wall: FreeWall) {
    this.wall = wall
  }

  get uid(): string {
    return this.wall.uid
  }

  get from(): Point {
    return { x: this.wall.x1_mm, z: this.wall.z1_mm }
  }

  get to(): Point {
    return { x: this.wall.x2_mm, z: this.wall.z2_mm }
  }

  get length(): number {
    return Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z)
  }

  /** Turn about the vertical axis that lays local X along the wall. */
  get rotationDeg(): number {
    return (Math.atan2(this.from.z - this.to.z, this.to.x - this.from.x) * 180) / Math.PI
  }

  footprint(): Footprint {
    const center = { x: (this.from.x + this.to.x) / 2, z: (this.from.z + this.to.z) / 2 }
    return new Footprint(center, this.length, FREE_WALL_THICKNESS_MM, this.rotationDeg)
  }
}

/**
 * A door, window or passage, located on the wall of the room that declares it.
 * It also cuts the back-to-back wall of the neighbouring room, and a door
 * swings into one of the two sides.
 */
export class WallOpening {
  readonly opening: Opening
  readonly wall: Wall

  constructor(opening: Opening, wall: Wall) {
    this.opening = opening
    this.wall = wall
  }

  get uid(): string {
    return this.opening.uid
  }

  get kind(): Opening['kind'] {
    return this.opening.kind
  }

  /** Along the wall, absolute. */
  get from(): number {
    return this.wall.start + this.opening.offset_mm
  }

  get to(): number {
    return this.from + this.opening.width_mm
  }

  get bottom(): number {
    return this.opening.kind === 'window' ? this.opening.sill_mm : 0
  }

  get top(): number {
    return this.bottom + this.opening.height_mm
  }

  /** Into which side the leaf opens: the declaring room (inward) or the other side. */
  get swingSign(): 1 | -1 {
    return this.opening.swing === 'inward' ? this.wall.sign : (-this.wall.sign as 1 | -1)
  }

  /** The face the leaf rests on when open: the declaring room's inner face, or the neighbour's. */
  get swingFace(): number {
    return this.opening.swing === 'inward' ? this.wall.innerLine : this.wall.line - this.wall.sign * WALL_THICKNESS_MM
  }

  /** Hinge position along the wall. */
  get hingeAt(): number {
    return this.opening.hinge === 'start' ? this.from : this.to
  }

  /**
   * The door leaf: hinge point, tip when closed (across the opening) and tip
   * when open 90° (into the swing side). Null for windows and passages.
   */
  leaf(): { hinge: Point, closed: Point, open: Point, radius: number } | null {
    if (this.kind !== 'door')
      return null

    const face = this.swingFace
    const width = this.opening.width_mm
    const toward = this.opening.hinge === 'start' ? 1 : -1

    return {
      hinge: this.wall.point(this.hingeAt, face),
      closed: this.wall.point(this.hingeAt + toward * width, face),
      open: this.wall.point(this.hingeAt, face + this.swingSign * width),
      radius: width,
    }
  }

  /** Floor the door leaf sweeps (the square around its arc). Null for windows and passages. */
  swingZone(): Footprint | null {
    if (this.kind !== 'door')
      return null

    return this.zone(this.swingFace, this.swingSign, this.opening.width_mm)
  }

  /** Floor that must stay free to walk through, `depth` mm on the side of the wall `sign` points to. */
  approachZone(sign: 1 | -1, depth = 600): Footprint {
    const face = sign === this.wall.sign ? this.wall.innerLine : this.wall.line - this.wall.sign * WALL_THICKNESS_MM
    return this.zone(face, sign, depth)
  }

  private zone(face: number, sign: 1 | -1, depth: number): Footprint {
    const along = (this.from + this.to) / 2
    const across = face + (sign * depth) / 2
    const center = this.wall.point(along, across)
    const [width, height] = this.wall.horizontal ? [this.opening.width_mm, depth] : [depth, this.opening.width_mm]

    return new Footprint(center, width, height, 0)
  }
}
