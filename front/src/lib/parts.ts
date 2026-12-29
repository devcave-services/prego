import type { FurniturePart, HingeEdge, Material } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { fastenerPoint, onFace, refitted } from '@/domain/furniture/fixings'
import { edgeAxis } from '@/engine/doors'
import { ownBox, partBox, union } from '@/engine/geometry'
import { isTilted, middleOf, NO_ROTATION, toFurniture, untilted } from '@/engine/rotation'
import { formatDecimal, uid } from '@/lib/format'
import { round } from '@/lib/numbers'

type Axis = 'width_mm' | 'height_mm' | 'depth_mm'

const axes: Axis[] = ['width_mm', 'height_mm', 'depth_mm']
const positionOf: Record<Axis, 'x_mm' | 'y_mm' | 'z_mm'> = {
  width_mm: 'x_mm',
  height_mm: 'y_mm',
  depth_mm: 'z_mm',
}

/** A part's dimensions as cut from stock: length ≥ width ≥ thickness. */
export interface CutSize {
  length: number
  width: number
  thickness: number
}

/** Its name, and the module it came with: two modules have parts called the same. */
export function partTitle({ name, module }: Pick<FurniturePart, 'name' | 'module'>): string {
  return module ? `${name} · ${module.name}` : name
}

export function cutSize(part: Pick<FurniturePart, 'width_mm' | 'height_mm' | 'depth_mm'>): CutSize {
  const [thickness, width, length] = [part.width_mm, part.height_mm, part.depth_mm].sort((a, b) => a - b)

  return { length: length!, width: width!, thickness: thickness! }
}

export interface StockSize {
  length: number
  width: number
}

export function stockSize(material: Material): StockSize | null {
  if (!material.length_mm || !material.width_mm)
    return null

  return {
    length: Math.max(material.length_mm, material.width_mm),
    width: Math.min(material.length_mm, material.width_mm),
  }
}

export function fitsStock(cut: CutSize, stock: StockSize): boolean {
  return (cut.length <= stock.length && cut.width <= stock.width)
    || (cut.length <= stock.width && cut.width <= stock.length)
}

/** How many stock pieces are needed to compose an oversize part, trying both orientations. */
export function piecesToCompose(cut: CutSize, stock: StockSize): { along: number, across: number, total: number } {
  const straight = { along: Math.ceil(cut.length / stock.length), across: Math.ceil(cut.width / stock.width) }
  const rotated = { along: Math.ceil(cut.length / stock.width), across: Math.ceil(cut.width / stock.length) }
  const best = straight.along * straight.across <= rotated.along * rotated.across ? straight : rotated

  return { ...best, total: best.along * best.across }
}

/**
 * Splits an oversize part into a grid of smaller parts that each fit one stock piece
 * (the "emenda" a joiner would make).
 */
export function splitToFitStock(part: FurniturePart, material: Material): FurniturePart[] {
  const pieces = splitFlat(untilted(part), material)
  if (!isTilted(part))
    return pieces

  // Laid out in the part's own frame, the pieces then go where the tilted part has them...
  return pieces.map((piece) => {
    const from = middleOf(piece)
    const [x, y, z] = toFurniture(part, from).map((value, a) => value - from[a]!) as [number, number, number]
    return { ...piece, rotation: part.rotation, x_mm: round(piece.x_mm + x), y_mm: round(piece.y_mm + y), z_mm: round(piece.z_mm + z) }
  })
}

function splitFlat(part: FurniturePart, material: Material): FurniturePart[] {
  const spec = MaterialSpec.of(material)
  if (spec.isBar)
    return splitBar(part, spec.barLength)

  const stock = stockSize(material)
  if (!stock)
    return [part]

  const [, widthAxis, lengthAxis] = [...axes].sort((a, b) => part[a] - part[b]) as [Axis, Axis, Axis]
  const { along, across } = piecesToCompose(cutSize(part), stock)
  if (along * across <= 1)
    return [part]

  const pieces: FurniturePart[] = []
  const pieceLength = part[lengthAxis] / along
  const pieceWidth = part[widthAxis] / across

  for (let i = 0; i < along; i++) {
    for (let j = 0; j < across; j++) {
      pieces.push(asPieceOf(part, {
        ...part,
        uid: uid(),
        name: `${part.name} (${pieces.length + 1}/${along * across})`,
        [lengthAxis]: round(pieceLength),
        [widthAxis]: round(pieceWidth),
        [positionOf[lengthAxis]]: round(part[positionOf[lengthAxis]] + i * pieceLength),
        [positionOf[widthAxis]]: round(part[positionOf[widthAxis]] + j * pieceWidth),
      }))
    }
  }

  return pieces
}

/** A tube or profile longer than one bar, cut into bar-length pieces along its length (to be welded end to end). */
function splitBar(part: FurniturePart, barLength: number | null): FurniturePart[] {
  const lengthAxis = [...axes].sort((a, b) => part[a] - part[b])[2]!
  const count = barLength ? Math.ceil(part[lengthAxis] / barLength) : 1
  if (count <= 1)
    return [part]

  const piece = part[lengthAxis] / count

  return Array.from({ length: count }, (_, i) => asPieceOf(part, {
    ...part,
    uid: uid(),
    name: `${part.name} (${i + 1}/${count})`,
    [lengthAxis]: round(piece),
    [positionOf[lengthAxis]]: round(part[positionOf[lengthAxis]] + i * piece),
  }))
}

/** A piece keeps the angled cuts and the fasteners of the part only where it includes those ends and spots. */
function asPieceOf(part: FurniturePart, piece: FurniturePart): FurniturePart {
  const { min, max } = ownBox(piece)
  const reaches = (face: HingeEdge) => {
    const { axis, side } = edgeAxis(face)
    const outer = ownBox(part)
    return Math.abs(side === 1 ? max[axis] - outer.max[axis] : min[axis] - outer.min[axis]) < 0.5
  }

  return {
    ...piece,
    cuts: part.cuts.filter(cut => reaches(cut.end)),
    fasteners: part.fasteners.flatMap((f) => {
      const point = fastenerPoint(part, f)
      const inside = reaches(f.face) && point.every((value, a) => value >= min[a]! - 0.1 && value <= max[a]! + 0.1)
      return inside ? [{ ...f, ...onFace(piece, f.face, point) }] : []
    }),
  }
}

/**
 * The cross size a part of this material must have, smallest first: the
 * thickness of a sheet or board, both sides of a tube or profile's section.
 * Null when the material doesn't fix it (no thickness registered).
 */
export function requiredCross(material: Material): number[] | null {
  const spec = MaterialSpec.of(material)

  if (spec.isBar) {
    const width = material.width_mm
    if (!width)
      return null

    const height = spec.sectionShape === 'round' ? width : spec.sectionShape === 'flat' ? spec.wall : material.section_height_mm ?? width
    return [width, height].sort((a, b) => a - b)
  }

  return material.thickness_mm ? [material.thickness_mm] : null
}

/** "30 × 40 mm" (bars) or "15 mm" (sheets) when the part doesn't match its material's stock, else null. */
export function materialMismatch(part: FurniturePart, material: Material): { expected: string, actual: string } | null {
  const required = requiredCross(material)
  if (!required)
    return null

  const actual = [...axes].map(a => part[a]).sort((a, b) => a - b).slice(0, required.length)
  if (required.every((value, i) => Math.abs(value - actual[i]!) <= 0.5))
    return null

  const label = (values: number[]) => `${values.map(value => formatDecimal(value)).join(' × ')} mm`
  return { expected: label(required), actual: label(actual) }
}

/** Sets the part's cross size to its material's (thickness, or the bar's section), keeping its orientation. */
export function matchMaterial(part: FurniturePart, material: Material): FurniturePart {
  const required = requiredCross(material)
  if (!required)
    return part

  const sorted = [...axes].sort((a, b) => part[a] - part[b])
  const fitted = { ...part }
  required.forEach((value, i) => {
    fitted[sorted[i]!] = value
  })

  return refitted(part, fitted)
}

export function boundingBox(parts: FurniturePart[]): { width_mm: number, height_mm: number, depth_mm: number } {
  const box = union(parts.map(partBox))
  const [width_mm, height_mm, depth_mm] = box ? box.max.map((max, a) => round(max - box.min[a]!)) as [number, number, number] : [0, 0, 0]

  return { width_mm, height_mm, depth_mm }
}

type PartDefaults = 'uid' | 'role' | 'rotation' | 'banded_edges' | 'cuts' | 'fasteners' | 'module'

export function makePart(fields: Omit<FurniturePart, PartDefaults> & Partial<Pick<FurniturePart, PartDefaults>>): FurniturePart {
  return { uid: uid(), role: 'structure', rotation: NO_ROTATION, banded_edges: [], cuts: [], fasteners: [], module: null, ...fields }
}

/** A copy `offset` mm to the right; copying a copy doesn't pile up "(cópia)". */
export function duplicatePart(part: FurniturePart, offset = 50): FurniturePart {
  return { ...part, fasteners: part.fasteners.map(f => ({ ...f, uid: uid() })), uid: uid(), name: `${part.name.replace(/( \(cópia\))+$/, '')} (cópia)`, x_mm: round(part.x_mm + offset) }
}
