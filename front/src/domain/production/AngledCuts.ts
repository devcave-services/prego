import type { FurniturePart, PartCut } from '@/types'
import { formatDecimal } from '@/lib/format'
import { edgeAxis } from '@/engine/doors'
import { ownBox } from '@/engine/geometry'
import { cutDepth } from '@/engine/solid'
import { round } from '@/lib/numbers'

/** Orders of the three axes, and whether each is a rotation (1) or a mirror (-1). */
const ORDERS = [
  [[0, 1, 2], 1],
  [[0, 2, 1], -1],
  [[1, 0, 2], -1],
  [[1, 2, 0], 1],
  [[2, 0, 1], 1],
  [[2, 1, 0], -1],
] as const

/** One slanted end of a bar, for the drawing: how far the saw goes in, and whether the upper edge is the long one. */
export interface SlantedEnd {
  depth: number
  longAbove: boolean
}

/** The angled cuts of a part, the way the workshop reads them. */
export class AngledCuts {
  private readonly part: FurniturePart
  private readonly size: [number, number, number]

  constructor(part: FurniturePart) {
    this.part = part
    this.size = [part.width_mm, part.height_mm, part.depth_mm]
  }

  private get cuts(): PartCut[] {
    return this.part.cuts ?? []
  }

  private get lengthAxis(): number {
    return this.size.indexOf(Math.max(...this.size))
  }

  /** "2 pontas a 45° (lado curto 540 mm)"; empty without cuts. */
  get label(): string {
    const ends = this.cuts.filter(c => edgeAxis(c.end).axis === this.lengthAxis)
    const edges = this.cuts.filter(c => edgeAxis(c.end).axis !== this.lengthAxis)
    const angles = (list: PartCut[]) => [...new Set(list.map(c => `${formatDecimal(c.angle_deg, 1)}°`))].join(' e ')
    const describe = (list: PartCut[], one: string, many: string) => list.length ? [`${list.length === 1 ? `1 ${one}` : `${list.length} ${many}`} a ${angles(list)}`] : []
    const parallel = ends.length === 2 && edgeAxis(ends[0]!.long_side).axis === edgeAxis(ends[1]!.long_side).axis && ends[0]!.long_side !== ends[1]!.long_side
    const short = this.shortSide

    return [
      ...describe(ends, 'ponta', 'pontas').map(text => parallel ? `${text}, paralelas` : short === null ? text : `${text} (lado curto ${formatDecimal(short)} mm)`),
      ...describe(edges, 'borda', 'bordas'),
    ].join('; ')
  }

  /** Length left on the short side when the ends are cut; null without end cuts, or when the two sides are equally long. */
  get shortSide(): number | null {
    const ends = this.cuts.filter(c => edgeAxis(c.end).axis === this.lengthAxis)
    if (!ends.length || (ends.length === 2 && ends[0]!.long_side !== ends[1]!.long_side))
      return null

    const box = ownBox(this.part)
    return round(Math.max(...this.size) - ends.reduce((sum, c) => sum + cutDepth(box, this.cuts, c), 0))
  }

  /** The two ends of a bar as drawn on the cut plan, lying down. */
  get barEnds(): [SlantedEnd | null, SlantedEnd | null] {
    const box = ownBox(this.part)
    const end = (side: 1 | -1): SlantedEnd | null => {
      const cut = this.cuts.find(c => edgeAxis(c.end).axis === this.lengthAxis && edgeAxis(c.end).side === side)
      return cut ? { depth: cutDepth(box, this.cuts, cut), longAbove: edgeAxis(cut.long_side).side === 1 } : null
    }

    return [end(-1), end(1)]
  }

  /**
   * The same text for parts that are cut alike, whichever way they stand in the
   * furniture. Left- and right-handed parts only differ when the cuts lean on
   * all three axes.
   */
  get signature(): string {
    if (!this.cuts.length)
      return ''

    const sorted = [...this.size].sort((a, b) => b - a)
    const involved = new Set(this.cuts.flatMap(c => [edgeAxis(c.end).axis, edgeAxis(c.long_side).axis]))
    const candidates: string[] = []

    // Every way of lying the part down with its length first...
    for (const [order, parity] of ORDERS) {
      if (order.some((axis, rank) => this.size[axis] !== sorted[rank]))
        continue
      for (let flips = 0; flips < 8; flips++) {
        const signs = [0, 1, 2].map(rank => (flips >> rank) & 1 ? -1 : 1)
        if (involved.size === 3 && parity * signs[0]! * signs[1]! * signs[2]! < 0)
          continue
        const face = (edge: PartCut['end']) => {
          const { axis, side } = edgeAxis(edge)
          const rank = order.indexOf(axis as never)
          return `${rank}${side * signs[rank]! > 0 ? '+' : '-'}`
        }
        candidates.push(this.cuts.map(c => `${face(c.end)}${face(c.long_side)}${c.angle_deg}`).sort().join(','))
      }
    }

    return candidates.sort()[0]!
  }
}
