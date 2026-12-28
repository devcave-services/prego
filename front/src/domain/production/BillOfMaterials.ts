import type { CutPiece } from './SheetNester'
import type { FastenerKind, FastenerLine } from '@/engine'
import type { AccessoryLine, BandingLine, Estimate, MaterialLine } from '@/lib/estimate'
import type { FurniturePart, Material } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { hardwareUpdates, matchHardware } from '@/engine/hardware'
import { cutSize } from '@/lib/parts'
import type { SlantedEnd } from './AngledCuts'
import { AngledCuts } from './AngledCuts'
import { EdgeBanding } from './EdgeBanding'

export type BomPartType = 'sheet' | 'bar' | 'loose'

/** Identical parts (same material and cut size) on one line of the cut list. */
export interface BomPartRow {
  /** Short label used on the cut plan drawings ("P3"). */
  code: string
  /** Distinct part names on this line. */
  names: string[]
  /** Modules they came with, when they came with one. */
  modules: string[]
  material: Material
  type: BomPartType
  /** Cut size, longest side first; bars only have a length (their section comes from the material). */
  length: number
  width: number
  thickness: number
  /** Size once the edge tape is on; the same as the cut size without tape. */
  finished: { length: number, width: number }
  /** Taped edges: "2C 1L" = two along the length, one along the width. */
  banding: string
  /** Ends or edges cut at an angle: "2 pontas a 45° (lado curto 540 mm)". Lengths are from long point to long point. */
  angles: string
  quantity: number
  partUids: string[]
  /** Furniture these parts belong to, when the list covers more than one. */
  furniture: Array<{ name: string, quantity: number }>
  /** More than 1 when each part is too big for the stock and is cut in pieces to be joined. */
  piecesPerPart: number
}

/** A fastener the engine predicted, and the catalogue item that supplies it. */
export interface BomHardwareRow {
  line: FastenerLine
  material: Material | null
}

/** Whether a hardware purchase is already in the furniture's accessories (and so in the cost). */
export type BudgetStatus = 'included' | 'short' | 'missing'

/** Hardware to buy, in the catalogue item's own unit (boxes of 100, pairs…). */
export interface BomPurchaseRow {
  material: Material
  quantity: number
  cost: number
  status: BudgetStatus
  /** Cost not yet in the estimate: the whole purchase, or what is missing from the accessories. */
  pendingCost: number
  lines: FastenerLine[]
}

export interface BomInput {
  furniture: { parts: FurniturePart[], accessories: Array<{ material_id: number, quantity: number }> }
  materials: Material[]
  estimate: Estimate
  /** Fasteners from the structural analysis (screws, hinges, slides, weld beads…). */
  fasteners: FastenerLine[]
  /** Name of the furniture each part (by uid) belongs to, for a list that covers several. */
  origins?: Map<string, string>
}

const TYPE_ORDER: Record<BomPartType, number> = { sheet: 0, bar: 1, loose: 2 }

/**
 * Everything needed to build the furniture: the cut list (identical parts
 * grouped, each line with a code for the cut plan), the stock to buy, the
 * predicted hardware and the accessories, with the same prices as the estimate.
 */
export class BillOfMaterials {
  readonly parts: BomPartRow[]
  readonly materials: MaterialLine[]
  readonly hardware: BomHardwareRow[]
  readonly purchases: BomPurchaseRow[]
  readonly accessories: AccessoryLine[]
  /** Edge tape to buy. */
  readonly banding: BandingLine[]
  readonly estimate: Estimate
  private readonly codes: Map<string, string>
  private readonly byUid: Map<string, FurniturePart>

  private constructor(input: BomInput) {
    this.estimate = input.estimate
    this.parts = groupParts(input)
    this.byUid = new Map(input.furniture.parts.map(p => [p.uid, p]))
    this.codes = new Map(this.parts.flatMap(row => row.partUids.map(uid => [uid, row.code] as const)))
    this.materials = input.estimate.lines
    this.accessories = input.estimate.accessories
    this.banding = input.estimate.banding

    const matches = matchHardware(input.fasteners, input.materials)
    this.hardware = matches.map(({ line, material }) => ({ line, material }))
    this.purchases = hardwareUpdates(matches).map((update) => {
      const price = Number(update.material.unit_price)
      const have = input.furniture.accessories
        .filter(a => a.material_id === update.material.id)
        .reduce((sum, a) => sum + a.quantity, 0)
      const missing = Math.max(0, update.quantity - have)
      const status: BudgetStatus = missing === 0 ? 'included' : have > 0 ? 'short' : 'missing'

      return {
        material: update.material,
        quantity: update.quantity,
        cost: update.quantity * price,
        status,
        pendingCost: missing * price,
        lines: update.lines,
      }
    })
  }

  static build(input: BomInput): BillOfMaterials {
    return new BillOfMaterials(input)
  }

  get plan() {
    return this.estimate.plan
  }

  /** Total of the estimate (materials, edge tape and accessories). */
  get total(): number {
    return this.estimate.total
  }

  get materialsCost(): number {
    return this.materials.reduce((sum, line) => sum + line.cost, 0)
  }

  get bandingCost(): number {
    return this.banding.reduce((sum, line) => sum + line.cost, 0)
  }

  get accessoriesCost(): number {
    return this.accessories.reduce((sum, line) => sum + line.cost, 0)
  }

  /** Predicted hardware that is not in the accessories yet, so not in the total. */
  get pendingHardwareCost(): number {
    return this.purchases.reduce((sum, p) => sum + p.pendingCost, 0)
  }

  /** Fasteners the catalogue has no item for. */
  get unmatchedHardware(): BomHardwareRow[] {
    return this.hardware.filter(h => !h.material)
  }

  get partCount(): number {
    return this.parts.reduce((sum, row) => sum + row.quantity, 0)
  }

  hardwareCount(kind?: FastenerKind): number {
    return this.hardware.filter(h => !kind || h.line.kind === kind).reduce((sum, h) => sum + h.line.quantity, 0)
  }

  codeOf(partUid: string): string {
    return this.codes.get(partUid) ?? '?'
  }

  /** How the two ends of a bar piece are cut; a piece of a part cut in several has square ends. */
  endsOf(piece: CutPiece): [SlantedEnd | null, SlantedEnd | null] {
    const part = this.byUid.get(piece.partUid)
    return part && !piece.split ? new AngledCuts(part).barEnds : [null, null]
  }

  anglesOf(piece: CutPiece): string {
    const part = this.byUid.get(piece.partUid)
    return part ? new AngledCuts(part).label : ''
  }

  /** "P3", or "P3 · 1/2" for one piece of a part cut in pieces. */
  pieceLabel(piece: CutPiece): string {
    const code = this.codeOf(piece.partUid)
    return piece.split ? `${code} · ${piece.split.index}/${piece.split.of}` : code
  }
}

function groupParts({ furniture, materials, estimate, origins }: BomInput): BomPartRow[] {
  const byId = new Map(materials.map(m => [m.id, m]))
  const rows = new Map<string, Omit<BomPartRow, 'code'>>()

  for (const part of furniture.parts) {
    const material = byId.get(part.material_id)
    if (!material)
      continue

    const plan = estimate.plan.forMaterial(material.id)
    const spec = MaterialSpec.of(material)
    const type: BomPartType = plan?.type === 'sheet' ? 'sheet' : plan?.type === 'bar' || spec.isBar ? 'bar' : 'loose'
    const tape = new EdgeBanding(part, material)
    const angled = new AngledCuts(part)
    const cut = tape.cut
    const full = cutSize(part)
    const finished = { length: round(full.length), width: type === 'bar' ? 0 : round(full.width) }
    const length = round(cut.length)
    const width = type === 'bar' ? 0 : round(cut.width)
    const thickness = type === 'bar' ? 0 : round(cut.thickness)
    const key = [material.id, type, length, width, thickness, finished.length, finished.width, tape.code, angled.signature].join('|')
    const pieces = plan?.composed.find(c => c.part.uid === part.uid)?.pieces ?? 1
    const row = rows.get(key)

    const origin = origins?.get(part.uid)

    if (row) {
      row.quantity += 1
      countOrigin(row.furniture, origin)
      row.partUids.push(part.uid)
      addNew(row.names, part.name)
      addNew(row.modules, part.module?.name)
      continue
    }

    const from: BomPartRow['furniture'] = []
    countOrigin(from, origin)
    rows.set(key, { furniture: from, names: [part.name], modules: part.module ? [part.module.name] : [], material, type, length, width, thickness, finished, banding: tape.code, angles: angled.label, quantity: 1, partUids: [part.uid], piecesPerPart: pieces })
  }

  return [...rows.values()]
    .sort((a, b) =>
      TYPE_ORDER[a.type] - TYPE_ORDER[b.type]
      || a.material.name.localeCompare(b.material.name, 'pt-BR', { numeric: true })
      || b.length * Math.max(b.width, 1) - a.length * Math.max(a.width, 1))
    .map((row, i) => ({ code: `P${i + 1}`, ...row }))
}

function addNew(list: string[], name: string | undefined) {
  if (name && !list.includes(name))
    list.push(name)
}

function countOrigin(list: BomPartRow['furniture'], name: string | undefined) {
  if (!name)
    return
  const known = list.find(f => f.name === name)
  if (known)
    known.quantity += 1
  else
    list.push({ name, quantity: 1 })
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
