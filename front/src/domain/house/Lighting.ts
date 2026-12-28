import type { FloorPlan } from './FloorPlan'
import type { Point } from './geometry'
import type { HouseLight, LightKind, Room, RoomPurpose, WallSide } from '@/types'
import { uid } from '@/lib/format'

export const DEFAULT_ROOM_HEIGHT_MM = 2700

/** What the API accepts for a light. */
export const LIGHT_LIMITS = { minLumens: 10, maxLumens: 20000, minKelvin: 1800, maxKelvin: 8000, maxHeight: 6000, minLength: 100, maxLength: 10000 } as const

const DEFAULTS: Record<LightKind, { lumens: number, height: (ceiling: number) => number }> = {
  ceiling: { lumens: 1800, height: ceiling => ceiling },
  spot: { lumens: 500, height: ceiling => ceiling },
  pendant: { lumens: 800, height: ceiling => Math.max(ceiling - 1000, 300) },
  wall: { lumens: 500, height: ceiling => Math.min(1800, ceiling) },
  floor: { lumens: 800, height: ceiling => Math.min(1500, ceiling) },
  strip: { lumens: 1000, height: ceiling => Math.min(1400, ceiling) },
}

/** Fixed to the ceiling itself: it stays there when the ceiling moves. */
const FLUSH: LightKind[] = ['ceiling', 'spot']
/** Part of the light that reaches the floor instead of being lost in the lamp and on the walls. */
const UTILIZATION = 0.5
/** Where people work with their hands or eyes. */
const WORK_ROOMS: RoomPurpose[] = ['kitchen', 'bathroom', 'laundry', 'office', 'workshop']
/** A light this close to the middle of the room goes to the middle. */
const CENTRE_SNAP_MM = 120
/** Turn that makes a sconce face into the room. */
const FACING: Record<WallSide, number> = { top: 0, left: 90, bottom: 180, right: -90 }

export type AutoLightKind = 'ceiling' | 'spot'

/** Creates lights and decides where they go: under the pointer, on a wall, or spread over a room. */
export class LightPlanner {
  private readonly plan: FloorPlan

  constructor(plan: FloorPlan) {
    this.plan = plan
  }

  /** A new light at a point of the plan, at the usual height of its kind. */
  create(kind: LightKind, point: Point, magnet = true): HouseLight {
    const ceiling = this.plan.roomAt(point)?.height_mm ?? DEFAULT_ROOM_HEIGHT_MM

    return {
      uid: uid(),
      kind,
      height_mm: DEFAULTS[kind].height(ceiling),
      length_mm: 1000,
      lumens: DEFAULTS[kind].lumens,
      kelvin: 3000,
      on: true,
      ...(magnet ? this.settle(kind, point) : { x_mm: Math.round(point.x), z_mm: Math.round(point.z), rotation_deg: 0 }),
    }
  }

  /** Where a light dropped at `point` ends up: sconces go to the nearest wall, the others line up with the middle of the room. */
  settle(kind: LightKind, point: Point, rotation = 0): Pick<HouseLight, 'x_mm' | 'z_mm' | 'rotation_deg'> {
    const room = this.plan.roomAt(point)
    if (!room)
      return { x_mm: Math.round(point.x), z_mm: Math.round(point.z), rotation_deg: rotation }

    const inner = this.plan.innerRect(room)
    const x = Math.min(Math.max(point.x, inner.minX), inner.maxX)
    const z = Math.min(Math.max(point.z, inner.minZ), inner.maxZ)
    if (kind === 'wall') {
      const sides: Array<[WallSide, number, Point]> = [
        ['top', z - inner.minZ, { x, z: inner.minZ }],
        ['bottom', inner.maxZ - z, { x, z: inner.maxZ }],
        ['left', x - inner.minX, { x: inner.minX, z }],
        ['right', inner.maxX - x, { x: inner.maxX, z }],
      ]
      const [side, , at] = sides.reduce((best, next) => (next[1] < best[1] ? next : best))
      return { x_mm: Math.round(at.x), z_mm: Math.round(at.z), rotation_deg: FACING[side] }
    }

    const [cx, cz] = [(inner.minX + inner.maxX) / 2, (inner.minZ + inner.maxZ) / 2]
    return {
      x_mm: Math.round(Math.abs(x - cx) < CENTRE_SNAP_MM ? cx : x),
      z_mm: Math.round(Math.abs(z - cz) < CENTRE_SNAP_MM ? cz : z),
      rotation_deg: rotation,
    }
  }

  /** Enough lights for the room, evenly spread: a few panels, or a grid of recessed spots. */
  layout(room: Room, kind: AutoLightKind): HouseLight[] {
    const inner = this.plan.innerRect(room)
    const [width, depth] = [inner.maxX - inner.minX, inner.maxZ - inner.minZ]
    const needed = (recommendedLux(room) * areaOf(room)) / UTILIZATION
    // Panels cover about 3.5 m each way, spots about 1.5 m...
    const reach = kind === 'ceiling' ? 3500 : 1500
    const columns = Math.max(1, Math.ceil(width / reach))
    const rows = Math.max(1, Math.ceil(depth / reach))
    const lumens = Math.min(Math.max(Math.ceil(needed / (columns * rows) / 100) * 100, 300), LIGHT_LIMITS.maxLumens)

    return Array.from({ length: columns * rows }, (_, i) => ({
      ...this.create(kind, { x: 0, z: 0 }, false),
      x_mm: Math.round(inner.minX + (width * ((i % columns) + 0.5)) / columns),
      z_mm: Math.round(inner.minZ + (depth * (Math.floor(i / columns) + 0.5)) / rows),
      height_mm: room.height_mm,
      kelvin: isWorkRoom(room) ? 4000 : 3000,
      lumens,
    }))
  }

  lightsIn(room: Room, lights: HouseLight[]): HouseLight[] {
    return lights.filter(light => this.plan.roomAt({ x: light.x_mm, z: light.z_mm })?.uid === room.uid)
  }
}

export const isFlush = (kind: LightKind) => FLUSH.includes(kind)

const isWorkRoom = (room: Room) => WORK_ROOMS.includes(room.purpose)
const areaOf = (room: Room) => (room.width_mm * room.depth_mm) / 1_000_000

/** Average light a room for this usually wants on its floor. */
export function recommendedLux(room: Room): number {
  return isWorkRoom(room) ? 300 : 150
}

/** Rough average light on the floor from the lights that are on (lumen method, without furniture). */
export function averageLux(room: Room, lights: HouseLight[]): number {
  return (lights.filter(l => l.on).reduce((sum, l) => sum + l.lumens, 0) * UTILIZATION) / Math.max(areaOf(room), 0.1)
}
