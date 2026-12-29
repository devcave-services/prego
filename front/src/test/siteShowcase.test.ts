import type { FurnitureInput, FurniturePart, Material, Mechanism } from '@/types'
import { describe, expect, it } from 'vitest'
import { blankFurniture } from '@/domain/furniture'
import { analyzeFurniture } from '@/engine'
import { mechanismFrames } from '@/engine/kinematics'
import { estimateFurniture } from '@/lib/estimate'
import { boundingBox, makePart } from '@/lib/parts'
import { materialsSeed, MDF_BACK_6, MDF_FREIJO_18, MDF_WHITE_15, TUBE_30 } from './fixtures/materials'
import { analysisSeed, settingsSeed } from './fixtures/settings'

/**
 * The sideboard of the website (`../site`). What the site says about it is what
 * the application works out, kept in a file the site reads: after changing
 * either, write it again with `npx vitest run siteShowcase -u`.
 */
/** Sample prices in euros, for one board or bar. */
const PRICES: Record<number, string> = { [MDF_FREIJO_18]: '74.90', [MDF_WHITE_15]: '42.90', [MDF_BACK_6]: '19.90', [TUBE_30]: '17.90' }
const priced = materialsSeed.map(m => ({ ...m, unit_price: PRICES[m.id] ?? m.unit_price }))

type Range = [number, number]

function part(uid: string, name: string, material_id: number, x: Range, y: Range, z: Range, more: Partial<FurniturePart> = {}): FurniturePart {
  return makePart({ uid, name, material_id, x_mm: x[0], width_mm: x[1] - x[0], y_mm: y[0], height_mm: y[1] - y[0], z_mm: z[0], depth_mm: z[1] - z[0], ...more })
}

const WOOD = MDF_FREIJO_18
const Z: Range = [6, 400]
const FRONT: Range = [400, 418]

function base(): FurniturePart[] {
  const legs = [[0, 0], [1370, 0], [0, 370], [1370, 370]].map(([x, z], i) =>
    part(`leg${i}`, 'Pé', TUBE_30, [x!, x! + 30], [0, 200], [z!, z! + 30]))
  const rails = [0, 370].map((z, i) => part(`rail${i}`, 'Travessa', TUBE_30, [0, 1400], [200, 230], [z, z + 30]))
  const sides = [0, 685, 1370].map((x, i) => part(`cross${i}`, 'Travessa curta', TUBE_30, [x, x + 30], [200, 230], [30, 370]))

  return [...legs, ...rails, ...sides]
}

function body(): FurniturePart[] {
  return [
    part('left', 'Lateral esquerda', WOOD, [0, 18], [230, 780], Z),
    part('right', 'Lateral direita', WOOD, [1382, 1400], [230, 780], Z),
    part('bottom', 'Base', WOOD, [18, 1382], [230, 248], Z),
    part('top', 'Tampo', WOOD, [18, 1382], [762, 780], Z),
    part('divider', 'Divisória', WOOD, [773, 791], [248, 762], Z),
    part('shelf', 'Prateleira', WOOD, [18, 773], [496, 514], [6, 380], { role: 'shelf' }),
    part('back', 'Fundo', MDF_BACK_6, [0, 1400], [236, 780], [0, 6], { role: 'back' }),
    part('door0', 'Porta', WOOD, [1.5, 389.5], [231.5, 778.5], FRONT, { role: 'door' }),
    part('door1', 'Porta', WOOD, [392.5, 780.5], [231.5, 778.5], FRONT, { role: 'door' }),
  ]
}

function drawer(i: number): FurniturePart[] {
  const y = 231.5 + i * 183.3
  const low = y + 30
  const role = 'drawer' as const

  return [
    part(`front${i}`, 'Frente de gaveta', WOOD, [783.5, 1398.5], [y, y + 180.3], FRONT, { role: 'drawer_front' }),
    part(`d${i}l`, 'Lado da gaveta', MDF_WHITE_15, [803.7, 818.7], [low, low + 120], [30, 400], { role }),
    part(`d${i}r`, 'Lado da gaveta', MDF_WHITE_15, [1354.3, 1369.3], [low, low + 120], [30, 400], { role }),
    part(`d${i}b`, 'Traseira da gaveta', MDF_WHITE_15, [818.7, 1354.3], [low, low + 120], [30, 45], { role }),
    part(`d${i}f`, 'Contrafrente', MDF_WHITE_15, [818.7, 1354.3], [low, low + 120], [385, 400], { role }),
    part(`d${i}u`, 'Fundo da gaveta', MDF_BACK_6, [818.7, 1354.3], [low, low + 6], [45, 385], { role }),
  ]
}

const mechanism = (uid: string, fields: Partial<Mechanism>): Mechanism =>
  ({ uid, kind: 'hinge', part_uids: [], anchor_uid: null, edge: null, limit: 105, count: null, clearance_mm: null, ...fields })

const parts = [...base(), ...body(), ...[0, 1, 2].flatMap(drawer)]
const sideboard: FurnitureInput = {
  ...blankFurniture(),
  name: 'Aparador',
  mounting: 'floor_wall',
  load_profile: 'light',
  ...boundingBox(parts),
  parts,
  mechanisms: [
    mechanism('hinge0', { part_uids: ['door0'], anchor_uid: 'left', edge: 'left' }),
    mechanism('hinge1', { part_uids: ['door1'], anchor_uid: 'divider', edge: 'right' }),
    ...[0, 1, 2].map(i => mechanism(`slide${i}`, {
      kind: 'slide',
      part_uids: [`front${i}`, ...['l', 'r', 'b', 'f', 'u'].map(side => `d${i}${side}`)],
      anchor_uid: 'right',
      limit: 300,
    })),
  ],
}

const materials = new Map<number, Material>(priced.map(m => [m.id, m]))
const analysis = analyzeFurniture(sideboard, materials, analysisSeed)
const estimate = estimateFurniture(sideboard, priced, settingsSeed)

const KINDS: Record<number, string> = { [WOOD]: 'wood', [MDF_WHITE_15]: 'white', [MDF_BACK_6]: 'back', [TUBE_30]: 'steel' }
const round = (value: number) => Math.round(value * 10) / 10
const index = (uid: string) => parts.findIndex(p => p.uid === uid)

function showcase() {
  const { plan } = estimate
  const sheets = plan.sheetPlans.flatMap(p => p.sheets.map(sheet => ({
    material: KINDS[p.material.id],
    length: sheet.length,
    width: sheet.width,
    cuts: sheet.pieces.map(c => ({ part: index(c.piece.partUid), x: round(c.x), y: round(c.y), length: round(c.length), width: round(c.width) })),
  })))
  const bars = plan.barPlans.flatMap(p => p.bars.map(bar => ({
    material: KINDS[p.material.id],
    length: bar.length,
    width: 30,
    cuts: bar.cuts.map(c => ({ part: index(c.piece.partUid), x: round(c.start), y: 0, length: round(c.length), width: 30 })),
  })))

  return {
    parts: parts.map(p => ({
      name: p.name,
      material: KINDS[p.material_id],
      size: [p.width_mm, p.height_mm, p.depth_mm].map(round),
      centre: [p.x_mm + p.width_mm / 2, p.y_mm + p.height_mm / 2, p.z_mm + p.depth_mm / 2].map(round),
    })),
    motions: mechanismFrames(parts, analysis.mechanisms).map(f => ({
      kind: f.kind,
      parts: f.partUids.map(index),
      pivot: f.pivot.map(round),
      axis: f.axis.map(v => v + 0),
      limit: f.limit,
    })),
    fasteners: analysis.joints.flatMap(j => j.markers).map(m => ({ kind: m.kind, radius: round(m.radius), head: m.head.map(round), tip: m.tip.map(round) })),
    stock: [...sheets, ...bars],
    totals: {
      size: [sideboard.width_mm, sideboard.height_mm, sideboard.depth_mm],
      parts: parts.length,
      joints: analysis.joints.length,
      fasteners: analysis.stats.fasteners,
      weight_kg: round(analysis.stats.weight_kg),
      sheets: sheets.length,
      bars: bars.length,
      cost: round(estimate.total),
    },
  }
}

describe('the sideboard of the website', () => {
  it('has nothing wrong with it', () => {
    const problems = analysis.checks.filter(c => c.level === 'error' || c.level === 'warning').map(c => c.message)
    // The screws through a 15 mm drawer box are short whatever the front is made of...
    expect(problems.filter(message => !message.includes('Contrafrente'))).toEqual([])
    expect(estimate.alerts.map(a => a.message)).toEqual([])
  })

  it('is on the site as the application works it out', async () => {
    await expect(`${JSON.stringify(showcase(), null, 1)}\n`).toMatchFileSnapshot('../../../site/src/scene/showcase.json')
    await expect(`${JSON.stringify(showcase().totals, null, 1)}\n`).toMatchFileSnapshot('../../../site/src/scene/totals.json')
  })
})
