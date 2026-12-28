import type { HardwareKind, HardwareSpec, HardwareUse } from '@/types'

/** Measures of a piece of hardware, mm; what isn't said doesn't matter for its kind. */
export interface HardwareSize {
  diameter?: number | null
  length?: number | null
}

export type HardwareFigures = Omit<HardwareSpec, 'id' | 'created_at' | 'updated_at'>

const SAME_SIZE_MM = 0.05

/** The sizes of hardware sold in shops, and what each one holds. */
export class HardwareCatalog {
  private readonly specs: HardwareFigures[]

  constructor(specs: HardwareFigures[]) {
    this.specs = [...specs].sort((a, b) => (a.length_mm ?? 0) - (b.length_mm ?? 0))
  }

  /** Every size of a kind, the shortest first. */
  sizes(kind: HardwareKind, use?: HardwareUse): HardwareFigures[] {
    return this.specs.filter(s => s.kind === kind && (!use || s.use === use))
  }

  /** Lengths sold, the shortest first; all of the kind when none has that diameter. */
  lengths(kind: HardwareKind, use?: HardwareUse, diameter?: number): number[] {
    const sizes = this.sizes(kind, use)
    const same = diameter === undefined ? [] : sizes.filter(s => s.diameter_mm === diameter)

    return distinct((same.length ? same : sizes).map(s => s.length_mm))
  }

  /** Diameters sold, the thinnest first. */
  diameters(kind: HardwareKind, use?: HardwareUse): number[] {
    return distinct(this.sizes(kind, use).map(s => s.diameter_mm))
  }

  /** The figures of a size, or of the closest one of its kind. */
  closest(kind: HardwareKind, { diameter, length }: HardwareSize = {}): HardwareFigures | undefined {
    const off = (s: HardwareFigures) => distance(s.diameter_mm, diameter) * 100 + distance(s.length_mm, length)

    return this.sizes(kind).reduce<HardwareFigures | undefined>((best, s) => !best || off(s) < off(best) ? s : best, undefined)
  }

  /** Safe load across one of them, N; 0 for what isn't meant to carry any. */
  shear(kind: HardwareKind, size?: HardwareSize): number {
    return this.closest(kind, size)?.shear_n ?? 0
  }

  /** Safe load pulling one of them out, N. */
  tension(kind: HardwareKind, size?: HardwareSize): number {
    return this.closest(kind, size)?.tension_n ?? 0
  }

  /** Weight one hinge or one pair of slides carries, kg. */
  capacity(kind: HardwareKind, size?: HardwareSize): number {
    return this.closest(kind, size)?.capacity_kg ?? Infinity
  }

  /** The longest slide that fits a drawer box this deep. */
  slideFor(depth: number): number | undefined {
    return this.lengths('slide').filter(l => l <= depth + 1).at(-1)
  }

  /** The weakest gas strut that pushes at least this much, N; the strongest one when none does. */
  strutFor(force: number): number {
    const pushes = distinct(this.sizes('stay', 'gas_strut').map(s => s.force_n))

    return pushes.find(f => f >= force) ?? pushes.at(-1) ?? 0
  }
}

/** Whether two sizes are the same where both say something. */
export function sameSize(a: HardwareSize, b: HardwareSize): boolean {
  return distance(a.diameter, b.diameter) < SAME_SIZE_MM && distance(a.length, b.length) < SAME_SIZE_MM
}

function distance(a: number | null | undefined, b: number | null | undefined): number {
  return a == null || b == null ? 0 : Math.abs(a - b)
}

function distinct(values: Array<number | null>): number[] {
  return [...new Set(values.filter(v => v !== null))].sort((a, b) => a - b)
}
