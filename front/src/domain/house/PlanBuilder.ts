import type { Point, Rect } from './geometry'
import type { HouseDocument } from './HouseDocument'
import type { FreeWall, Opening, OpeningKind, Room, WallSide } from '@/types'
import { uid } from '@/lib/format'
import { rectOf, rectsOverlap } from './geometry'
import { fitOpening } from './HouseDocument'
import { DEFAULT_CEILING_MM } from './Lighting'
import { LooseWall, WALL_THICKNESS_MM, Wall } from './Wall'
import { clamp } from '@/lib/numbers'
import { LIMITS } from '@/engine/rules'

export const MIN_ROOM_MM = 500
const MIN_WALL_MM = 100
/** Wall ends this close to another wall reach it (they're usually drawn to its face, not its middle). */
const REACH_MM = 130
const SIDES: WallSide[] = ['top', 'bottom', 'left', 'right']

type Span = [from: number, to: number]
/** Straight stretch of wall along a line: X runs along horizontal ones, Z along vertical ones. */
interface Stretch { line: number, from: number, to: number }

/** A place on a wall: on a side of a room, at `along` (mm from the side's start), or on a loose wall. */
export type WallSpot
  = | { kind: 'room', roomUid: string, side: WallSide, along: number }
    | { kind: 'loose', wallUid: string }

/** What a building action did, or why it couldn't. */
export type BuildResult
  = | { ok: true, rooms: Room[], walls: FreeWall[] }
    | { ok: false, reason: string }

/**
 * Builds a house by drawing on the plan. Rooms are rectangles with their own
 * four walls, so whatever is drawn ends up as rectangles: walls that close a
 * rectangle become a room, and one that divides a room (or closes a corner
 * of it) splits it in rooms, joined by open passages when what's left isn't a
 * rectangle. Walls that close nothing stay as loose walls.
 */
export class PlanBuilder {
  private readonly doc: HouseDocument

  constructor(doc: HouseDocument) {
    this.doc = doc
  }

  /** Why a room can't be drawn from corner to corner, or null when it can. */
  roomProblem(a: Point, b: Point): string | null {
    const rect = rectBetween(a, b)
    if (width(rect) < MIN_ROOM_MM || depth(rect) < MIN_ROOM_MM)
      return 'Um cômodo precisa ter pelo menos 50 cm de cada lado.'

    const touched = this.doc.data.rooms.filter(r => rectsOverlap(rect, rectOfRoom(r), 1))
    if (!touched.length)
      return null
    if (touched.length > 1 || !contains(rectOfRoom(touched[0]!), rect))
      return 'O cômodo passa por cima de outro.'
    if (same(rectOfRoom(touched[0]!), rect))
      return 'Já existe um cômodo aí.'

    return leftovers(rectOfRoom(touched[0]!), rect) ? null : 'Sobraria uma faixa com menos de 50 cm. Encoste na parede ou afaste mais.'
  }

  drawRoom(a: Point, b: Point): BuildResult {
    const problem = this.roomProblem(a, b)
    if (problem)
      return { ok: false, reason: problem }

    return { ok: true, rooms: [this.enclose(rectBetween(a, b))], walls: [] }
  }

  /** Walls lower than the ceiling, and angled ones, never close a room. */
  drawWall(a: Point, b: Point, height = this.ceiling()): BuildResult {
    if (Math.hypot(b.x - a.x, b.z - a.z) < MIN_WALL_MM)
      return { ok: false, reason: 'Arraste para desenhar a parede.' }

    const horizontal = Math.abs(a.z - b.z) < 1
    if (!horizontal && Math.abs(a.x - b.x) >= 1)
      return { ok: true, rooms: [], walls: [this.doc.addWall({ x1_mm: a.x, z1_mm: a.z, x2_mm: b.x, z2_mm: b.z, height_mm: height })] }

    const line = horizontal ? a.z : a.x
    const ends = horizontal ? [a.x, b.x] : [a.z, b.z]
    const drawn: Span = [Math.min(...ends), Math.max(...ends)]
    // Where a room already has its wall there's nothing to add...
    const standing = [...this.edges(horizontal), ...this.looseStretches(horizontal)].filter(e => Math.abs(e.line - line) <= WALL_THICKNESS_MM)
    const pieces = subtract(drawn, standing.map(e => [e.from, e.to])).filter(([from, to]) => to - from >= MIN_WALL_MM)
    if (!pieces.length)
      return { ok: false, reason: 'Já existe uma parede aí.' }

    const walls = pieces.map(span => this.doc.addWall({ ...endsOf(horizontal, line, span), height_mm: height }))
    const rooms = this.closeRooms()

    return { ok: true, rooms, walls: walls.filter(w => this.doc.looseWall(w.uid)) }
  }

  /** A door, window or passage where the wall was clicked. */
  placeOpening(spot: WallSpot, kind: OpeningKind): { opening: Opening, roomUid: string } | null {
    if (spot.kind !== 'room' || this.openingAt(spot))
      return null

    const opening = this.doc.addOpeningAt(spot.roomUid, spot.side, kind, spot.along)
    return opening && { opening, roomUid: spot.roomUid }
  }

  /**
   * Knocks down what was clicked: an opening is walled up again, a loose wall goes
   * away, and a room's wall opens from floor to ceiling, along the stretch it
   * shares with the room next to it or, on an outer wall, all along.
   */
  demolish(spot: WallSpot): boolean {
    if (spot.kind === 'loose') {
      this.doc.removeWall(spot.wallUid)
      return true
    }

    const found = this.openingAt(spot)
    if (found) {
      this.doc.removeOpening(found.roomUid, found.opening.uid)
      return true
    }

    const stretch = this.wallStretch(spot)
    if (!stretch)
      return false

    this.openWall(stretch.wall, [stretch.from, stretch.to])
    return true
  }

  /** The stretch `demolish` would open, in plan coordinates along the wall. */
  wallStretch(spot: WallSpot): { wall: Wall, from: number, to: number } | null {
    const room = spot.kind === 'room' ? this.doc.room(spot.roomUid) : undefined
    if (spot.kind !== 'room' || !room)
      return null

    const wall = new Wall(room, spot.side)
    const at = wall.start + spot.along
    const neighbour = this.walls().find(w => w.backToBack(wall) && at >= w.start && at <= w.end)
    const from = Math.max(wall.start, neighbour?.start ?? -Infinity) + WALL_THICKNESS_MM
    const to = Math.min(wall.end, neighbour?.end ?? Infinity) - WALL_THICKNESS_MM

    return to - from >= LIMITS.opening_min_mm ? { wall, from, to } : null
  }

  /** The opening at a spot, declared by this room or by the one behind the wall. */
  openingAt(spot: WallSpot): { opening: Opening, roomUid: string } | null {
    const room = spot.kind === 'room' ? this.doc.room(spot.roomUid) : undefined
    if (spot.kind !== 'room' || !room)
      return null

    const wall = new Wall(room, spot.side)
    const at = wall.start + spot.along
    for (const other of [wall, ...this.walls().filter(w => w.backToBack(wall))]) {
      const opening = other.room.openings.find(o => o.wall === other.side && at >= other.start + o.offset_mm && at <= other.start + o.offset_mm + o.width_mm)
      if (opening)
        return { opening, roomUid: other.room.uid }
    }

    return null
  }

  /** The wall nearest to a point of the plan, within `tolerance` mm. */
  wallNear(point: Point, tolerance: number): WallSpot | null {
    let best: { spot: WallSpot, distance: number } | null = null
    const offer = (spot: WallSpot, distance: number) => {
      if (distance <= tolerance && (!best || distance < best.distance))
        best = { spot, distance }
    }

    for (const wall of this.walls()) {
      const [along, across] = wall.horizontal ? [point.x, point.z] : [point.z, point.x]
      if (along < wall.start || along > wall.end)
        continue
      const middle = (wall.line + wall.innerLine) / 2
      offer({ kind: 'room', roomUid: wall.room.uid, side: wall.side, along: along - wall.start }, Math.abs(across - middle))
    }
    for (const wall of this.doc.data.walls)
      offer({ kind: 'loose', wallUid: wall.uid }, distanceTo(wall, point))

    return (best as { spot: WallSpot } | null)?.spot ?? null
  }

  /**
   * Pushes or pulls a room's wall to a new line, taking along the rooms on the
   * other side of it. Stops at the smallest room size; false when it would run over another room.
   */
  moveWall(roomUid: string, side: WallSide, line: number): boolean {
    const room = this.doc.room(roomUid)
    if (!room)
      return false

    const moving = [new Wall(room, side)]
    for (const wall of moving)
      moving.push(...this.walls().filter(w => w.backToBack(wall) && !moving.some(m => m.room.uid === w.room.uid && m.side === w.side)))

    const lower = Math.max(...moving.filter(w => w.sign < 0).map(w => farLine(w) + MIN_ROOM_MM), -Infinity)
    const upper = Math.min(...moving.filter(w => w.sign > 0).map(w => farLine(w) - MIN_ROOM_MM), Infinity)
    const target = Math.round(clamp(line, lower, upper))

    const moved = new Map(moving.map(w => [w.room.uid, withLine(rectOfRoom(w.room), w.side, target)]))
    const rects = this.doc.data.rooms.map(r => moved.get(r.uid) ?? rectOfRoom(r))
    if (rects.some((a, i) => moved.has(this.doc.data.rooms[i]!.uid) && rects.some((b, j) => i !== j && rectsOverlap(a, b, 1))))
      return false

    for (const wall of moving)
      reshape(wall.room, moved.get(wall.room.uid)!)

    return true
  }

  private ceiling(): number {
    return this.doc.data.rooms[0]?.height_mm ?? DEFAULT_CEILING_MM
  }

  private walls(): Wall[] {
    return this.doc.data.rooms.flatMap(room => SIDES.map(side => new Wall(room, side)))
  }

  private edges(horizontal: boolean): Stretch[] {
    return this.walls().filter(w => w.horizontal === horizontal).map(w => ({ line: w.line, from: w.start, to: w.end }))
  }

  private looseStretches(horizontal: boolean): Stretch[] {
    return this.doc.data.walls.flatMap(w => stretchOf(w, horizontal) ?? [])
  }

  /** Turns every rectangle the loose walls close (with the help of the rooms' walls) into a room, smallest first. */
  private closeRooms(): Room[] {
    const created: Room[] = []
    for (let i = 0; i < 20; i++) {
      const rect = this.closedRect()
      if (!rect)
        break
      created.push(this.enclose(rect))
    }

    return created.filter(room => this.doc.room(room.uid))
  }

  private closedRect(): Rect | null {
    const full = (w: FreeWall) => w.height_mm >= this.ceiling() - 1
    const loose = (horizontal: boolean) => this.doc.data.walls.filter(full).flatMap(w => stretchOf(w, horizontal) ?? [])
    const rows = [...this.edges(true), ...loose(true)]
    const columns = [...this.edges(false), ...loose(false)]
    const zs = lines(rows)
    const xs = lines(columns)
    const looseRows = loose(true)
    const looseColumns = loose(false)
    let best: Rect | null = null

    for (const [i, minX] of xs.entries()) {
      for (const maxX of xs.slice(i + 1)) {
        if (maxX - minX < MIN_ROOM_MM)
          continue
        const closed = zs.filter(z => covered(rows, z, [minX, maxX]))
        for (const [j, minZ] of closed.entries()) {
          for (const maxZ of closed.slice(j + 1)) {
            const rect = { minX, minZ, maxX, maxZ }
            if (maxZ - minZ < MIN_ROOM_MM || (best && area(rect) >= area(best)))
              continue
            const walled = covered(columns, minX, [minZ, maxZ]) && covered(columns, maxX, [minZ, maxZ])
            const drawn = [minZ, maxZ].some(z => touches(looseRows, z, [minX, maxX])) || [minX, maxX].some(x => touches(looseColumns, x, [minZ, maxZ]))
            if (walled && drawn && !this.roomProblem({ x: minX, z: minZ }, { x: maxX, z: maxZ }))
              best = rect
          }
        }
      }
    }

    return best
  }

  /** Makes a room of a rectangle that is empty or inside one room, which is cut around it. */
  private enclose(rect: Rect): Room {
    const outer = this.doc.data.rooms.find(r => rectsOverlap(rect, rectOfRoom(r), 1))
    this.absorbWalls(rect)
    const model = outer ?? this.doc.data.rooms.at(-1)
    const room = this.doc.addRoom({
      name: this.nextName(),
      purpose: 'other',
      ...placeOf(rect),
      height_mm: model?.height_mm ?? DEFAULT_CEILING_MM,
      floor_color: model?.floor_color ?? '#d4c4a8',
      floor_texture: model ? model.floor_texture : 'laminate_floor',
      openings: [],
    })
    if (outer)
      this.cutAround(outer, room, rect)

    return this.doc.room(room.uid)!
  }

  /** Leaves `outer` with what `inner` didn't take, handing each door and window to the room that now has its wall. */
  private cutAround(outer: Room, inner: Room, rect: Rect) {
    const whole = rectOfRoom(outer)
    const [first, ...rest] = leftovers(whole, rect)!
    const openings = SIDES.flatMap((side) => {
      const wall = new Wall(outer, side)
      return outer.openings.filter(o => o.wall === side).map(o => ({ opening: { ...o }, side, line: wall.line, at: wall.start + o.offset_mm }))
    })

    outer.openings = []
    Object.assign(outer, placeOf(first!))
    const others = rest.map((piece, i) => this.doc.addRoom({ ...outer, ...placeOf(piece), name: `${outer.name} (${i + 2})`, openings: [] }))
    const pieces = [outer, ...others.map(r => this.doc.room(r.uid)!)]

    for (const { opening, side, line, at } of openings) {
      const middle = at + opening.width_mm / 2
      const heir = [...pieces, this.doc.room(inner.uid)!].find((room) => {
        const wall = new Wall(room, side)
        return Math.abs(wall.line - line) <= 1 && middle >= wall.start && middle <= wall.end
      })
      if (heir)
        heir.openings.push(fitOpening(heir, { ...opening, offset_mm: at - new Wall(heir, side).start }))
    }

    // What's left of the room is still one space, even if it takes several rectangles...
    for (const [i, piece] of pieces.entries()) {
      for (const wall of SIDES.map(side => new Wall(piece, side))) {
        for (const next of pieces.slice(i + 1).flatMap(r => SIDES.map(side => new Wall(r, side)))) {
          if (wall.backToBack(next))
            this.openWall(wall, [Math.max(wall.start, next.start) + WALL_THICKNESS_MM, Math.min(wall.end, next.end) - WALL_THICKNESS_MM])
        }
      }
    }
  }

  /** Opens a stretch of a wall from floor to ceiling, replacing the doors and windows in it. */
  private openWall(wall: Wall, [from, to]: Span) {
    for (const other of [wall, ...this.walls().filter(w => w.backToBack(wall))]) {
      other.room.openings = other.room.openings.filter((o) => {
        const start = other.start + o.offset_mm
        return o.wall !== other.side || start >= to || start + o.width_mm <= from
      })
    }

    const count = Math.ceil((to - from) / LIMITS.opening_max_width_mm)
    const step = (to - from) / count
    if (step < LIMITS.opening_min_mm)
      return
    for (let i = 0; i < count; i++) {
      wall.room.openings.push(fitOpening(wall.room, {
        uid: uid(),
        kind: 'passage',
        wall: wall.side,
        offset_mm: from + i * step - wall.start,
        width_mm: step,
        height_mm: wall.room.height_mm,
        sill_mm: 0,
        hinge: 'start',
        swing: 'inward',
      }))
    }
  }

  /** The new room brings its own walls: loose ones along its border would double them. */
  private absorbWalls(rect: Rect) {
    for (const wall of [...this.doc.data.walls]) {
      for (const horizontal of [true, false]) {
        const stretch = stretchOf(wall, horizontal)
        const [borders, span]: [number[], Span] = horizontal
          ? [[rect.minZ, rect.maxZ], [rect.minX, rect.maxX]]
          : [[rect.minX, rect.maxX], [rect.minZ, rect.maxZ]]
        if (!stretch || !borders.some(b => Math.abs(b - stretch.line) <= 1))
          continue

        const left = subtract([stretch.from, stretch.to], [[span[0] - REACH_MM, span[1] + REACH_MM]])
        if (left.length === 1 && left[0]![0] === stretch.from && left[0]![1] === stretch.to)
          continue
        this.doc.removeWall(wall.uid)
        // Give back the reach: the rest of the wall still starts at the room's corner...
        for (const [from, to] of left) {
          const kept: Span = [from === stretch.from ? from : from - REACH_MM, to === stretch.to ? to : to + REACH_MM]
          this.doc.addWall({ ...endsOf(horizontal, stretch.line, kept), height_mm: wall.height_mm })
        }
      }
    }
  }

  private nextName(): string {
    const names = new Set(this.doc.data.rooms.map(r => r.name))
    let n = this.doc.data.rooms.length + 1
    while (names.has(`Cômodo ${n}`))
      n++

    return `Cômodo ${n}`
  }
}

export function rectBetween(a: Point, b: Point): Rect {
  return { minX: Math.min(a.x, b.x), minZ: Math.min(a.z, b.z), maxX: Math.max(a.x, b.x), maxZ: Math.max(a.z, b.z) }
}

/**
 * What remains of `outer` around `inner`, as up to four rectangles: full-width
 * strips above and below, then what's left on each side. Null when one would be too thin for a room.
 */
function leftovers(outer: Rect, inner: Rect): Rect[] | null {
  const strips = [
    { ...outer, maxZ: inner.minZ },
    { ...outer, minZ: inner.maxZ },
    { minX: outer.minX, maxX: inner.minX, minZ: inner.minZ, maxZ: inner.maxZ },
    { minX: inner.maxX, maxX: outer.maxX, minZ: inner.minZ, maxZ: inner.maxZ },
  ].filter(r => width(r) > 1 && depth(r) > 1)

  return strips.length && strips.every(r => width(r) >= MIN_ROOM_MM && depth(r) >= MIN_ROOM_MM)
    ? strips.sort((a, b) => area(b) - area(a))
    : null
}

/** Gives a room a new rectangle, keeping its doors and windows where they stand. */
function reshape(room: Room, rect: Rect) {
  const dx = rect.minX - room.x_mm
  const dz = rect.minZ - room.z_mm
  Object.assign(room, placeOf(rect))
  room.openings = room.openings.map(o => fitOpening(room, { ...o, offset_mm: o.offset_mm - (o.wall === 'top' || o.wall === 'bottom' ? dx : dz) }))
}

function withLine(rect: Rect, side: WallSide, line: number): Rect {
  const edge = ({ top: 'minZ', bottom: 'maxZ', left: 'minX', right: 'maxX' } as const)[side]
  return { ...rect, [edge]: line }
}

/** The line of the opposite wall. */
function farLine(wall: Wall): number {
  return wall.line + wall.sign * (wall.horizontal ? wall.room.depth_mm : wall.room.width_mm)
}

function stretchOf(wall: FreeWall, horizontal: boolean): Stretch | null {
  const [a, b, from, to] = horizontal
    ? [wall.z1_mm, wall.z2_mm, wall.x1_mm, wall.x2_mm]
    : [wall.x1_mm, wall.x2_mm, wall.z1_mm, wall.z2_mm]

  return Math.abs(a - b) < 1 ? { line: a, from: Math.min(from, to), to: Math.max(from, to) } : null
}

function endsOf(horizontal: boolean, line: number, [from, to]: Span): Pick<FreeWall, 'x1_mm' | 'z1_mm' | 'x2_mm' | 'z2_mm'> {
  return horizontal ? { x1_mm: from, z1_mm: line, x2_mm: to, z2_mm: line } : { x1_mm: line, z1_mm: from, x2_mm: line, z2_mm: to }
}

function lines(stretches: Stretch[]): number[] {
  return [...new Set(stretches.map(s => s.line))].sort((a, b) => a - b)
}

/** Whether walls along `line` leave no gap in the span (ends may stop at the face of a crossing wall). */
function covered(stretches: Stretch[], line: number, [from, to]: Span): boolean {
  const on = stretches.filter(s => Math.abs(s.line - line) <= 1).map((s): Span => [s.from - REACH_MM, s.to + REACH_MM])
  return subtract([from, to], on).length === 0
}

function touches(stretches: Stretch[], line: number, [from, to]: Span): boolean {
  return stretches.some(s => Math.abs(s.line - line) <= 1 && Math.min(s.to, to) - Math.max(s.from, from) >= MIN_WALL_MM)
}

function subtract(span: Span, holes: Span[]): Span[] {
  return holes.reduce<Span[]>((left, [from, to]) => left.flatMap(([a, b]): Span[] => {
    if (to <= a || from >= b)
      return [[a, b]]
    return ([[a, from], [to, b]] as Span[]).filter(([start, end]) => end - start > 0.5)
  }), [span])
}

function distanceTo(wall: FreeWall, point: Point): number {
  const { from, to, length } = new LooseWall(wall)
  const t = Math.min(Math.max(((point.x - from.x) * (to.x - from.x) + (point.z - from.z) * (to.z - from.z)) / (length * length || 1), 0), 1)
  return Math.hypot(point.x - from.x - t * (to.x - from.x), point.z - from.z - t * (to.z - from.z))
}

const rectOfRoom = (room: Room) => rectOf(room.x_mm, room.z_mm, room.width_mm, room.depth_mm)
const width = (rect: Rect) => rect.maxX - rect.minX
const depth = (rect: Rect) => rect.maxZ - rect.minZ
const area = (rect: Rect) => width(rect) * depth(rect)
const placeOf = (rect: Rect) => ({ x_mm: rect.minX, z_mm: rect.minZ, width_mm: width(rect), depth_mm: depth(rect) })
const contains = (outer: Rect, inner: Rect) => inner.minX >= outer.minX - 1 && inner.maxX <= outer.maxX + 1 && inner.minZ >= outer.minZ - 1 && inner.maxZ <= outer.maxZ + 1
const same = (a: Rect, b: Rect) => contains(a, b) && contains(b, a)
