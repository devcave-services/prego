import type { SectionShape } from '@/types'

/** An axis-aligned rectangle of a cross-section, in mm, with its bottom-left corner at (x, y). */
interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * The cross-section of a bar (tube, profile or solid batten) as it sits in a
 * horizontal member: `width` across, `height` vertical. Gives what the beam
 * formulas need: area (weight) and second moment of area about the horizontal
 * axis through the centroid (stiffness and strength under vertical load).
 */
export abstract class CrossSection {
  readonly width: number
  readonly height: number

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }

  abstract readonly shape: SectionShape | 'solid'

  /** mm² */
  abstract area(): number

  /** Second moment of area about the horizontal centroidal axis, mm⁴. */
  abstract inertia(): number

  /** The same section turned 90° (width and height swapped). */
  abstract rotated(): CrossSection

  /** Distance from the centroid to the farthest fibre, mm. */
  protected extremeFibre(): number {
    return this.height / 2
  }

  /** Elastic section modulus, mm³ (bending stress = moment / modulus). */
  modulus(): number {
    return this.inertia() / this.extremeFibre()
  }

  /** Weight of `length` mm of this section at `density` kg/m³. */
  massKg(length: number, density: number): number {
    return (this.area() * length / 1e9) * density
  }
}

export class SolidRectangle extends CrossSection {
  readonly shape = 'solid' as const

  area(): number {
    return this.width * this.height
  }

  inertia(): number {
    return (this.width * this.height ** 3) / 12
  }

  rotated(): SolidRectangle {
    return new SolidRectangle(this.height, this.width)
  }
}

/** Square or rectangular hollow section ("metalon"). */
export class RectangularTube extends CrossSection {
  readonly shape: 'square' | 'rectangular'
  readonly wall: number

  constructor(width: number, height: number, wall: number) {
    super(width, height)
    this.wall = Math.min(wall, width / 2, height / 2)
    this.shape = width === height ? 'square' : 'rectangular'
  }

  area(): number {
    return this.width * this.height - (this.width - 2 * this.wall) * (this.height - 2 * this.wall)
  }

  inertia(): number {
    const inner = (this.width - 2 * this.wall) * (this.height - 2 * this.wall) ** 3

    return (this.width * this.height ** 3 - inner) / 12
  }

  rotated(): RectangularTube {
    return new RectangularTube(this.height, this.width, this.wall)
  }
}

export class RoundTube extends CrossSection {
  readonly shape = 'round' as const
  readonly wall: number

  constructor(diameter: number, wall: number) {
    super(diameter, diameter)
    this.wall = Math.min(wall, diameter / 2)
  }

  get diameter(): number {
    return this.width
  }

  area(): number {
    const inner = this.diameter - 2 * this.wall

    return (Math.PI / 4) * (this.diameter ** 2 - inner ** 2)
  }

  inertia(): number {
    const inner = this.diameter - 2 * this.wall

    return (Math.PI / 64) * (this.diameter ** 4 - inner ** 4)
  }

  rotated(): RoundTube {
    return this
  }
}

/**
 * Open sections made of rectangles (angle, channel, flat bar): the centroid and
 * inertia come from the parallel-axis theorem over the rectangles.
 */
abstract class CompositeSection extends CrossSection {
  readonly wall: number

  constructor(width: number, height: number, wall: number) {
    super(width, height)
    this.wall = Math.min(wall, width, height)
  }

  protected abstract rects(): Rect[]

  area(): number {
    return this.rects().reduce((sum, r) => sum + r.w * r.h, 0)
  }

  /** Height of the centroid above the section's bottom. */
  centroid(): number {
    const rects = this.rects()

    return rects.reduce((sum, r) => sum + r.w * r.h * (r.y + r.h / 2), 0) / this.area()
  }

  inertia(): number {
    const c = this.centroid()

    return this.rects().reduce((sum, r) => sum + (r.w * r.h ** 3) / 12 + r.w * r.h * (r.y + r.h / 2 - c) ** 2, 0)
  }

  protected override extremeFibre(): number {
    const c = this.centroid()

    return Math.max(c, this.height - c)
  }
}

/** "Cantoneira": an L with one leg along the width (at the bottom) and one up the side. */
export class AngleSection extends CompositeSection {
  readonly shape = 'angle' as const

  protected rects(): Rect[] {
    const t = this.wall

    return [
      { x: 0, y: 0, w: this.width, h: t },
      { x: 0, y: t, w: t, h: this.height - t },
    ]
  }

  rotated(): AngleSection {
    return new AngleSection(this.height, this.width, this.wall)
  }
}

/** "Perfil U": a web along the width and two flanges up the sides. */
export class ChannelSection extends CompositeSection {
  readonly shape = 'channel' as const

  protected rects(): Rect[] {
    const t = this.wall

    return [
      { x: 0, y: 0, w: this.width, h: t },
      { x: 0, y: t, w: t, h: this.height - t },
      { x: this.width - t, y: t, w: t, h: this.height - t },
    ]
  }

  rotated(): ChannelSection {
    return new ChannelSection(this.height, this.width, this.wall)
  }
}

/** "Barra chata": a solid flat bar. */
export class FlatBar extends SolidRectangle {
  override readonly shape = 'solid' as const
}

/** Builds the section of a stock bar from its catalogue sizes. */
export function sectionFor(shape: SectionShape, width: number, height: number, wall: number): CrossSection {
  switch (shape) {
    case 'square':
      return new RectangularTube(width, width, wall)
    case 'rectangular':
      return new RectangularTube(width, height, wall)
    case 'round':
      return new RoundTube(width, wall)
    case 'angle':
      return new AngleSection(width, height, wall)
    case 'channel':
      return new ChannelSection(width, height, wall)
    case 'flat':
      return new FlatBar(width, wall)
  }
}
