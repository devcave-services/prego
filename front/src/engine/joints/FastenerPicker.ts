import type { HardwareCatalog, HardwareFigures } from '@/domain/standards'

export interface ScrewChoice {
  diameter: number
  length: number
  /** The ideal screw would go through the receiving part. */
  short: boolean
}

export interface SizeChoice {
  diameter: number
  length: number
}

/** Thinner than this a screw is only good for hinges and slides. */
const THINNEST_SCREW_MM = 3.5

/** Chooses screws, bolts, nails and rivets among the sizes sold in shops. */
export class FastenerPicker {
  private readonly hardware: HardwareCatalog

  constructor(hardware: HardwareCatalog) {
    this.hardware = hardware
  }

  /**
   * A wood screw with about 1.5 × the thickness it crosses of thread (at least
   * 20 mm), and a diameter of at most a third of the receiving edge so the MDF
   * does not split.
   */
  screw(through: number, depthInto: number, receivingEdge = Infinity): ScrewChoice {
    const sold = this.hardware.diameters('screw', 'chipboard')
    const thinnest = sold[0] ?? THINNEST_SCREW_MM
    const limit = Math.min(through >= 25 ? 5 : 4, receivingEdge / 3.4) + 1e-9
    const fitting = sold.filter(d => d <= limit).reverse()
    const diameters = fitting.length ? fitting : [thinnest]
    const maxLength = through + depthInto - 3
    const lengths = (diameter: number) => this.hardware.lengths('screw', 'chipboard', diameter)
    const ideal = upTo(lengths(diameters[0]!), through + Math.max(20, through * 1.5))

    if (ideal <= maxLength)
      return { diameter: diameters[0]!, length: ideal, short: false }

    // Thinner screws come shorter: take the longest one that does not come out the other side...
    for (const diameter of diameters) {
      const length = lengths(diameter).filter(l => l <= maxLength).at(-1)
      if (length)
        return { diameter, length, short: true }
    }

    return { diameter: thinnest, length: lengths(thinnest)[0] ?? 16, short: true }
  }

  /** A screw through a thin metal wall into wood: enough thread for the wood without coming out of it. */
  metalToWoodScrew(wall: number, depthInto: number): ScrewChoice {
    const wanted = wall + Math.min(25, Math.max(12, depthInto * 0.7))
    const maxLength = wall + depthInto - 3
    const sizes = this.hardware.sizes('screw', 'metal_to_wood')
    const size = sizes.filter(s => lengthOf(s) <= maxLength && lengthOf(s) <= wanted + 5).at(-1) ?? sizes[0]
    const length = size ? lengthOf(size) : 16

    return { diameter: size?.diameter_mm ?? 4, length, short: length - wall < 12 }
  }

  /** A screw that drills its own way through metal, at least this long. */
  selfDrillingScrew(length: number): SizeChoice {
    return this.atLeast(this.hardware.sizes('screw', 'self_drilling'), length, 4.2)
  }

  /** A long wood screw for what the usual ones don't reach; without coming out past `limit`, when there is one. */
  longScrew(length: number, limit = Infinity): SizeChoice {
    const sold = this.hardware.sizes('screw', 'long')
    const longest = sold.filter(s => lengthOf(s) <= limit).at(-1) ?? sold[0]

    return longest && Number.isFinite(limit) && Math.min(length, limit) >= lengthOf(longest)
      ? { diameter: longest.diameter_mm ?? 5, length: lengthOf(longest) }
      : this.atLeast(sold, length, 5)
  }

  /** A bolt through `grip` mm of material plus washer and nut. */
  bolt(grip: number, thinnest: number): SizeChoice {
    const diameter = thinnest >= 20 ? 8 : 6

    return { diameter, length: upTo(this.hardware.lengths('bolt', 'general', diameter), grip + diameter + 4) }
  }

  nail(length: number): SizeChoice {
    return this.atLeast(this.hardware.sizes('nail'), length, 1.8)
  }

  rivet(length: number): SizeChoice {
    return this.atLeast(this.hardware.sizes('rivet'), length, 4.8)
  }

  /** The longest rivet sold. */
  get longestRivet(): number {
    return this.hardware.lengths('rivet').at(-1) ?? 0
  }

  private atLeast(sizes: HardwareFigures[], length: number, usualDiameter: number): SizeChoice {
    const size = sizes.find(s => lengthOf(s) >= length)

    return {
      diameter: (size ?? sizes.at(-1))?.diameter_mm ?? usualDiameter,
      length: size ? lengthOf(size) : tens(length),
    }
  }
}

function lengthOf(size: HardwareFigures): number {
  return size.length_mm ?? 0
}

/** The shortest of these lengths that reaches, or a longer one made to order. */
function upTo(lengths: number[], wanted: number): number {
  return lengths.find(l => l >= wanted) ?? tens(wanted)
}

function tens(length: number): number {
  return Math.ceil(length / 10) * 10
}
