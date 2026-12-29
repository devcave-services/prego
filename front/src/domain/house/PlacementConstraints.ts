import type { PlacedFurniture } from './FloorPlan'
import type { Point } from './geometry'
import type { Placement, Room } from '@/types'
import { FloorPlan } from './FloorPlan'
import { Footprint, normalizeAngle } from './geometry'
import { HouseAnalyzer } from './HouseAnalyzer'
import { WALL_THICKNESS_MM } from './Wall'
import { clamp } from '@/lib/numbers'

/** Where a furniture can go: a point of the plan, which way it faces, and the room it's in. */
export type Spot = Pick<Placement, 'x_mm' | 'z_mm' | 'rotation_deg' | 'room_uid'>

/** Spacing of the candidate spots tried by `freeSpot`, and how many it tries. */
const SPOT_STEP_MM = 100
const MOST_SPOTS = 600

export interface ConstrainedPosition {
  x_mm: number
  z_mm: number
  room_uid: string | null
}

/**
 * Keeps furniture where it can physically be while it's dragged: inside the
 * room it's over (never through a wall) and pulled flush against a wall when
 * it comes within `snap` mm of one.
 */
export class PlacementConstraints {
  private readonly plan: FloorPlan
  private readonly snap: number

  constructor(plan: FloorPlan, snap = 120) {
    this.plan = plan
    this.snap = snap
  }

  constrain(uid: string, point: Point): ConstrainedPosition {
    const item = this.plan.find(uid)
    const room = this.plan.roomAt(point) ?? this.plan.room(item?.placement.room_uid)
    if (!item || !room)
      return { x_mm: Math.round(point.x), z_mm: Math.round(point.z), room_uid: room?.uid ?? null }

    const inner = this.plan.innerRect(room)
    const box = new Footprint(point, item.furniture.width_mm, item.furniture.depth_mm, item.placement.rotation_deg).bounds()
    const shift = (min: number, max: number, lo: number, hi: number) => {
      // Bigger than the room: centre it rather than push it out the other side...
      if (max - min > hi - lo)
        return (lo + hi) / 2 - (min + max) / 2
      if (min < lo + this.snap)
        return lo - min
      if (max > hi - this.snap)
        return hi - max

      return 0
    }

    return {
      x_mm: Math.round(point.x + shift(box.minX, box.maxX, inner.minX, inner.maxX)),
      z_mm: Math.round(point.z + shift(box.minZ, box.maxZ, inner.minZ, inner.maxZ)),
      room_uid: room.uid,
    }
  }

  /** Turns the furniture to face into the room and slides its back onto the nearest wall. */
  againstNearestWall(uid: string): Spot | null {
    const item = this.plan.find(uid)
    const room = item && this.plan.roomOf(item)
    if (!item || !room)
      return null

    const center = item.footprint.center
    const wall = this.plan.walls(room).reduce((best, w) => (Math.abs(w.distanceInside(center)) < Math.abs(best.distanceInside(center)) ? w : best))
    const half = item.furniture.width_mm / 2
    const along = wall.horizontal ? center.x : center.z
    const lo = wall.start + WALL_THICKNESS_MM + half
    const hi = wall.end - WALL_THICKNESS_MM - half
    const clamped = lo <= hi ? clamp(along, lo, hi) : (wall.start + wall.end) / 2
    const target = wall.point(clamped, wall.innerLine + wall.sign * (item.furniture.depth_mm / 2))

    return { x_mm: Math.round(target.x), z_mm: Math.round(target.z), rotation_deg: normalizeAngle(wall.facingDeg), room_uid: room.uid }
  }

  /**
   * The spot nearest to where the furniture is now where no rule complains
   * about it: along the room's walls, facing in, for furniture fixed to a wall;
   * along the walls or anywhere on the floor for the rest. Null when the room
   * has no such spot (it's full, or the furniture is too big).
   */
  freeSpot(uid: string): Spot | null {
    const item = this.plan.find(uid)
    const room = item && (this.plan.roomOf(item) ?? this.plan.room(item.placement.room_uid))
    if (!item || !room)
      return null

    const origin = item.footprint.center
    const here: Spot = { x_mm: item.placement.x_mm, z_mm: item.placement.z_mm, rotation_deg: item.placement.rotation_deg, room_uid: room.uid }
    const candidates = [
      ...(item.mounting === 'floor' ? [here, ...this.floorSpots(item, room)] : []),
      ...this.wallSpots(item, room),
    ].sort((a, b) => Math.hypot(a.x_mm - origin.x, a.z_mm - origin.z) - Math.hypot(b.x_mm - origin.x, b.z_mm - origin.z))

    const analyzer = new HouseAnalyzer()
    const furniture = new Map(this.plan.placed.map(p => [p.furniture.id, p.furniture]))
    const placements = this.plan.placed.map(p => p.placement)

    for (const spot of candidates.slice(0, MOST_SPOTS)) {
      const trial = new FloorPlan({ rooms: this.plan.rooms, walls: this.plan.looseWalls.map(w => w.wall), placements: placements.map(p => (p.uid === uid ? { ...p, ...spot } : p)) }, furniture)
      const { issues } = analyzer.analyze(trial)
      if (!issues.some(issue => issue.level !== 'info' && issue.placement_uids.includes(uid)))
        return spot
    }

    return null
  }

  /** Backs against each wall of the room, facing in, every `SPOT_STEP_MM` along it. */
  private wallSpots(item: PlacedFurniture, room: Room): Spot[] {
    const { width_mm: width, depth_mm: depth } = item.furniture

    return this.plan.walls(room).flatMap((wall) => {
      const spots: Spot[] = []
      const across = wall.innerLine + wall.sign * (depth / 2)
      for (let along = wall.start + WALL_THICKNESS_MM + width / 2; along <= wall.end - WALL_THICKNESS_MM - width / 2 + 0.5; along += SPOT_STEP_MM) {
        const point = wall.point(along, across)
        spots.push({ x_mm: Math.round(point.x), z_mm: Math.round(point.z), rotation_deg: normalizeAngle(wall.facingDeg), room_uid: room.uid })
      }

      return spots
    })
  }

  /** A grid over the room's floor, keeping the furniture's rotation. */
  private floorSpots(item: PlacedFurniture, room: Room): Spot[] {
    const inner = this.plan.innerRect(room)
    const box = item.footprint.bounds()
    const halfX = (box.maxX - box.minX) / 2
    const halfZ = (box.maxZ - box.minZ) / 2
    const spots: Spot[] = []

    for (let x = inner.minX + halfX; x <= inner.maxX - halfX + 0.5; x += SPOT_STEP_MM * 2) {
      for (let z = inner.minZ + halfZ; z <= inner.maxZ - halfZ + 0.5; z += SPOT_STEP_MM * 2)
        spots.push({ x_mm: Math.round(x), z_mm: Math.round(z), rotation_deg: item.placement.rotation_deg, room_uid: room.uid })
    }

    return spots
  }
}
