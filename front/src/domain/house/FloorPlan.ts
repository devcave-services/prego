import type { Point, Rect } from './geometry'
import type { Furniture, HouseInput, Mounting, Placement, Room, WallSide } from '@/types'
import { Footprint, insetRect, rectOf } from './geometry'
import { LooseWall, WALL_THICKNESS_MM, Wall, WallOpening } from './Wall'

const SIDES: WallSide[] = ['top', 'bottom', 'left', 'right']
/** Clearance in front of furniture with doors when no door is wider than this. */
const MAX_DOOR_CLEARANCE_MM = 700

export type PlacedFurnitureSource = Pick<Furniture, 'id' | 'name' | 'width_mm' | 'height_mm' | 'depth_mm' | 'mounting' | 'parts' | 'mechanisms'>

/** A piece of furniture standing (or hanging) somewhere on the plan. */
export class PlacedFurniture {
  readonly placement: Placement
  readonly furniture: PlacedFurnitureSource
  readonly footprint: Footprint

  constructor(placement: Placement, furniture: PlacedFurnitureSource) {
    this.placement = placement
    this.furniture = furniture
    this.footprint = new Footprint({ x: placement.x_mm, z: placement.z_mm }, furniture.width_mm, furniture.depth_mm, placement.rotation_deg)
  }

  get uid(): string {
    return this.placement.uid
  }

  get name(): string {
    return this.furniture.name
  }

  get mounting(): Mounting {
    return this.furniture.mounting ?? 'floor'
  }

  get bottom(): number {
    return this.placement.elevation_mm ?? 0
  }

  get top(): number {
    return this.bottom + this.furniture.height_mm
  }

  /** Whether both pieces share some height (a wall cabinet above a sideboard doesn't). */
  overlapsVertically(other: { bottom: number, top: number }): boolean {
    return this.bottom < other.top - 1 && other.bottom < this.top - 1
  }

  /**
   * Floor needed in front to open it: the widest door swings that far, a
   * drawer comes out about as deep as the furniture. Zero when nothing opens.
   */
  get frontClearance(): number {
    const roles = new Set(this.furniture.parts.map(p => p.role))
    const slides = (this.furniture.mechanisms ?? []).filter(m => m.kind === 'slide').map(m => m.limit ?? 0)
    const drawer = roles.has('drawer_front') || roles.has('drawer') || slides.length ? Math.max(...slides, this.furniture.depth_mm * 0.8) + 100 : 0
    const doorWidths = this.furniture.parts.filter(p => p.role === 'door').map(p => Math.min(p.width_mm, p.height_mm))
    const door = doorWidths.length ? Math.min(Math.max(...doorWidths), MAX_DOOR_CLEARANCE_MM) : 0

    return Math.round(Math.max(drawer, door))
  }
}

/**
 * The house as geometry: rooms with their walls and openings (including the
 * ones a neighbouring room declares on a shared wall) and the furniture placed
 * on it. Read-only; rebuild it after every change (it's cheap).
 */
export class FloorPlan {
  readonly rooms: Room[]
  readonly placed: PlacedFurniture[]
  readonly looseWalls: LooseWall[]
  private readonly wallsByRoom: Map<string, Wall[]>
  private readonly placedByUid: Map<string, PlacedFurniture>

  constructor(house: Pick<HouseInput, 'rooms' | 'placements'> & Partial<Pick<HouseInput, 'walls'>>, furniture: Map<number, PlacedFurnitureSource>) {
    this.rooms = house.rooms
    this.looseWalls = (house.walls ?? []).map(w => new LooseWall(w))
    this.wallsByRoom = new Map(house.rooms.map(r => [r.uid, SIDES.map(side => new Wall(r, side))]))
    this.placed = house.placements.flatMap((p) => {
      const f = furniture.get(p.furniture_id)
      return f ? [new PlacedFurniture(p, f)] : []
    })
    this.placedByUid = new Map(this.placed.map(p => [p.uid, p]))
  }

  room(uid: string | null | undefined): Room | undefined {
    return uid ? this.rooms.find(r => r.uid === uid) : undefined
  }

  walls(room: Room): Wall[] {
    return this.wallsByRoom.get(room.uid) ?? []
  }

  wall(room: Room, side: WallSide): Wall {
    return this.walls(room).find(w => w.side === side)!
  }

  allWalls(): Wall[] {
    return [...this.wallsByRoom.values()].flat()
  }

  /** Every opening, on the wall of the room that declares it. */
  openings(): WallOpening[] {
    return this.rooms.flatMap(room => room.openings.map(o => new WallOpening(o, this.wall(room, o.wall))))
  }

  /** Openings that cut this wall: its own and those declared on the neighbour's back-to-back wall. */
  openingsOn(wall: Wall): WallOpening[] {
    return this.openings().filter(o => o.wall === wall || (wall.backToBack(o.wall) && o.from < wall.end && o.to > wall.start))
  }

  /** The room a point of the plan falls in. */
  roomAt(point: Point): Room | undefined {
    return this.rooms.find(r => point.x >= r.x_mm && point.x <= r.x_mm + r.width_mm && point.z >= r.z_mm && point.z <= r.z_mm + r.depth_mm)
  }

  /** The room's floor inside its walls. */
  innerRect(room: Room): Rect {
    return insetRect(rectOf(room.x_mm, room.z_mm, room.width_mm, room.depth_mm), WALL_THICKNESS_MM)
  }

  find(uid: string | null | undefined): PlacedFurniture | undefined {
    return uid ? this.placedByUid.get(uid) : undefined
  }

  /** The room a placed furniture is in: the one its centre is over. */
  roomOf(item: PlacedFurniture): Room | undefined {
    return this.roomAt(item.footprint.center)
  }
}
