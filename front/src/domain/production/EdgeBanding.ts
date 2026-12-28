import type { CutSize } from '@/lib/parts'
import type { FurniturePart, HingeEdge, Material } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { edgeAxis, hingeEdges } from '@/engine/doors'
import { AXES, extent, partBox, planeAxes, thicknessAxis } from '@/engine/geometry'
import { cutSize } from '@/lib/parts'

const ALL_EDGES: HingeEdge[] = ['left', 'right', 'bottom', 'top', 'back', 'front']

/**
 * The tape ("fita de borda") on one part's edges. A part's sizes are the
 * finished ones, tape included, so the panel is cut smaller by the thickness of
 * the tape on each banded edge.
 */
export class EdgeBanding {
  readonly part: FurniturePart
  /** Thickness of the tape this material gets; 0 when none is registered. */
  readonly thickness: number
  readonly edges: HingeEdge[]

  constructor(part: FurniturePart, material: Material | undefined) {
    const usable = EdgeBanding.accepts(material) ? EdgeBanding.edgesOf(part) : []
    this.part = part
    this.thickness = material?.edge_band_mm ?? 0
    this.edges = usable.filter(edge => part.banded_edges?.includes(edge))
  }

  /** Only sheets and boards get tape: tubes and profiles have no raw edge. */
  static accepts(material: Material | undefined): boolean {
    const spec = MaterialSpec.of(material)
    return !!material && spec.isCuttable && !spec.isBar && !spec.isMetal && !spec.isGlass
  }

  /** The four edges around the part's face. */
  static edgesOf(part: FurniturePart): HingeEdge[] {
    return hingeEdges(partBox(part))
  }

  /** Where tape usually goes: all around doors and drawer fronts, along the front of the rest. */
  static suggested(part: FurniturePart, material: Material | undefined): HingeEdge[] {
    if (!material?.edge_band_mm || !EdgeBanding.accepts(material) || part.role === 'back')
      return []

    const edges = EdgeBanding.edgesOf(part)
    if (part.role === 'door' || part.role === 'drawer_front')
      return edges
    if (part.role === 'drawer')
      return edges.filter(edge => edge === 'top')

    return edges.filter(edge => edge === 'front')
  }

  /** Copies of the parts with the usual tape, for new furniture and new parts. */
  static applySuggested(parts: FurniturePart[], materials: Material[]): FurniturePart[] {
    const byId = new Map(materials.map(m => [m.id, m]))
    return parts.map(part => ({ ...part, banded_edges: EdgeBanding.suggested(part, byId.get(part.material_id)) }))
  }

  /** The size to cut the panel to, before the tape goes on. */
  get cut(): CutSize {
    const size = { ...this.part }
    for (const edge of this.edges) {
      const field = (['width_mm', 'height_mm', 'depth_mm'] as const)[edgeAxis(edge).axis]
      size[field] = Math.max(1, round(size[field] - this.thickness))
    }

    return cutSize(size)
  }

  /** Metres of tape on this part, before any waste. */
  get metres(): number {
    const box = partBox(this.part)
    const thin = thicknessAxis(box)

    return this.edges.reduce((sum, edge) => {
      const along = planeAxes(thin).find(axis => axis !== edgeAxis(edge).axis)!
      return sum + extent(box, along) / 1000
    }, 0)
  }

  /** "2C 1L": taped edges along the length (C) and the width (L), as cutting services write it. */
  get code(): string {
    const box = partBox(this.part)
    const [u, v] = planeAxes(thicknessAxis(box))
    const longest = extent(box, u) >= extent(box, v) ? u : v
    const onLength = this.edges.filter(edge => edgeAxis(edge).axis !== longest).length
    const onWidth = this.edges.length - onLength

    return [onLength && `${onLength}C`, onWidth && `${onWidth}L`].filter(Boolean).join(' ')
  }
}

/**
 * The banded edges after the part turned: `matrix` is a row-major quarter
 * rotation, so the edge facing a column's axis now faces the row it maps to.
 */
export function turnedEdges(edges: HingeEdge[] | undefined, matrix: readonly number[]): HingeEdge[] {
  return (edges ?? []).map((edge) => {
    const { axis, side } = edgeAxis(edge)
    const row = AXES.find(r => Math.round(matrix[r * 3 + axis] ?? 0) !== 0)
    if (row === undefined)
      return edge

    const turned = Math.round(matrix[row * 3 + axis]!) * side
    return ALL_EDGES.find(e => edgeAxis(e).axis === row && edgeAxis(e).side === turned)!
  })
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
