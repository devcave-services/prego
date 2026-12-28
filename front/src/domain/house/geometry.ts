/** A point of the floor plan, in millimetres (X → right, Z → down on the plan). */
export interface Point {
  x: number
  z: number
}

/** An axis-aligned rectangle of the floor plan. */
export interface Rect {
  minX: number
  minZ: number
  maxX: number
  maxZ: number
}

export function rectOf(x: number, z: number, width: number, depth: number): Rect {
  return { minX: x, minZ: z, maxX: x + width, maxZ: z + depth }
}

export function insetRect(rect: Rect, by: number): Rect {
  return { minX: rect.minX + by, minZ: rect.minZ + by, maxX: rect.maxX - by, maxZ: rect.maxZ - by }
}

export function rectsOverlap(a: Rect, b: Rect, tolerance = 0): boolean {
  return a.minX < b.maxX - tolerance && b.minX < a.maxX - tolerance && a.minZ < b.maxZ - tolerance && b.minZ < a.maxZ - tolerance
}

const dot = (a: Point, b: Point) => a.x * b.x + a.z * b.z

/**
 * The oriented rectangle a piece of furniture takes on the floor: centred on
 * its placement, `width` along its local X and `depth` along its local Z (the
 * front), turned by `rotationDeg` about the vertical axis like three.js does.
 */
export class Footprint {
  readonly center: Point
  readonly width: number
  readonly depth: number
  readonly rotationDeg: number

  constructor(center: Point, width: number, depth: number, rotationDeg: number) {
    this.center = center
    this.width = width
    this.depth = depth
    this.rotationDeg = rotationDeg
  }

  /** Unit vectors of the furniture's width (local X) and front (local Z) on the plan. */
  get axes(): [Point, Point] {
    const r = (this.rotationDeg * Math.PI) / 180
    const c = Math.cos(r)
    const s = Math.sin(r)
    // three.js rotation about +Y: local (1,0,0) → (cos, -sin) and local (0,0,1) → (sin, cos) on XZ...
    return [{ x: c, z: -s }, { x: s, z: c }]
  }

  /** Direction the furniture's front faces. */
  get front(): Point {
    return this.axes[1]
  }

  /** Corners, starting at back-left and going around. */
  corners(): Point[] {
    const [u, v] = this.axes
    const hw = this.width / 2
    const hd = this.depth / 2

    // Rounded to µm so a quarter turn gives exact numbers (cos 90° isn't quite 0 in floating point)...
    const round = (value: number) => Math.round(value * 1000) / 1000

    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => ({
      x: round(this.center.x + u.x * a! + v.x * b!),
      z: round(this.center.z + u.z * a! + v.z * b!),
    }))
  }

  bounds(): Rect {
    const corners = this.corners()
    return {
      minX: Math.min(...corners.map(c => c.x)),
      minZ: Math.min(...corners.map(c => c.z)),
      maxX: Math.max(...corners.map(c => c.x)),
      maxZ: Math.max(...corners.map(c => c.z)),
    }
  }

  /** Middle of the back edge (what goes against a wall). */
  backCenter(): Point {
    const v = this.front
    return { x: this.center.x - (v.x * this.depth) / 2, z: this.center.z - (v.z * this.depth) / 2 }
  }

  /** The strip of floor right in front of the furniture, `distance` mm deep and as wide as it. */
  frontZone(distance: number): Footprint {
    const v = this.front
    const shift = (this.depth + distance) / 2

    return new Footprint({ x: this.center.x + v.x * shift, z: this.center.z + v.z * shift }, this.width, distance, this.rotationDeg)
  }

  translated(dx: number, dz: number): Footprint {
    return new Footprint({ x: this.center.x + dx, z: this.center.z + dz }, this.width, this.depth, this.rotationDeg)
  }

  /** Whether the two rectangles overlap by more than `tolerance` mm (separating axis test). */
  overlaps(other: Footprint, tolerance = 1): boolean {
    for (const axis of [...this.axes, ...other.axes]) {
      const [aMin, aMax] = project(this.corners(), axis)
      const [bMin, bMax] = project(other.corners(), axis)
      if (aMax - tolerance <= bMin || bMax - tolerance <= aMin)
        return false
    }

    return true
  }

  overlapsRect(rect: Rect, tolerance = 1): boolean {
    const box = new Footprint({ x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2 }, rect.maxX - rect.minX, rect.maxZ - rect.minZ, 0)
    return this.overlaps(box, tolerance)
  }

  /** Whether every corner is inside `rect` (with `tolerance` mm of slack). */
  within(rect: Rect, tolerance = 1): boolean {
    return this.corners().every(c => c.x >= rect.minX - tolerance && c.x <= rect.maxX + tolerance && c.z >= rect.minZ - tolerance && c.z <= rect.maxZ + tolerance)
  }

  contains(point: Point): boolean {
    const [u, v] = this.axes
    const d = { x: point.x - this.center.x, z: point.z - this.center.z }
    return Math.abs(dot(d, u)) <= this.width / 2 && Math.abs(dot(d, v)) <= this.depth / 2
  }
}

function project(points: Point[], axis: Point): [number, number] {
  const values = points.map(p => dot(p, axis))
  return [Math.min(...values), Math.max(...values)]
}

/** Angle in (-180, 180]. */
export function normalizeAngle(deg: number): number {
  const wrapped = ((deg % 360) + 360) % 360
  return wrapped > 180 ? wrapped - 360 : wrapped
}
