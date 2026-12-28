import type { BarLayout } from './BarCutter'
import type { CutPiece, SheetLayout } from './SheetNester'
import type { CutSize, StockSize } from '@/lib/parts'
import type { FurniturePart, Material, OversizePolicy } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { fitsStock, partTitle, piecesToCompose, stockSize } from '@/lib/parts'
import { BarCutter } from './BarCutter'
import { EdgeBanding } from './EdgeBanding'
import { SheetNester } from './SheetNester'

/** Factory edge trimmed off each side of a sheet before cutting ("refilo"). */
export const DEFAULT_TRIM_MM = 10

export interface CutOptions {
  /** Saw blade width (settings). */
  kerf: number
  /** Edge trim on each side of a sheet. */
  trim: number
  /** What to do with parts bigger than the stock (settings). */
  policy: OversizePolicy
  /** Pieces may turn 90° on the sheet. The materials have no grain direction yet, so on by default. */
  allowRotation?: boolean
}

/** A part bigger than one stock piece, cut as several pieces to be joined. */
export interface ComposedPart {
  part: FurniturePart
  cut: CutSize
  pieces: number
}

interface PlanBase {
  material: Material
  parts: FurniturePart[]
  pieces: CutPiece[]
  composed: ComposedPart[]
  /** Stock pieces to buy: sheets, boards, bars, or one per part when the stock size is unknown. */
  stockUnits: number
}

export interface SheetPlan extends PlanBase {
  type: 'sheet'
  stock: StockSize
  sheets: SheetLayout[]
  unplaced: CutPiece[]
  /** Area of the pieces over the area of the sheets used, 0–1. */
  utilization: number
}

export interface BarPlan extends PlanBase {
  type: 'bar'
  barLength: number
  bars: BarLayout[]
  unplaced: CutPiece[]
  utilization: number
}

/** No stock size registered: nothing to lay out, one unit per part. */
export interface LoosePlan extends PlanBase {
  type: 'loose'
}

export type MaterialPlan = SheetPlan | BarPlan | LoosePlan

/**
 * How each material's parts are cut from the stock (before the edge tape goes on): sheets and boards nested
 * in 2D, tubes and profiles cut to length from bars. The number of stock pieces
 * it needs is what the cost estimate charges, so both always agree.
 */
export class CutPlan {
  readonly materials: MaterialPlan[]
  readonly options: Required<CutOptions>
  private readonly byId: Map<number, MaterialPlan>

  private constructor(materials: MaterialPlan[], options: Required<CutOptions>) {
    this.materials = materials
    this.options = options
    this.byId = new Map(materials.map(plan => [plan.material.id, plan]))
  }

  static build(parts: FurniturePart[], materials: Material[] | Map<number, Material>, options: CutOptions): CutPlan {
    const byId = materials instanceof Map ? materials : new Map(materials.map(m => [m.id, m]))
    const full: Required<CutOptions> = { allowRotation: true, ...options }
    const groups = new Map<number, FurniturePart[]>()

    for (const part of parts) {
      if (byId.has(part.material_id))
        groups.set(part.material_id, [...(groups.get(part.material_id) ?? []), part])
    }

    return new CutPlan([...groups].map(([id, group]) => planMaterial(byId.get(id)!, group, full)), full)
  }

  forMaterial(id: number): MaterialPlan | undefined {
    return this.byId.get(id)
  }

  get sheetPlans(): SheetPlan[] {
    return this.materials.filter((p): p is SheetPlan => p.type === 'sheet')
  }

  get barPlans(): BarPlan[] {
    return this.materials.filter((p): p is BarPlan => p.type === 'bar')
  }

  get loosePlans(): LoosePlan[] {
    return this.materials.filter((p): p is LoosePlan => p.type === 'loose')
  }
}

function planMaterial(material: Material, parts: FurniturePart[], options: Required<CutOptions>): MaterialPlan {
  const spec = MaterialSpec.of(material)

  if (spec.isBar) {
    const barLength = spec.barLength
    return barLength ? planBars(material, parts, barLength, options) : loose(material, parts, true)
  }

  const stock = spec.isCuttable ? stockSize(material) : null
  return stock ? planSheets(material, parts, stock, options) : loose(material, parts, false)
}

function planSheets(material: Material, parts: FurniturePart[], stock: StockSize, options: Required<CutOptions>): SheetPlan {
  const pieces: CutPiece[] = []
  const composed: ComposedPart[] = []

  for (const part of parts) {
    const cut = new EdgeBanding(part, material).cut

    if (fitsStock(cut, stock)) {
      pieces.push(pieceOf(part, cut.length, cut.width, cut.thickness))
      continue
    }

    const { along, across, total } = piecesToCompose(cut, stock)
    composed.push({ part, cut, pieces: total })
    const length = cut.length / along
    const width = cut.width / across

    for (let i = 0; i < total; i++) {
      pieces.push({
        ...pieceOf(part, Math.max(length, width), Math.min(length, width), cut.thickness),
        id: `${part.uid}#${i + 1}`,
        split: { index: i + 1, of: total },
        oversize: options.policy === 'alert',
      })
    }
  }

  const { sheets, unplaced } = new SheetNester(stock, options).nest(pieces)
  const used = sheets.reduce((sum, s) => sum + s.usedArea, 0)

  return {
    type: 'sheet',
    material,
    parts,
    pieces,
    composed,
    stock,
    sheets,
    unplaced,
    stockUnits: sheets.length + unplaced.length,
    utilization: sheets.length ? used / (sheets.length * stock.length * stock.width) : 0,
  }
}

function planBars(material: Material, parts: FurniturePart[], barLength: number, options: Required<CutOptions>): BarPlan {
  const pieces: CutPiece[] = []
  const composed: ComposedPart[] = []

  for (const part of parts) {
    const cut = new EdgeBanding(part, material).cut

    if (cut.length <= barLength) {
      pieces.push(pieceOf(part, cut.length, 0, cut.thickness))
      continue
    }

    // Longer than a bar: equal lengths welded end to end.
    const total = Math.ceil(cut.length / barLength)
    composed.push({ part, cut, pieces: total })
    for (let i = 0; i < total; i++) {
      pieces.push({
        ...pieceOf(part, cut.length / total, 0, cut.thickness),
        id: `${part.uid}#${i + 1}`,
        split: { index: i + 1, of: total },
        oversize: options.policy === 'alert',
      })
    }
  }

  const { bars, unplaced } = new BarCutter(barLength, options.kerf).cut(pieces)
  const used = bars.reduce((sum, b) => sum + b.used, 0)

  return {
    type: 'bar',
    material,
    parts,
    pieces,
    composed,
    barLength,
    bars,
    unplaced,
    stockUnits: bars.length + unplaced.length,
    utilization: bars.length ? used / (bars.length * barLength) : 0,
  }
}

function loose(material: Material, parts: FurniturePart[], bar: boolean): LoosePlan {
  const pieces = parts.map((part) => {
    const cut = new EdgeBanding(part, material).cut
    return pieceOf(part, cut.length, bar ? 0 : cut.width, cut.thickness)
  })

  return { type: 'loose', material, parts, pieces, composed: [], stockUnits: parts.length }
}

function pieceOf(part: FurniturePart, length: number, width: number, thickness: number): CutPiece {
  return { id: part.uid, partUid: part.uid, name: partTitle(part), length, width, thickness }
}
