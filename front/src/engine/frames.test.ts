import type { FurnitureInput } from '@/types'
import { describe, expect, it } from 'vitest'
import { jointKey } from '@/domain/furniture'
import { DEFAULT_FASTENING } from '@/engine/rules'
import { estimateFurniture } from '@/lib/estimate'
import { makePart } from '@/lib/parts'
import { furnitureExample } from '@/test/fixtures/catalog'
import { materialsSeed, TUBE_20X40, TUBE_30 } from '@/test/fixtures/materials'
import { analysisSeed, settingsSeed } from '@/test/fixtures/settings'
import { analyzeFurniture } from './index'

const materials = new Map(materialsSeed.map(m => [m.id, m]))
const table = furnitureExample('Mesa industrial')
const named = (furniture: FurnitureInput, name: string) => furniture.parts.find(p => p.name === name)!

describe('welded tube frames', () => {
  const analysis = analyzeFurniture(table, materials, analysisSeed)
  const between = (a: string, b: string) => analysis.joints.find(j => j.key === jointKey(named(table, a).uid, named(table, b).uid))!

  it('welds the rails to the legs, screws the top to the rails and rests it on the legs', () => {
    expect(between('Perna 1', 'Travessa traseira').method).toBe('weld')
    expect(between('Travessa traseira', 'Tampo')).toMatchObject({ method: 'screws', fastener: { quantity: 10 } })
    // A screw can't go into an open tube end...
    expect(between('Perna 1', 'Tampo').method).toBe('bearing')
  })

  it('checks the rails as beams and the legs as columns, and passes', () => {
    expect(analysis.checks.filter(c => c.level !== 'info')).toEqual([])
    expect(analysis.checks.filter(c => c.code === 'sag')).toHaveLength(4)
    expect(analysis.checks.filter(c => c.code === 'buckling')).toHaveLength(4)
  })

  it('warns when a long rail of a small tube sags', () => {
    const long = furnitureExample('Bancada comprida')
    const checks = analyzeFurniture({ ...long, load_profile: 'heavy' }, materials, analysisSeed).checks

    expect(checks.find(c => c.code === 'sag' && c.level === 'warning')?.part_uids).toEqual([named(long, 'Travessa traseira').uid])
  })

  it('flags a tall free-standing post as slender', () => {
    const post = makePart({ name: 'Poste', material_id: TUBE_30, width_mm: 30, height_mm: 3000, depth_mm: 30, x_mm: 0, y_mm: 0, z_mm: 0 })
    const checks = analyzeFurniture({ parts: [post], mounting: 'floor', load_profile: 'light' }, materials, analysisSeed).checks

    expect(checks.map(c => c.code)).toContain('slender')
  })

  it('follows the user\'s fastening: bolted brackets instead of welds, and how many bolts', () => {
    const key = jointKey(named(table, 'Perna 1').uid, named(table, 'Travessa traseira').uid)
    const bolted = analyzeFurniture({ ...table, fastening: { ...DEFAULT_FASTENING, metal_method: 'bolts' } }, materials, analysisSeed)
    const counted = analyzeFurniture({ ...table, joint_overrides: [{ key, method: 'brackets', count: 3, diameter_mm: null, length_mm: null }] }, materials, analysisSeed)
    const joint = counted.joints.find(j => j.key === key)!

    expect(bolted.joints.find(j => j.key === key)!.method).toBe('brackets')
    expect(joint).toMatchObject({ method: 'brackets', overridden: true, fastener: { quantity: 3 } })
    expect(joint.extras[0]).toMatchObject({ kind: 'bolt', quantity: 6 })
  })

  it('bolts two tubes laid side by side, with the size the user picks', () => {
    const a = makePart({ name: 'Tubo A', material_id: TUBE_30, width_mm: 1000, height_mm: 30, depth_mm: 30, x_mm: 0, y_mm: 0, z_mm: 0 })
    const b = makePart({ name: 'Tubo B', material_id: TUBE_30, width_mm: 1000, height_mm: 30, depth_mm: 30, x_mm: 0, y_mm: 30, z_mm: 0 })
    const key = jointKey(a.uid, b.uid)
    const input = { parts: [a, b], mounting: 'floor' as const, load_profile: 'light' as const, fastening: { ...DEFAULT_FASTENING, metal_method: 'bolts' as const } }
    const auto = analyzeFurniture(input, materials, analysisSeed).joints.find(j => j.key === key)!
    const sized = analyzeFurniture({ ...input, joint_overrides: [{ key, method: null, count: 4, diameter_mm: 8, length_mm: 80 }] }, materials, analysisSeed).joints.find(j => j.key === key)!

    expect(auto.method).toBe('bolts')
    expect(sized).toMatchObject({ method: 'bolts', overridden: true, fastener: { quantity: 4, spec: expect.stringContaining('M8') } })
  })
})

describe('bar estimates', () => {
  it('packs the cuts into stock bars, longest first', () => {
    const line = estimateFurniture(table, materialsSeed, settingsSeed).lines.find(l => l.material.id === TUBE_30)!

    // 4 × 732 + 2 × 1340 + 2 × 740 = 7088 mm: two 6 m bars...
    expect(line).toMatchObject({ linear: true, parts: 8, stock_units: 2 })
    expect(line.length_m).toBeCloseTo(7.088)
    expect(line.cost).toBeCloseTo(2 * 89.9)
  })

  it('charges by the metre when the tube is sold by the metre', () => {
    const frame = furnitureExample('Mesa de tubo retangular')
    const line = estimateFurniture(frame, materialsSeed, settingsSeed).lines.find(l => l.material.id === TUBE_20X40)!

    expect(line.cost).toBeCloseTo(line.length_m * 1.1 * 16.5)
  })

  it('flags a part whose section differs from the tube', () => {
    const wrong = makePart({ name: 'Travessa torta', material_id: TUBE_30, width_mm: 1000, height_mm: 40, depth_mm: 30, x_mm: 0, y_mm: 0, z_mm: 0 })
    const alerts = estimateFurniture({ parts: [wrong], accessories: [] }, materialsSeed, settingsSeed).alerts

    expect(alerts.find(a => a.code === 'thickness')?.message).toContain('30 × 40 mm')
  })
})
