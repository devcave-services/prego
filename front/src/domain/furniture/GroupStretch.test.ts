import type { FurniturePart } from '@/types'
import { NO_ROTATION } from '@/engine/rotation'
import { describe, expect, it } from 'vitest'
import { materialsSeed, MDF_WHITE_15 } from '@/test/fixtures/materials'
import { rotatedTogether } from './geometry'
import { GroupStretch } from './GroupStretch'

const materials = new Map(materialsSeed.map(m => [m.id, m]))

function part(uid: string, size: [number, number, number], at: [number, number, number]): FurniturePart {
  return { uid, name: uid, role: 'structure', material_id: MDF_WHITE_15, width_mm: size[0], height_mm: size[1], depth_mm: size[2], x_mm: at[0], y_mm: at[1], z_mm: at[2], rotation: NO_ROTATION, banded_edges: [], cuts: [], fasteners: [], module: null }
}

/** x and width of each part. */
const across = (parts: FurniturePart[]) => Object.fromEntries(parts.map(p => [p.uid, [p.x_mm, p.width_mm]]))

const carcass = () => [
  part('left', [15, 700, 300], [0, 0, 0]),
  part('right', [15, 700, 300], [585, 0, 0]),
  part('shelf', [570, 15, 300], [15, 300, 0]),
]

describe('stretching several parts together', () => {
  it('widens a carcass: the sides keep their thickness and still touch the shelf', () => {
    const right = new GroupStretch(carcass(), materials, 0, 1)
    expect(right.start).toBe(600)
    expect(across(right.to(700))).toEqual({ left: [0, 15], right: [685, 15], shelf: [15, 670] })

    expect(across(new GroupStretch(carcass(), materials, 0, -1).to(-50))).toEqual({ left: [-50, 15], right: [585, 15], shelf: [-35, 620] })
  })

  it('shares the change between compartments split by a divider', () => {
    const parts = [
      part('divider', [15, 700, 300], [300, 0, 0]),
      part('a', [300, 15, 300], [0, 100, 0]),
      part('b', [300, 15, 300], [315, 100, 0]),
    ]
    expect(across(new GroupStretch(parts, materials, 0, 1).to(715))).toEqual({ divider: [350, 15], a: [0, 350], b: [365, 350] })
  })

  it('makes parts with the same extent longer by the same amount', () => {
    const shelves = [part('a', [500, 15, 300], [0, 100, 0]), part('b', [500, 15, 300], [0, 400, 0])]
    expect(across(new GroupStretch(shelves, materials, 0, 1).to(620))).toEqual({ a: [0, 620], b: [0, 620] })
  })

  it('never shrinks a part away nor goes below the floor', () => {
    const shrunk = new GroupStretch(carcass(), materials, 0, 1).to(-500)
    expect(shrunk.find(p => p.uid === 'shelf')!.width_mm).toBe(10)

    const sides = [part('a', [15, 500, 300], [0, 100, 0]), part('b', [15, 500, 300], [400, 100, 0])]
    expect(new GroupStretch(sides, materials, 1, -1).to(-80).map(p => [p.y_mm, p.height_mm])).toEqual([[0, 600], [0, 600]])
  })

  it('offers only the axes some part can change', () => {
    expect(GroupStretch.axes([carcass()[0]!], materials)).toEqual([1, 2])
    expect(GroupStretch.axes(carcass(), materials)).toEqual([0, 1, 2])
  })
})

describe('turning several parts together', () => {
  it('keeps the arrangement and comes back after four turns', () => {
    const matrix = [0, 0, 1, 0, 1, 0, -1, 0, 0]
    const once = rotatedTogether(carcass(), matrix)
    const box = (parts: FurniturePart[]) => [Math.max(...parts.map(p => p.x_mm + p.width_mm)) - Math.min(...parts.map(p => p.x_mm)), Math.max(...parts.map(p => p.z_mm + p.depth_mm)) - Math.min(...parts.map(p => p.z_mm))]
    expect(box(once)).toEqual([300, 600])

    const back = [1, 2, 3].reduce(parts => rotatedTogether(parts, matrix), once)
    expect(back).toEqual(carcass())
  })
})
