import type { MaterialPlan, SheetPlan } from '@/domain/production/CutPlan'
import type { Furniture, FurnitureAccessory, FurniturePart, Material, Settings } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { EdgeBanding } from '@/domain/production/EdgeBanding'
import { CutPlan, DEFAULT_TRIM_MM } from '@/domain/production/CutPlan'
import { formatDims, formatNumber } from '@/lib/format'
import { cutSize, materialMismatch } from '@/lib/parts'

export type AlertLevel = 'info' | 'warning' | 'error'
export type AlertCode = 'oversize' | 'composed' | 'thickness' | 'stock' | 'missing_material' | 'no_stock_size' | 'edge_band'

export interface EstimateAlert {
  level: AlertLevel
  code: AlertCode
  message: string
  part_uid?: string
  material_id?: number
}

export interface MaterialLine {
  material: Material
  parts: number
  /** Whole stock pieces (sheets, boards, bars…) to buy, as laid out by the cut plan. */
  stock_units: number
  /** Tubes and profiles are bought by the bar (or the metre) and cut along their length. */
  linear: boolean
  area_m2: number
  length_m: number
  /** Share of the bought stock that ends up in parts (null without a stock size). */
  utilization: number | null
  cost: number
}

export interface AccessoryLine {
  material: Material
  quantity: number
  cost: number
}

/** Edge tape for the banded edges, one line per tape. */
export interface BandingLine {
  /** The tape as registered in Materials; null when the sheet doesn't say which one it uses. */
  tape: Material | null
  /** Sheets that get this tape. */
  sheets: Material[]
  thickness: number
  length_m: number
  /** Metres (or rolls) to buy, waste included, less what is already in the accessories. */
  quantity: number
  cost: number
}

export interface Estimate {
  lines: MaterialLine[]
  banding: BandingLine[]
  accessories: AccessoryLine[]
  total: number
  alerts: EstimateAlert[]
  /** The cut plan the stock counts come from (sheets nested, bars cut to length). */
  plan: CutPlan
}

type EstimatedFurniture = Pick<Furniture, 'parts' | 'accessories'>

export interface EstimateOptions {
  /** Edge trim on each side of a sheet, mm. */
  trim?: number
}

const THICKNESS_TOLERANCE_MM = 0.5

export function estimateFurniture(furniture: EstimatedFurniture, materials: Material[], settings: Settings, options: EstimateOptions = {}): Estimate {
  const byId = new Map(materials.map(m => [m.id, m]))
  const alerts: EstimateAlert[] = []

  for (const part of furniture.parts) {
    if (!byId.has(part.material_id)) {
      alerts.push({
        level: 'error',
        code: 'missing_material',
        part_uid: part.uid,
        message: `A peça "${part.name}" usa um material que não existe mais (#${part.material_id}).`,
      })
    }
  }

  const plan = CutPlan.build(furniture.parts, byId, {
    kerf: settings.saw_kerf_mm,
    trim: options.trim ?? DEFAULT_TRIM_MM,
    policy: settings.oversize_policy,
  })
  const lines = plan.materials.map(materialPlan => estimateMaterial(materialPlan, settings, alerts))
  const accessories = estimateAccessories(furniture.accessories, byId, alerts)
  const banding = estimateBanding(furniture, byId, settings, alerts)

  for (const line of lines)
    checkStock(line.material, line.stock_units, alerts)

  const total = lines.reduce((sum, l) => sum + l.cost, 0) + banding.reduce((sum, b) => sum + b.cost, 0) + accessories.reduce((sum, a) => sum + a.cost, 0)

  return { lines, banding, accessories, total, alerts, plan }
}

/**
 * Estimates every placed piece of furniture together, so offcuts of a sheet are
 * shared across pieces the way a joiner would cut them.
 */
export function estimateHouse(placedFurniture: EstimatedFurniture[], materials: Material[], settings: Settings, options: EstimateOptions = {}): Estimate {
  return estimateFurniture(
    {
      parts: placedFurniture.flatMap(f => f.parts),
      accessories: placedFurniture.flatMap(f => f.accessories),
    },
    materials,
    settings,
    options,
  )
}

/** Parts flagged by warnings or errors, so the 3D view can tint them. */
export function problemPartUids(estimate: Estimate): Set<string> {
  return new Set(
    estimate.alerts
      .filter(a => a.part_uid && a.level !== 'info')
      .map(a => a.part_uid!),
  )
}

function estimateMaterial(plan: MaterialPlan, settings: Settings, alerts: EstimateAlert[]): MaterialLine {
  const { material, parts } = plan
  const waste = 1 + settings.waste_percentage / 100
  const price = Number(material.unit_price)

  if (MaterialSpec.of(material).isBar)
    return estimateBars(plan, settings, alerts)

  let area = 0
  let length = 0

  for (const part of parts) {
    const cut = new EdgeBanding(part, material).cut
    area += cut.length * cut.width
    length += cut.length
    checkThickness(part, cut.thickness, material, alerts)
  }

  if (plan.type === 'sheet')
    composedAlerts(plan, settings, alerts)
  else {
    alerts.push({
      level: 'info',
      code: 'no_stock_size',
      material_id: material.id,
      message: `${material.name} não tem medidas de estoque cadastradas; contando 1 unidade por peça.`,
    })
  }

  const areaM2 = area / 1_000_000
  const lengthM = length / 1000
  // Sold by area or length: pay for what is cut (plus the waste allowance), not whole sheets.
  const cost = material.unit === 'square_meter'
    ? areaM2 * waste * price
    : material.unit === 'meter' ? lengthM * waste * price : plan.stockUnits * price

  return {
    material,
    parts: parts.length,
    stock_units: plan.stockUnits,
    linear: false,
    area_m2: areaM2,
    length_m: lengthM,
    utilization: plan.type === 'sheet' ? plan.utilization : null,
    cost,
  }
}

/** Parts bigger than one sheet: made of several pieces (add_piece) or flagged to be split (alert). */
function composedAlerts(plan: SheetPlan, settings: Settings, alerts: EstimateAlert[]) {
  const { material, stock } = plan

  for (const { part, cut, pieces } of plan.composed) {
    const partLabel = `"${part.name}" (${formatDims(cut.length, cut.width)})`
    const stockLabel = `${material.name} (${formatDims(stock.length, stock.width)})`

    alerts.push(settings.oversize_policy === 'add_piece'
      ? {
          level: 'info',
          code: 'composed',
          part_uid: part.uid,
          material_id: material.id,
          message: `A peça ${partLabel} é maior que ${stockLabel}: será feita com ${pieces} pedaços emendados, já incluídos no plano de corte.`,
        }
      : {
          level: 'warning',
          code: 'oversize',
          part_uid: part.uid,
          material_id: material.id,
          message: `A peça ${partLabel} é maior que ${stockLabel}. Divida a peça em ${pieces} partes ou use outro material.`,
        })
  }
}

/**
 * Tubes and profiles: every part is a cut of some length, packed into stock
 * bars by the cut plan (longest first, with the saw kerf). Sold by the metre,
 * the cost follows the length; sold by the bar, the bars to buy.
 */
function estimateBars(plan: MaterialPlan, settings: Settings, alerts: EstimateAlert[]): MaterialLine {
  const { material, parts } = plan
  const waste = 1 + settings.waste_percentage / 100
  const totalLength = parts.reduce((sum, part) => sum + cutSize(part).length, 0)

  for (const part of parts)
    checkSection(part, material, alerts)

  if (plan.type === 'bar') {
    for (const { part, cut, pieces } of plan.composed) {
      alerts.push({
        level: settings.oversize_policy === 'add_piece' ? 'info' : 'warning',
        code: settings.oversize_policy === 'add_piece' ? 'composed' : 'oversize',
        part_uid: part.uid,
        material_id: material.id,
        message: settings.oversize_policy === 'add_piece'
          ? `"${part.name}" (${formatNumber(cut.length)} mm) é maior que uma barra de ${material.name} (${formatNumber(plan.barLength)} mm): ${pieces} pedaços emendados com solda.`
          : `"${part.name}" (${formatNumber(cut.length)} mm) é maior que uma barra de ${material.name} (${formatNumber(plan.barLength)} mm). Divida a peça ou use barras maiores.`,
      })
    }
  }
  else {
    alerts.push({
      level: 'info',
      code: 'no_stock_size',
      material_id: material.id,
      message: `${material.name} não tem o comprimento da barra cadastrado; o custo usa os metros cortados.`,
    })
  }

  const isBar = plan.type === 'bar'
  const stockUnits = isBar ? plan.stockUnits : Math.ceil(totalLength * waste / 1000)
  const byMetre = material.unit === 'meter' || !isBar

  return {
    material,
    parts: parts.length,
    stock_units: stockUnits,
    linear: true,
    area_m2: 0,
    length_m: totalLength / 1000,
    utilization: isBar ? plan.utilization : null,
    cost: byMetre ? (totalLength / 1000) * waste * Number(material.unit_price) : stockUnits * Number(material.unit_price),
  }
}

/** Tape for the banded edges, priced by the finish material each sheet names. */
function estimateBanding(furniture: EstimatedFurniture, byId: Map<number, Material>, settings: Settings, alerts: EstimateAlert[]): BandingLine[] {
  const groups = new Map<string, { tape: Material | null, thickness: number, sheets: Set<Material>, metres: number }>()

  for (const part of furniture.parts) {
    const sheet = byId.get(part.material_id)
    const banding = new EdgeBanding(part, sheet)
    if (!sheet || !banding.edges.length)
      continue

    const tape = sheet.edge_band_material_id ? byId.get(sheet.edge_band_material_id) ?? null : null
    const key = tape ? `tape:${tape.id}` : `sheet:${sheet.id}`
    const group = groups.get(key) ?? { tape, thickness: banding.thickness, sheets: new Set(), metres: 0 }
    group.sheets.add(sheet)
    group.metres += banding.metres
    groups.set(key, group)
  }

  return [...groups.values()].map(({ tape, thickness, sheets, metres }) => {
    if (!tape || !thickness) {
      const [sheet] = sheets
      alerts.push({
        level: 'info',
        code: 'edge_band',
        material_id: sheet!.id,
        message: `${sheet!.name} tem ${formatNumber(metres, 1)} m de fita de borda, mas falta informar ${!thickness ? 'a espessura da fita (o corte não desconta nada)' : 'qual fita usar (ela fica fora do custo)'} em Materiais.`,
      })
    }

    const needed = metres * (1 + settings.waste_percentage / 100)
    const units = !tape || tape.unit === 'meter' || !tape.length_mm ? needed : Math.ceil(needed / (tape.length_mm / 1000))
    // Tape the user already listed as an accessory is paid for there...
    const listed = furniture.accessories.filter(a => a.material_id === tape?.id).reduce((sum, a) => sum + a.quantity, 0)
    const quantity = Math.round(Math.max(0, units - listed) * 100) / 100
    if (tape)
      checkStock(tape, Math.ceil(units), alerts)

    return { tape, sheets: [...sheets], thickness, length_m: metres, quantity, cost: tape ? quantity * Number(tape.unit_price) : 0 }
  })
}

function estimateAccessories(accessories: FurnitureAccessory[], byId: Map<number, Material>, alerts: EstimateAlert[]): AccessoryLine[] {
  const quantities = new Map<number, number>()

  for (const accessory of accessories)
    quantities.set(accessory.material_id, (quantities.get(accessory.material_id) ?? 0) + accessory.quantity)

  const lines: AccessoryLine[] = []

  for (const [id, quantity] of quantities) {
    const material = byId.get(id)

    if (!material) {
      alerts.push({ level: 'error', code: 'missing_material', message: `Um acessório usa um material que não existe mais (#${id}).` })
      continue
    }

    checkStock(material, quantity, alerts)
    lines.push({ material, quantity, cost: quantity * Number(material.unit_price) })
  }

  return lines
}

/** A tube or profile part must have the bar's section. */
function checkSection(part: FurniturePart, material: Material, alerts: EstimateAlert[]) {
  const mismatch = materialMismatch(part, material)
  if (!mismatch)
    return

  alerts.push({
    level: 'warning',
    code: 'thickness',
    part_uid: part.uid,
    material_id: material.id,
    message: `A peça "${part.name}" tem seção ${mismatch.actual}, mas ${material.name} tem ${mismatch.expected}.`,
  })
}

function checkThickness(part: FurniturePart, thickness: number, material: Material, alerts: EstimateAlert[]) {
  if (!material.thickness_mm || Math.abs(thickness - material.thickness_mm) <= THICKNESS_TOLERANCE_MM)
    return

  alerts.push({
    level: 'warning',
    code: 'thickness',
    part_uid: part.uid,
    material_id: material.id,
    message: `A peça "${part.name}" tem ${thickness} mm de espessura, mas ${material.name} tem ${material.thickness_mm} mm.`,
  })
}

function checkStock(material: Material, needed: number, alerts: EstimateAlert[]) {
  const missing = needed - material.stock_quantity
  if (missing <= 0)
    return

  alerts.push({
    level: 'warning',
    code: 'stock',
    material_id: material.id,
    message: `Faltam ${missing} ${missing === 1 ? 'unidade' : 'unidades'} de ${material.name} em estoque (necessário ${needed}, disponível ${material.stock_quantity}).`,
  })
}
