import type { FurnitureInput, FurniturePart, Material, PartRole } from '@/types'
import { NO_ROTATION } from '@/engine/rotation'
import { describe, expect, it } from 'vitest'
import { DEFAULT_FASTENING } from '@/engine/rules'
import { furnitureExample } from '@/test/fixtures/catalog'
import { furnitureSeed } from '@/test/fixtures/furniture'
import { MDF_BACK_6, MDF_WHITE_15, materialsSeed } from '@/test/fixtures/materials'
import { analysisSeed } from '@/test/fixtures/settings'
import { findContacts, spread } from './geometry'
import { applyHardware, hardwareUpdates, matchHardware } from './hardware'
import { analyzeFurniture } from './index'
import { createContext } from './context'

const materials = new Map(materialsSeed.map(m => [m.id, m]))

let next = 0
function part(name: string, size: [number, number, number], at: [number, number, number], role: PartRole = 'structure', material_id = MDF_WHITE_15): FurniturePart {
  return { uid: `p${next++}`, name, role, material_id, width_mm: size[0], height_mm: size[1], depth_mm: size[2], x_mm: at[0], y_mm: at[1], z_mm: at[2], rotation: NO_ROTATION, banded_edges: [], cuts: [], fasteners: [], module: null }
}

function analyze(parts: FurniturePart[], mounting: FurnitureInput['mounting'] = 'floor', load_profile: FurnitureInput['load_profile'] = 'medium') {
  return analyzeFurniture({ parts, mounting, load_profile }, materials, analysisSeed)
}

/** Open box 600 × 400 × 300 of 15 mm MDF: two sides standing on the floor, base and top between them. */
function box(extra: FurniturePart[] = []) {
  return [
    part('Lateral esquerda', [15, 400, 300], [0, 0, 0]),
    part('Lateral direita', [15, 400, 300], [585, 0, 0]),
    part('Base', [570, 15, 300], [15, 0, 0]),
    part('Tampo', [570, 15, 300], [15, 385, 0]),
    ...extra,
  ]
}

describe('geometry', () => {
  it('finds face contacts and overlaps', () => {
    const [left, , base] = box()
    const overlapping = part('Intrusa', [100, 100, 100], [0, 0, 0])
    const { contacts, collisions } = findContacts([left!, base!, overlapping])

    expect(contacts).toHaveLength(1)
    expect(contacts[0]).toMatchObject({ axis: 0, side: 1 })
    expect(collisions.map(c => [c.a.name, c.b.name])).toContainEqual(['Lateral esquerda', 'Intrusa'])
  })

  it('spreads fasteners keeping distance from the ends', () => {
    expect(spread(0, 300, 150, 40)).toEqual([40, 150, 260])
    expect(spread(0, 100, 150, 40)).toEqual([25, 75])
    expect(spread(0, 40, 150, 40)).toEqual([20])
  })
})

describe('screws', () => {
  const { picker } = createContext({ parts: [], mounting: 'floor', load_profile: 'light' }, materials, analysisSeed)

  it('picks about 1.5× the crossed thickness of thread', () => {
    expect(picker.screw(15, 300, 15)).toEqual({ diameter: 4, length: 40, short: false })
    expect(picker.screw(18, 300, 18)).toEqual({ diameter: 4, length: 45, short: false })
    expect(picker.screw(15, 300, 12)).toMatchObject({ diameter: 3.5 })
  })

  it('never goes through the receiving part', () => {
    expect(picker.screw(15, 20)).toEqual({ diameter: 3.5, length: 30, short: true })
  })
})

describe('joints', () => {
  it('screws the sides into the base and top edges, three per 300 mm', () => {
    const analysis = analyze(box())
    const screws = analysis.joints.filter(j => j.method === 'screws')

    expect(screws).toHaveLength(4)
    expect(screws.every(j => j.fastener?.quantity === 3 && j.fastener.spec === 'Parafuso 4,0 × 40')).toBe(true)
    expect(analysis.checks.filter(c => c.level === 'error')).toEqual([])
  })

  it('nails a thin back and hangs adjustable shelves on pins', () => {
    const parts = box([
      part('Fundo', [600, 400, 6], [0, 0, -6], 'back', MDF_BACK_6),
      part('Prateleira', [570, 15, 280], [15, 200, 0], 'adjustable_shelf'),
    ])
    const analysis = analyze(parts.map(p => ({ ...p, z_mm: p.z_mm + 6 })))
    const methods = analysis.joints.map(j => j.method)

    expect(methods.filter(m => m === 'nails')).toHaveLength(4)
    expect(methods.filter(m => m === 'pins')).toHaveLength(2)
    expect(analysis.fasteners).toContainEqual({ kind: 'pin', spec: 'Pino suporte 5 mm', size: { diameter: 5 }, quantity: 4 })
  })

  it('uses dowels for edge to edge joints', () => {
    const analysis = analyze([
      part('Tampo A', [500, 15, 300], [0, 0, 0]),
      part('Tampo B', [500, 15, 300], [500, 0, 0]),
    ])

    expect(analysis.joints.find(j => j.method === 'dowels')?.fastener).toMatchObject({ kind: 'dowel', quantity: 3 })
    expect(analysis.checks.map(c => c.code)).toContain('butt_joint')
  })

  it('keeps dowels inside the parts, deeper into the edge than into a thin side', () => {
    const parts = box()
    const { joints } = analyzeFurniture({ parts, mounting: 'floor', load_profile: 'light', fastening: { ...DEFAULT_FASTENING, wood_method: 'dowels' } }, materials, analysisSeed)
    const dowels = joints.filter(j => j.method === 'dowels')
    const [left, right] = [Math.min(...parts.map(p => p.x_mm)), Math.max(...parts.map(p => p.x_mm + p.width_mm))]

    expect(dowels.length).toBeGreaterThan(0)
    for (const { level, fastener, markers } of dowels) {
      expect(level).toBe('ok')
      expect(fastener?.spec).toContain('30')
      for (const { head, tip } of markers) {
        expect(Math.min(head[0], tip[0])).toBeGreaterThan(left)
        expect(Math.max(head[0], tip[0])).toBeLessThan(right)
      }
    }
  })
})

describe('support', () => {
  it('flags a part that does not touch anything', () => {
    const analysis = analyze(box([part('Prateleira solta', [400, 15, 200], [100, 150, 50])]))
    const floating = analysis.checks.find(c => c.code === 'floating')

    expect(floating?.level).toBe('error')
    expect(floating?.message).toContain('Prateleira solta')
    expect(analysis.partLevels.get(floating!.part_uids[0]!)).toBe('error')
  })

  it('requires something against the wall for wall-mounted furniture', () => {
    const analysis = analyze(box().map(p => ({ ...p, z_mm: 50 })), 'wall')

    expect(analysis.checks.map(c => c.code)).toContain('no_wall')
  })

  it('hangs a niche on brackets inside its sides', () => {
    const analysis = analyze(box(), 'wall', 'light')
    const brackets = analysis.joints.filter(j => j.method === 'brackets')

    expect(brackets).toHaveLength(2)
    expect(analysis.supported.size).toBe(4)
    expect(analysis.checks.find(c => c.code === 'wall_anchor')?.level).toBe('info')
  })

  it('detects overlapping parts', () => {
    const analysis = analyze(box([part('Duplicada', [570, 15, 300], [15, 0, 0])]))

    expect(analysis.checks.map(c => c.code)).toContain('collision')
  })
})

describe('structure', () => {
  it('warns that a long thin shelf will sag, suggesting a thicker panel', () => {
    const analysis = analyze([
      part('Lateral esquerda', [15, 600, 300], [0, 0, 0]),
      part('Lateral direita', [15, 600, 300], [1215, 0, 0]),
      part('Prateleira', [1200, 15, 300], [15, 300, 0], 'shelf'),
    ], 'floor', 'heavy')
    const sag = analysis.checks.find(c => c.code === 'sag')

    expect(sag?.level).toBe('warning')
    expect(sag?.hint).toMatch(/use \d+ mm|reduza o vão/i)
  })

  it('rejects a shelf that only hangs from screws in its back edge', () => {
    const tvPanel = furnitureSeed.find(f => f.name === 'Painel de TV')!
    const analysis = analyzeFurniture(tvPanel, materials, analysisSeed)

    expect(analysis.checks.find(c => c.code === 'cantilever' && c.level === 'error')?.message).toContain('Prateleira inferior')
    expect(analysis.joints.some(j => j.method === 'wall_anchors')).toBe(true)
  })

  it('warns that a light nightstand tips over with an open drawer', () => {
    const nightstand = furnitureExample('Criado-mudo 2 gavetas')
    const analysis = analyzeFurniture(nightstand, materials, analysisSeed)

    expect(analysis.joints.filter(j => j.method === 'slides' && j.fastener)).toHaveLength(2)
    expect(analysis.checks.find(c => c.code === 'tipping')?.level).toBe('warning')
  })

  it('says a tall, shallow bookcase tips over and racks without a back', () => {
    const analysis = analyze([
      part('Lateral esquerda', [18, 1800, 400], [0, 0, 0]),
      part('Lateral direita', [18, 1800, 400], [782, 0, 0]),
      part('Base', [764, 18, 400], [18, 0, 0]),
      part('Tampo', [764, 18, 400], [18, 1782, 0]),
    ])
    const codes = analysis.checks.map(c => c.code)

    expect(analysis.checks.find(c => c.code === 'tipping')?.level).toBe('error')
    expect(codes).toContain('racking')
    const low = analyze(box(), 'floor', 'light')
    expect(low.checks.filter(c => c.code === 'tipping' && c.level !== 'info')).toEqual([])
  })

  it('puts more hinges on tall doors', () => {
    const wardrobe = furnitureExample('Armário branco')
    const analysis = analyzeFurniture(wardrobe, materials, analysisSeed)
    const hinges = analysis.joints.filter(j => j.method === 'hinges')

    expect(hinges.map(j => j.fastener?.quantity)).toEqual([5, 5])
    expect(analysis.checks.filter(c => c.level === 'error')).toEqual([])
  })

  it('finds no errors in the generated furniture', () => {
    for (const furniture of furnitureSeed.filter(f => f.name !== 'Painel de TV'))
      expect(analyzeFurniture(furniture, materials, analysisSeed).checks.filter(c => c.level === 'error'), furniture.name).toEqual([])
  })
})

describe('hardware', () => {
  it('maps fasteners to registered materials and buying units', () => {
    const pin: Material = { ...materialsSeed[0]!, id: 900, name: 'Suporte de prateleira', kind: 'hardware', family: null, hardware_kind: 'pin', diameter_mm: 5, length_mm: null, unit: 'unit' }
    const matches = matchHardware([
      { kind: 'screw', spec: 'Parafuso 4,0 × 40', size: { diameter: 4, length: 40 }, quantity: 130 },
      { kind: 'screw', spec: 'Parafuso 3,5 × 16', size: { diameter: 3.5, length: 16 }, quantity: 12 },
      { kind: 'hinge', spec: 'Dobradiça caneco 35 mm', size: { diameter: 35 }, quantity: 6 },
      { kind: 'slide', spec: 'Corrediça telescópica 450 mm', size: { length: 450 }, quantity: 4 },
      { kind: 'pin', spec: 'Pino suporte 5 mm', size: { diameter: 5 }, quantity: 8 },
      { kind: 'wall_anchor', spec: 'Bucha S8 + parafuso 5,0 × 60', size: { diameter: 8 }, quantity: 4 },
    ], [...materialsSeed, pin])

    expect(matches.at(-1)?.material).toBeNull()
    expect(matches[1]?.material).toBeNull()

    const updates = hardwareUpdates(matches)
    const quantity = (name: string) => updates.find(u => u.material.name.startsWith(name))?.quantity

    expect(quantity('Parafuso 4,0 × 40')).toBe(2)
    expect(quantity('Dobradiça')).toBe(6)
    expect(quantity('Corrediça')).toBe(2)
    expect(quantity('Suporte')).toBe(8)

    const accessories = applyHardware([{ material_id: 11, quantity: 2 }, { material_id: 9, quantity: 1 }], updates)
    expect(accessories).toContainEqual({ material_id: 11, quantity: 2 })
    expect(accessories.filter(a => a.material_id === 9)).toEqual([{ material_id: 9, quantity: 6 }])
  })
})
