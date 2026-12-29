import type { FurnitureInput, FurniturePart, PartRole } from '@/types'
import { NO_ROTATION } from '@/engine/rotation'
import { describe, expect, it } from 'vitest'
import { FurnitureDocument, normalizeFurniture } from '@/domain/furniture'
import { EdgeBanding } from '@/domain/production'
import { furnitureExample, moduleSeed } from '@/test/fixtures/catalog'
import { materialsSeed, MDF_WHITE_15 } from '@/test/fixtures/materials'
import { analysisSeed } from '@/test/fixtures/settings'
import { analyzeFurniture } from './index'

const byId = new Map(materialsSeed.map(m => [m.id, m]))

function part(uid: string, size: [number, number, number], at: [number, number, number], role: PartRole = 'structure'): FurniturePart {
  return { uid, name: uid, role, material_id: MDF_WHITE_15, width_mm: size[0], height_mm: size[1], depth_mm: size[2], x_mm: at[0], y_mm: at[1], z_mm: at[2], rotation: NO_ROTATION, banded_edges: [], cuts: [], fasteners: [], module: null }
}

function furniture(parts: FurniturePart[]) {
  return normalizeFurniture({ name: 'Teste', parts, mechanisms: [], joint_overrides: [], accessories: [], mounting: 'floor', load_profile: 'medium' } as unknown as FurnitureInput)
}

const cabinet = [
  part('left', [15, 700, 400], [0, 0, 0]),
  part('right', [15, 700, 400], [585, 0, 0]),
  part('base', [570, 15, 400], [15, 0, 0]),
  part('top', [570, 15, 400], [15, 685, 0]),
]
const gapsOf = (input: FurnitureInput) => analyzeFurniture(input, byId, analysisSeed).checks.filter(c => c.code === 'door_gap')

describe('gaps around doors', () => {
  it('flags doors drawn with no gap, and the fix leaves the gaps from the settings', () => {
    const input = furniture([...cabinet, part('door-a', [300, 700, 15], [0, 0, 400], 'door'), part('door-b', [300, 700, 15], [300, 0, 400], 'door')])
    const found = gapsOf(input)
    expect(found.length).toBeGreaterThan(0)

    const doc = new FurnitureDocument(input)
    doc.applyShifts(found.flatMap(c => c.fix!.shifts))

    expect(gapsOf(doc.data)).toEqual([])
    const [a, b] = [doc.part('door-a')!, doc.part('door-b')!]
    expect(b.x_mm - (a.x_mm + a.width_mm)).toBeCloseTo(3)
    expect(a.x_mm).toBeCloseTo(1.5)
    expect(b.x_mm + b.width_mm).toBeCloseTo(598.5)
  })

  it('finds nothing to fix in a wardrobe the API built', () => {
    expect(gapsOf(furnitureExample('Armário 2 portas'))).toEqual([])
  })
})

describe('drawer slides', () => {
  it('draws the slides of a drawer, and flags and fixes one that needs more room', () => {
    const doc = new FurnitureDocument(furniture([]))
    const { parts, mechanisms } = moduleSeed('base-3-drawers')
    doc.addParts(parts, mechanisms)
    const slides = () => analyzeFurniture(doc.data, byId, analysisSeed)
    expect(slides().rails).toHaveLength(6)
    expect(slides().checks.filter(c => c.id.startsWith('slide-gap'))).toEqual([])

    doc.data.mechanisms.find(m => m.kind === 'slide')!.clearance_mm = 20
    const tight = slides().checks.find(c => c.id.startsWith('slide-gap'))!
    expect(tight.title).toBe('Sem espaço para a corrediça')
    doc.applyShifts(tight.fix!.shifts)
    expect(slides().checks.filter(c => c.id.startsWith('slide-gap'))).toEqual([])
    const [a] = slides().rails
    expect(a!.box.max[0] - a!.box.min[0]).toBeCloseTo(20)
  })
})

describe('edge tape', () => {
  it('cuts the panel smaller by the tape on each edge, and follows the part when it turns', () => {
    const material = { ...byId.get(MDF_WHITE_15)!, edge_band_mm: 1 }
    const door: FurniturePart = { ...part('door', [400, 700, 15], [0, 0, 0], 'door'), banded_edges: ['left', 'right', 'top', 'bottom'] }
    const banding = new EdgeBanding(door, material)
    expect(banding.cut).toMatchObject({ length: 698, width: 398, thickness: 15 })
    expect(banding.metres).toBeCloseTo(2.2)
    expect(banding.code).toBe('2C 2L')

    const doc = new FurnitureDocument(furniture([{ ...door, banded_edges: ['top'] }]))
    doc.turnParts(['door'], 2)
    expect(['left', 'right']).toContain(doc.part('door')!.banded_edges[0])
  })
})
