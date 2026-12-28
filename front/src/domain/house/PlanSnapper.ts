import type { Point } from './geometry'
import type { HouseInput } from '@/types'

const GRID_MM = 100
const FINE_GRID_MM = 10

export interface SnapOptions {
  /** How close (mm on the plan) a line has to be to pull the point; depends on the zoom. */
  tolerance?: number
  /** No pull and a fine grid, for odd measures. */
  free?: boolean
}

/**
 * Where a point drawn on the plan really goes: onto the walls that are already
 * there when it comes close to one, else onto the grid. Rooms drawn next to
 * each other this way share their wall exactly.
 */
export class PlanSnapper {
  private readonly xs: number[]
  private readonly zs: number[]

  constructor(house: Pick<HouseInput, 'rooms' | 'walls'>) {
    this.xs = unique([...house.rooms.flatMap(r => [r.x_mm, r.x_mm + r.width_mm]), ...house.walls.flatMap(w => [w.x1_mm, w.x2_mm])])
    this.zs = unique([...house.rooms.flatMap(r => [r.z_mm, r.z_mm + r.depth_mm]), ...house.walls.flatMap(w => [w.z1_mm, w.z2_mm])])
  }

  snap(point: Point, options: SnapOptions = {}): Point {
    return { x: this.along(this.xs, point.x, options), z: this.along(this.zs, point.z, options) }
  }

  /** The other end of a wall started at `from`: straight or at 45°, unless `free`. */
  wallEnd(from: Point, point: Point, options: SnapOptions = {}): Point {
    if (options.free)
      return this.snap(point, options)

    const dx = point.x - from.x
    const dz = point.z - from.z
    const eighth = Math.round(Math.atan2(dz, dx) / (Math.PI / 4))
    if (eighth % 2 !== 0) {
      const reach = Math.round((Math.abs(dx) + Math.abs(dz)) / 2 / GRID_MM) * GRID_MM
      return { x: from.x + Math.sign(dx) * reach, z: from.z + Math.sign(dz) * reach }
    }

    return eighth % 4 === 0
      ? { x: this.along(this.xs, point.x, options), z: from.z }
      : { x: from.x, z: this.along(this.zs, point.z, options) }
  }

  /** A wall being pushed: `value` is an X for vertical walls and a Z for horizontal ones. */
  line(horizontal: boolean, value: number, options: SnapOptions = {}): number {
    return this.along(horizontal ? this.zs : this.xs, value, options)
  }

  private along(lines: number[], value: number, { tolerance = 150, free = false }: SnapOptions): number {
    if (free)
      return Math.round(value / FINE_GRID_MM) * FINE_GRID_MM

    const nearest = lines.reduce<number | null>((best, line) => (best === null || Math.abs(line - value) < Math.abs(best - value) ? line : best), null)
    if (nearest !== null && Math.abs(nearest - value) <= tolerance)
      return nearest

    return Math.round(value / GRID_MM) * GRID_MM
  }
}

function unique(values: number[]): number[] {
  return [...new Set(values)]
}
