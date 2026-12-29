import type { CutPiece, PlacedPiece, SheetLayout } from './SheetNester'
import { describe, expect, it } from 'vitest'
import { computed, reactive } from 'vue'
import { analyzeFurniture } from '@/engine'
import { estimateFurniture } from '@/lib/estimate'
import { makePart } from '@/lib/parts'
import { furnitureSeed } from '@/test/fixtures/furniture'
import { GLASS_8, MDF_FREIJO_18, materialsSeed, TUBE_30 } from '@/test/fixtures/materials'
import { analysisSeed, settingsSeed as settings } from '@/test/fixtures/settings'
import { BarCutter } from './BarCutter'
import { BillOfMaterials } from './BillOfMaterials'
import { ProductionCsv } from './csv'
import { CutPlan } from './CutPlan'
import { ProductionBatch } from './ProductionBatch'
import { SheetNester } from './SheetNester'

const SHEET = { length: 2750, width: 1830 }
const byName = (name: string) => furnitureSeed.find(f => f.name === name)!

let next = 0
function piece(length: number, width: number): CutPiece {
  next += 1
  return { id: `p${next}`, partUid: `p${next}`, name: `Peça ${next}`, length, width, thickness: 18 }
}

function nest(pieces: CutPiece[], options: Partial<{ kerf: number, trim: number, allowRotation: boolean }> = {}, stock = SHEET) {
  return new SheetNester(stock, { kerf: 3, trim: 10, allowRotation: true, ...options }).nest(pieces)
}

/** Every piece inside the trimmed sheet and at least a kerf away from the others. */
function expectValid(sheet: SheetLayout, kerf: number) {
  const inside = (p: PlacedPiece) =>
    p.x >= sheet.trim - 1e-6 && p.y >= sheet.trim - 1e-6
    && p.x + p.length <= sheet.length - sheet.trim + 1e-6 && p.y + p.width <= sheet.width - sheet.trim + 1e-6
  const apart = (a: PlacedPiece, b: PlacedPiece) =>
    a.x + a.length + kerf <= b.x + 1e-6 || b.x + b.length + kerf <= a.x + 1e-6
    || a.y + a.width + kerf <= b.y + 1e-6 || b.y + b.width + kerf <= a.y + 1e-6

  for (const [i, a] of sheet.pieces.entries()) {
    expect(inside(a), `${a.piece.name} inside the sheet`).toBe(true)
    for (const b of sheet.pieces.slice(i + 1))
      expect(apart(a, b), `${a.piece.name} apart from ${b.piece.name}`).toBe(true)
  }
}

describe('sheet nester', () => {
  it('fits small pieces on one sheet and reports the utilization', () => {
    const { sheets, unplaced } = nest([piece(1000, 500), piece(1000, 500), piece(1000, 500), piece(1000, 500)])

    expect(unplaced).toEqual([])
    expect(sheets).toHaveLength(1)
    expect(sheets[0]!.utilization).toBeCloseTo(2_000_000 / (2750 * 1830))
    expect(sheets[0]!.largestOffcut!.length).toBeGreaterThan(600)
    expectValid(sheets[0]!, 3)
  })

  it('turns a piece when that saves a sheet, unless rotation is off', () => {
    const stock = { length: 2100, width: 1200 }
    const pieces = () => [piece(1200, 900), piece(1200, 900)]

    const turned = nest(pieces(), { kerf: 0, trim: 0 }, stock)
    expect(turned.sheets).toHaveLength(1)
    expect(turned.sheets[0]!.pieces.filter(p => p.rotated)).toHaveLength(1)

    expect(nest(pieces(), { kerf: 0, trim: 0, allowRotation: false }, stock).sheets).toHaveLength(2)
  })

  it('keeps the saw kerf between pieces', () => {
    const stock = { length: 2000, width: 1000 }

    expect(nest([piece(1000, 1000), piece(1000, 1000)], { kerf: 0, trim: 0 }, stock).sheets).toHaveLength(1)
    expect(nest([piece(1000, 1000), piece(1000, 1000)], { kerf: 3, trim: 0 }, stock).sheets).toHaveLength(2)
  })

  it('opens new sheets as needed: four 1300 × 900 per sheet', () => {
    const { sheets } = nest(Array.from({ length: 5 }, () => piece(1300, 900)))

    expect(sheets.map(s => s.pieces.length)).toEqual([4, 1])
    sheets.forEach(s => expectValid(s, 3))
  })

  it('never overlaps pieces of many sizes', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const pieces = Array.from({ length: 40 }, () => piece(150 + Math.round(random() * 1200), 80 + Math.round(random() * 600)))
    const { sheets, unplaced } = nest(pieces)

    expect(unplaced).toEqual([])
    expect(sheets.flatMap(s => s.pieces)).toHaveLength(40)
    sheets.forEach(s => expectValid(s, 3))
  })

  it('leaves pieces bigger than the sheet out, and gives a tight piece a sheet without trim', () => {
    const { sheets, unplaced } = nest([piece(3000, 500), piece(2745, 1000)])

    expect(unplaced.map(p => p.length)).toEqual([3000])
    expect(sheets).toHaveLength(1)
    expect(sheets[0]!.trim).toBe(0)
  })
})

describe('bar cutter', () => {
  it('cuts longest first into the first bar with room, keeping the kerf', () => {
    const lengths = [732, 1340, 740, 732, 1340, 740, 732, 732]
    const { bars, unplaced } = new BarCutter(6000, 3).cut(lengths.map(l => piece(l, 0)))

    expect(unplaced).toEqual([])
    expect(bars).toHaveLength(2)
    expect(bars[0]!.cuts.map(c => c.start)).toEqual([0, 1343, 2686, 3429, 4172, 4907])
    expect(bars[1]!.cuts.map(c => c.length)).toEqual([732, 732])
    expect(bars[0]!.remaining).toBe(6000 - (2 * 1340 + 2 * 740 + 2 * 732) - 6 * 3)
  })

  it('reports cuts longer than a bar', () => {
    expect(new BarCutter(6000, 3).cut([piece(6500, 0)]).unplaced).toHaveLength(1)
  })
})

describe('cut plan and estimate', () => {
  it('charges the sheets the plan actually uses', () => {
    const wardrobe = byName('Armário 2 portas')
    const estimate = estimateFurniture(wardrobe, materialsSeed, settings)
    const plan = estimate.plan.forMaterial(MDF_FREIJO_18)!
    const line = estimate.lines.find(l => l.material.id === MDF_FREIJO_18)!

    expect(plan.type).toBe('sheet')
    expect(line.stock_units).toBe(plan.stockUnits)
    expect(line.stock_units).toBe(2)
    expect(line.utilization).toBeGreaterThan(0.5)
    expect(line.cost).toBeCloseTo(2 * 419.9)
  })

  it('splits an oversize panel into pieces that are nested with the rest', () => {
    const panel = byName('Painel de TV')
    const plan = CutPlan.build(panel.parts, materialsSeed, { kerf: 3, trim: 10, policy: 'add_piece' }).forMaterial(MDF_FREIJO_18)!

    expect(plan.composed).toHaveLength(1)
    expect(plan.composed[0]!.pieces).toBe(2)
    expect(plan.type === 'sheet' && plan.unplaced).toEqual([])
    expect(plan.pieces.filter(p => p.split).map(p => [p.length, p.width])).toEqual([[1500, 1100], [1500, 1100]])

    const alerts = estimateFurniture(panel, materialsSeed, { ...settings, oversize_policy: 'add_piece' }).alerts
    expect(alerts.find(a => a.code === 'composed')?.message).toContain('2 pedaços emendados')
    expect(estimateFurniture(panel, materialsSeed, settings).alerts.find(a => a.code === 'oversize')?.level).toBe('warning')
  })

  it('welds bars longer than the stock from equal lengths', () => {
    const rail = makePart({ name: 'Viga', material_id: TUBE_30, width_mm: 7000, height_mm: 30, depth_mm: 30, x_mm: 0, y_mm: 0, z_mm: 0 })
    const plan = CutPlan.build([rail], materialsSeed, { kerf: 3, trim: 10, policy: 'add_piece' }).forMaterial(TUBE_30)!

    expect(plan.type === 'bar' && plan.bars.map(b => b.cuts.map(c => c.length))).toEqual([[3500], [3500]])
  })

  it('charges glass sold by the square metre by the area cut', () => {
    const glass = makePart({ name: 'Tampo de vidro', material_id: GLASS_8, width_mm: 1000, height_mm: 8, depth_mm: 500, x_mm: 0, y_mm: 0, z_mm: 0 })
    const line = estimateFurniture({ parts: [glass], accessories: [] }, materialsSeed, settings).lines[0]!

    expect(line.stock_units).toBe(1)
    expect(line.cost).toBeCloseTo(0.5 * 1.1 * 210)
  })

  it('stays as it is while a part is dragged', () => {
    const furniture = reactive(structuredClone(byName('Estante de livros') ?? furnitureSeed[0]!))
    let runs = 0
    const estimate = computed(() => {
      runs++
      return estimateFurniture(furniture, materialsSeed, settings)
    })
    const before = estimate.value

    furniture.parts[0]!.x_mm += 10
    expect(estimate.value).toBe(before)
    furniture.parts[0]!.height_mm -= 10
    expect(estimate.value).not.toBe(before)
    expect(runs).toBe(2)
  })
})

describe('bill of materials', () => {
  const wardrobe = byName('Armário 2 portas')
  const materials = new Map(materialsSeed.map(m => [m.id, m]))
  const analysis = analyzeFurniture(wardrobe, materials, analysisSeed)
  const build = (accessories = wardrobe.accessories) => new BillOfMaterials({
    furniture: { ...wardrobe, accessories },
    materials: materialsSeed,
    estimate: estimateFurniture({ ...wardrobe, accessories }, materialsSeed, settings),
    fasteners: analysis.fasteners,
  })

  it('groups identical parts and codes them in cutting order', () => {
    const bom = build()

    expect(bom.parts.map(r => [r.code, r.names.join(' / '), r.quantity])).toEqual([
      ['P1', 'Fundo', 1],
      ['P2', 'Lateral esquerda / Lateral direita', 2],
      ['P3', 'Porta 1 / Porta 2', 2],
      ['P4', 'Base / Tampo', 2],
      ['P5', 'Prateleira 1 / Prateleira 2 / Prateleira 3', 3],
    ])
    expect(bom.parts[1]).toMatchObject({ length: 2100, width: 528, thickness: 18 })
    expect(bom.partCount).toBe(wardrobe.parts.length)
    expect(bom.codeOf(wardrobe.parts[0]!.uid)).toBe('P2')
  })

  it('lists the predicted hardware and what is still out of the cost', () => {
    const missing = build([])
    const hinges = missing.purchases.find(p => p.material.name.startsWith('Dobradiça'))!

    expect(missing.hardwareCount('hinge')).toBe(10)
    expect(hinges).toMatchObject({ quantity: 10, status: 'missing' })
    expect(missing.pendingHardwareCost).toBeCloseTo(10 * 6.9)
    expect(missing.unmatchedHardware.length).toBeGreaterThan(0)

    const included = build([{ material_id: hinges.material.id, quantity: 10 }])
    expect(included.purchases.find(p => p.material.id === hinges.material.id)!.status).toBe('included')
    expect(included.pendingHardwareCost).toBe(0)
    expect(included.total).toBeCloseTo(missing.total + 10 * 6.9)
  })

  it('exports CSV files with semicolons and decimal commas', () => {
    const bom = build()
    const csv = new ProductionCsv(bom, { name: 'Armário; 2 portas', size: { width_mm: 900, height_mm: 2100, depth_mm: 552 }, date: new Date('2026-12-22T10:00:00'), currency: 'BRL' })
    const list = csv.billOfMaterials().split('\r\n')
    const cuts = csv.cutPlan().split('\r\n')

    expect(list[0]).toBe('Lista de materiais;"Armário; 2 portas"')
    expect(list).toContain('P2;Lateral esquerda, Lateral direita;;MDF Freijó 18 mm;2100;528;18;;;2100;528;2;1')
    expect(list.some(l => l.startsWith('Total estimado;') && l.includes(','))).toBe(true)
    expect(cuts.filter(l => l.startsWith('MDF Freijó 18 mm;Chapa'))).toHaveLength(9)
    expect(cuts.some(l => /^MDF Freijó 18 mm;Chapa 1 de 2;P2;Lateral (esquerda|direita);2100;528;/.test(l))).toBe(true)
  })
})

describe('ProductionBatch', () => {
  const wardrobe = byName('Armário 2 portas')
  const other = furnitureSeed.find(f => f.id !== wardrobe.id && f.parts.length)!
  const batch = (...items: typeof furnitureSeed) =>
    new ProductionBatch(items.map((furniture, i) => ({ uid: `u${i}`, furniture })), materialsSeed, settings)

  it('adds up the same furniture placed twice, in the same lines', () => {
    const [one, two] = [batch(wardrobe), batch(wardrobe, wardrobe)]

    expect(two.bom.partCount).toBe(one.bom.partCount * 2)
    expect(two.bom.parts).toHaveLength(one.bom.parts.length)
    expect(two.bom.hardwareCount()).toBe(one.bom.hardwareCount() * 2)
    expect(two.bom.parts[0]!.furniture).toEqual([{ name: wardrobe.name, quantity: two.bom.parts[0]!.quantity }])
    expect(two.furniture).toEqual([{ name: wardrobe.name, quantity: 2 }])
  })

  it('buys no more stock together than apart', () => {
    const units = (b: ProductionBatch) => b.bom.materials.reduce((sum, line) => sum + line.stock_units, 0)

    expect(units(batch(wardrobe, wardrobe, other))).toBeLessThanOrEqual(2 * units(batch(wardrobe)) + units(batch(other)))
    expect(batch(wardrobe, other).bom.partCount).toBe(wardrobe.parts.length + other.parts.length)
  })

  it('is empty when nothing is chosen, and says where each part goes in the CSV', () => {
    expect(batch().bom.partCount).toBe(0)
    expect(batch().bom.total).toBe(0)

    const { bom, furniture } = batch(wardrobe, other)
    const list = new ProductionCsv(bom, { name: 'Casa', furniture, date: new Date(), currency: 'BRL' }).billOfMaterials()
    expect(list).toContain('Pedaços por peça;Móveis')
    expect(list).toContain(`${wardrobe.name} (`)
  })

  it('tells which module equal parts came with', () => {
    const [part] = wardrobe.parts
    const from = (uid: string, name: string) => ({ ...part!, uid, name: 'Porta', module: { uid: name, name } })
    const kitchen = { ...wardrobe, parts: [from('a', 'Módulo da pia'), from('b', 'Módulo do forno')], mechanisms: [], joint_overrides: [] }
    const { bom } = batch(kitchen)

    expect(bom.parts).toMatchObject([{ names: ['Porta'], modules: ['Módulo da pia', 'Módulo do forno'], quantity: 2 }])
    expect(bom.plan.sheetPlans.flatMap(p => p.pieces).map(p => p.name)).toEqual(['Porta · Módulo da pia', 'Porta · Módulo do forno'])
  })
})
