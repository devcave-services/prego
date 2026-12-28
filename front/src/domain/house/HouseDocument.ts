import type { FloorPlan } from './FloorPlan'
import type { FreeWall, Furniture, HouseInput, HouseLight, Opening, OpeningKind, Placement, Room, WallSide } from '@/types'
import { uid } from '@/lib/format'
import { normalizeAngle } from './geometry'
import { isFlush, LIGHT_LIMITS } from './Lighting'
import { WALL_THICKNESS_MM } from './Wall'

const OPENING_DEFAULTS: Record<OpeningKind, Pick<Opening, 'width_mm' | 'height_mm' | 'sill_mm'>> = {
  door: { width_mm: 800, height_mm: 2100, sill_mm: 0 },
  window: { width_mm: 1200, height_mm: 1200, sill_mm: 1000 },
  passage: { width_mm: 1000, height_mm: 2100, sill_mm: 0 },
}

export const DEFAULT_CEILING_MM = 2700

/** What the API accepts for a door, window or passage (mm). */
export const OPENING_LIMITS = { minSize: 200, maxWidth: 6000, maxHeight: 3500, maxSill: 3000 } as const

/**
 * The editing operations on one house draft, changing it in place and keeping
 * it valid for the API: openings stay within their wall and under the
 * ceiling, and removing a room unlinks the furniture that was in it.
 *
 * Wraps the (reactive) draft; build a new one when the draft is replaced.
 */
export class HouseDocument {
  readonly data: HouseInput

  constructor(data: HouseInput) {
    this.data = data
  }

  room(uid: string | null | undefined): Room | undefined {
    return uid ? this.data.rooms.find(r => r.uid === uid) : undefined
  }

  placement(uid: string | null | undefined): Placement | undefined {
    return uid ? this.data.placements.find(p => p.uid === uid) : undefined
  }

  opening(roomUid: string, openingUid: string): Opening | undefined {
    return this.room(roomUid)?.openings.find(o => o.uid === openingUid)
  }

  looseWall(wallUid: string | null | undefined): FreeWall | undefined {
    return wallUid ? this.data.walls.find(w => w.uid === wallUid) : undefined
  }

  addWall(wall: Omit<FreeWall, 'uid'>): FreeWall {
    const created = { ...wall, uid: uid() }
    this.data.walls.push(created)

    return created
  }

  updateWall(wallUid: string, patch: Partial<Omit<FreeWall, 'uid'>>): void {
    const wall = this.looseWall(wallUid)
    if (wall)
      Object.assign(wall, patch)
  }

  removeWall(wallUid: string): void {
    this.data.walls = this.data.walls.filter(w => w.uid !== wallUid)
  }

  light(lightUid: string | null | undefined): HouseLight | undefined {
    return lightUid ? this.data.lights.find(l => l.uid === lightUid) : undefined
  }

  addLight(light: HouseLight): HouseLight {
    this.data.lights.push(light)

    return light
  }

  updateLight(lightUid: string, patch: Partial<Omit<HouseLight, 'uid'>>): void {
    const light = this.light(lightUid)
    if (!light)
      return

    Object.assign(light, patch)
    light.rotation_deg = normalizeAngle(light.rotation_deg)
    light.height_mm = clamp(light.height_mm, 0, LIGHT_LIMITS.maxHeight)
    light.length_mm = clamp(light.length_mm, LIGHT_LIMITS.minLength, LIGHT_LIMITS.maxLength)
    light.lumens = clamp(light.lumens, LIGHT_LIMITS.minLumens, LIGHT_LIMITS.maxLumens)
    light.kelvin = clamp(light.kelvin, LIGHT_LIMITS.minKelvin, LIGHT_LIMITS.maxKelvin)
  }

  duplicateLight(lightUid: string, offsetMm = 500): HouseLight | null {
    const source = this.light(lightUid)
    return source ? this.addLight({ ...source, uid: uid(), x_mm: source.x_mm + offsetMm }) : null
  }

  removeLight(lightUid: string): void {
    this.data.lights = this.data.lights.filter(l => l.uid !== lightUid)
  }

  /** Puts `next` in place of the flush ceiling lights among `current`; lamps and pendants stay. */
  replaceCeilingLights(current: HouseLight[], next: HouseLight[]): void {
    const gone = new Set(current.filter(l => isFlush(l.kind)).map(l => l.uid))
    this.data.lights = [...this.data.lights.filter(l => !gone.has(l.uid)), ...next]
  }

  addRoom(room: Omit<Room, 'uid'>): Room {
    const created = { ...room, uid: uid(), openings: room.openings ?? [] }
    this.data.rooms.push(created)

    return created
  }

  updateRoom(roomUid: string, patch: Partial<Omit<Room, 'uid' | 'openings'>>): void {
    const room = this.room(roomUid)
    if (!room)
      return

    if (patch.height_mm !== undefined) {
      for (const light of this.data.lights) {
        if (isFlush(light.kind) && Math.abs(light.height_mm - room.height_mm) < 1 && contains(room, light))
          light.height_mm = patch.height_mm
      }
    }
    Object.assign(room, patch)
    // A smaller room or lower ceiling can leave openings hanging off the wall...
    room.openings = room.openings.map(o => fitOpening(room, o))
  }

  removeRoom(roomUid: string): void {
    this.data.rooms = this.data.rooms.filter(r => r.uid !== roomUid)
    for (const placement of this.data.placements) {
      if (placement.room_uid === roomUid)
        placement.room_uid = null
    }
  }

  /** A new door, window or passage in the middle of the longest free stretch of the room's walls. */
  addOpening(roomUid: string, kind: OpeningKind, side?: WallSide): Opening | null {
    const room = this.room(roomUid)
    if (!room)
      return null

    const defaults = OPENING_DEFAULTS[kind]
    const gaps = (['top', 'bottom', 'left', 'right'] as WallSide[])
      .filter(s => !side || s === side)
      .flatMap(s => freeStretches(room, s).map(g => ({ side: s, ...g })))
      .sort((a, b) => (b.to - b.from) - (a.to - a.from))
    const gap = gaps[0]
    if (!gap)
      return null

    const width = Math.min(defaults.width_mm, gap.to - gap.from)
    const opening = fitOpening(room, {
      uid: uid(),
      kind,
      wall: gap.side,
      offset_mm: Math.round((gap.from + gap.to - width) / 2),
      ...defaults,
      width_mm: width,
      hinge: 'start',
      swing: 'inward',
    })
    room.openings.push(opening)

    return opening
  }

  /**
   * A new opening centred on `along` (mm from the wall's start), moved aside or
   * narrowed to fit the free stretch there. Null when something already takes the spot.
   */
  addOpeningAt(roomUid: string, side: WallSide, kind: OpeningKind, along: number, size: Partial<Pick<Opening, 'width_mm' | 'height_mm'>> = {}): Opening | null {
    const room = this.room(roomUid)
    const gap = room && freeStretches(room, side, MIN_STRETCH_MM).find(g => along >= g.from - WALL_THICKNESS_MM - 100 && along <= g.to + WALL_THICKNESS_MM + 100)
    if (!room || !gap)
      return null

    const defaults = { ...OPENING_DEFAULTS[kind], ...size }
    const width = Math.min(defaults.width_mm, gap.to - gap.from)
    const opening = fitOpening(room, {
      uid: uid(),
      kind,
      wall: side,
      hinge: 'start',
      swing: 'inward',
      ...defaults,
      width_mm: width,
      offset_mm: clamp(along - width / 2, gap.from, gap.to - width),
    })
    room.openings.push(opening)

    return opening
  }

  updateOpening(roomUid: string, openingUid: string, patch: Partial<Omit<Opening, 'uid'>>): void {
    const room = this.room(roomUid)
    const index = room?.openings.findIndex(o => o.uid === openingUid) ?? -1
    if (!room || index < 0)
      return

    const current = room.openings[index]!
    const next = { ...current, ...patch }
    // Changing kind brings that kind's usual sizes (a door has no sill, a window does)...
    if (patch.kind && patch.kind !== current.kind)
      Object.assign(next, OPENING_DEFAULTS[patch.kind], { width_mm: current.width_mm })

    room.openings.splice(index, 1, fitOpening(room, next))
  }

  removeOpening(roomUid: string, openingUid: string): void {
    const room = this.room(roomUid)
    if (room)
      room.openings = room.openings.filter(o => o.uid !== openingUid)
  }

  /** Places a furniture in the middle of the room (wall-mounted ones at a comfortable height). */
  addPlacement(furniture: Pick<Furniture, 'id' | 'height_mm' | 'mounting'>, room: Room | undefined): Placement {
    const wallMounted = furniture.mounting === 'wall'
    const ceiling = room?.height_mm ?? 2700
    const placement: Placement = {
      uid: uid(),
      furniture_id: furniture.id,
      room_uid: room?.uid ?? null,
      x_mm: Math.round(room ? room.x_mm + room.width_mm / 2 : 0),
      z_mm: Math.round(room ? room.z_mm + room.depth_mm / 2 : 0),
      rotation_deg: 0,
      elevation_mm: wallMounted ? Math.round(Math.max(0, Math.min(1500 - furniture.height_mm / 2, ceiling - furniture.height_mm))) : 0,
    }
    this.data.placements.push(placement)

    return placement
  }

  updatePlacement(placementUid: string, patch: Partial<Omit<Placement, 'uid'>>): void {
    const placement = this.placement(placementUid)
    if (!placement)
      return

    Object.assign(placement, patch)
    placement.rotation_deg = normalizeAngle(placement.rotation_deg)
    placement.elevation_mm = Math.min(Math.max(placement.elevation_mm, 0), 3000)
  }

  /** A copy of the placement beside it (it can then be dragged into place). */
  duplicatePlacement(placementUid: string, offsetMm = 200): Placement | null {
    const source = this.placement(placementUid)
    return source ? this.pastePlacement(source, { x_mm: source.x_mm + offsetMm, z_mm: source.z_mm + offsetMm }) : null
  }

  /** The same furniture again, turned and raised like `source`, standing where `at` says. */
  pastePlacement(source: Placement, at: Partial<Pick<Placement, 'x_mm' | 'z_mm' | 'room_uid'>>): Placement {
    const copy: Placement = { ...source, ...at, uid: uid() }
    this.data.placements.push(copy)

    return copy
  }

  rotatePlacement(placementUid: string, deltaDeg: number): void {
    const placement = this.placement(placementUid)
    if (placement)
      this.updatePlacement(placementUid, { rotation_deg: placement.rotation_deg + deltaDeg })
  }

  removePlacement(placementUid: string): void {
    this.data.placements = this.data.placements.filter(p => p.uid !== placementUid)
  }

  /** Keeps each placement's room in step with where it stands. */
  syncRooms(plan: FloorPlan): void {
    for (const placement of this.data.placements) {
      const room = plan.roomAt({ x: placement.x_mm, z: placement.z_mm })
      placement.room_uid = room?.uid ?? null
    }
  }
}

/** Shortest free stretch of wall an opening placed by hand goes in. */
const MIN_STRETCH_MM = 300

export function wallLength(room: Room, side: WallSide): number {
  return side === 'top' || side === 'bottom' ? room.width_mm : room.depth_mm
}

/** An opening kept on its wall (between the corner walls) and under the ceiling. */
export function fitOpening(room: Room, opening: Opening): Opening {
  const length = wallLength(room, opening.wall)
  const usable = Math.max(length - 2 * WALL_THICKNESS_MM, OPENING_LIMITS.minSize)
  const width = clamp(opening.width_mm, OPENING_LIMITS.minSize, Math.min(usable, OPENING_LIMITS.maxWidth))
  const offset = Math.min(Math.max(opening.offset_mm, WALL_THICKNESS_MM), length - WALL_THICKNESS_MM - width)
  const sill = opening.kind === 'window' ? clamp(opening.sill_mm, 0, Math.min(room.height_mm - OPENING_LIMITS.minSize, OPENING_LIMITS.maxSill)) : 0
  const height = clamp(opening.height_mm, OPENING_LIMITS.minSize, Math.min(room.height_mm - sill, OPENING_LIMITS.maxHeight))

  return { ...opening, offset_mm: Math.round(offset), width_mm: Math.round(width), sill_mm: Math.round(sill), height_mm: Math.round(height) }
}

const contains = (room: Room, at: { x_mm: number, z_mm: number }) =>
  at.x_mm >= room.x_mm && at.x_mm <= room.x_mm + room.width_mm && at.z_mm >= room.z_mm && at.z_mm <= room.z_mm + room.depth_mm

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** Stretches of a wall with no opening yet (offsets from the wall's start). */
function freeStretches(room: Room, side: WallSide, min = 600): Array<{ from: number, to: number }> {
  const length = wallLength(room, side)
  const taken = room.openings.filter(o => o.wall === side).map(o => [o.offset_mm - 100, o.offset_mm + o.width_mm + 100] as const).sort((a, b) => a[0] - b[0])
  const stretches: Array<{ from: number, to: number }> = []
  let cursor = WALL_THICKNESS_MM + 100

  for (const [from, to] of taken) {
    if (from - cursor >= min)
      stretches.push({ from: cursor, to: from })
    cursor = Math.max(cursor, to)
  }
  if (length - WALL_THICKNESS_MM - 100 - cursor >= min)
    stretches.push({ from: cursor, to: length - WALL_THICKNESS_MM - 100 })

  return stretches
}
