import type { FurniturePart } from '@/types'
import { describe, expect, it } from 'vitest'
import { MaterialSpec } from '@/domain/material'
import { makePart } from '@/lib/parts'
import { materialsSeed, MDF_WHITE_15, TUBE_30 } from '@/test/fixtures/materials'
import { aboutAxis } from '@/engine/rotation'
import { featureAxis, oriented, rotated, stretchableAxes, withFaceAt } from './geometry'

const leg = (): FurniturePart => makePart({ name: 'Perna', material_id: TUBE_30, width_mm: 30, height_mm: 720, depth_mm: 30, x_mm: 0, y_mm: 0, z_mm: 0 })
const box = (p: FurniturePart) => [p.x_mm, p.y_mm, p.z_mm, p.width_mm, p.height_mm, p.depth_mm]
const spec = (id: number) => MaterialSpec.of(materialsSeed.find(m => m.id === id))

describe('part geometry', () => {
  it('lays a standing tube down along X about its centre', () => {
    expect(box(oriented(leg(), 0, 'longest'))).toEqual([-345, 345, 0, 720, 30, 30])
    expect(box(rotated(leg(), aboutAxis(2, 90)))).toEqual([-345, 345, 0, 720, 30, 30])
  })

  it('stands a lying tube up without sinking into the floor', () => {
    const rail = makePart({ name: 'Travessa', material_id: TUBE_30, width_mm: 1000, height_mm: 30, depth_mm: 30, x_mm: 0, y_mm: 0, z_mm: 0 })
    const up = oriented(rail, 1, 'longest')

    expect(up.y_mm).toBe(0)
    expect([up.width_mm, up.height_mm, up.depth_mm]).toEqual([30, 1000, 30])
    expect(up.x_mm).toBe(485)
  })

  it('turns a sheet by a quarter turn of the gizmo, swapping its sizes', () => {
    const side = makePart({ name: 'Lateral', material_id: MDF_WHITE_15, width_mm: 15, height_mm: 700, depth_mm: 400, x_mm: 0, y_mm: 0, z_mm: 0 })
    // 90° about Y, a hair off as the gizmo reports it...
    const c = Math.cos(Math.PI / 2 + 0.00001)
    const s = Math.sin(Math.PI / 2 + 0.00001)
    const turned = rotated(side, [c, 0, s, 0, 1, 0, -s, 0, c])

    expect([turned.width_mm, turned.height_mm, turned.depth_mm]).toEqual([400, 700, 15])
    expect(featureAxis(turned, 'shortest')).toBe(2)
    expect(rotated(side, [1, 0, 0, 0, 1, 0, 0, 0, 1])).toEqual(side)
  })

  it('stretches one end and keeps the other', () => {
    const longer = withFaceAt(leg(), 1, 1, 900)
    expect(box(longer)).toEqual([0, 0, 0, 30, 900, 30])

    const fromBelow = withFaceAt(leg(), 1, -1, -50)
    expect(box(fromBelow)).toEqual([0, 0, 0, 30, 720, 30])

    const shorter = withFaceAt(leg(), 0, -1, 29.5)
    expect(shorter.width_mm).toBe(1)
    expect(shorter.x_mm).toBe(29)
  })

  it('lets a tube stretch only along its length and a sheet only across its faces', () => {
    const side = makePart({ name: 'Lateral', material_id: MDF_WHITE_15, width_mm: 15, height_mm: 700, depth_mm: 400, x_mm: 0, y_mm: 0, z_mm: 0 })

    expect(stretchableAxes(leg(), spec(TUBE_30))).toEqual([1])
    expect(stretchableAxes(side, spec(MDF_WHITE_15))).toEqual([1, 2])
    expect(stretchableAxes(side, MaterialSpec.unknown)).toEqual([0, 1, 2])
  })
})
