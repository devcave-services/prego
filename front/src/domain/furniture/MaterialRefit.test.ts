import type { FurnitureInput, FurniturePart, Material } from '@/types'
import { describe, expect, it } from 'vitest'
import { analyzeFurniture } from '@/engine'
import { boundingBox, makePart } from '@/lib/parts'
import { modulesSeed } from '@/test/fixtures/catalog'
import { furnitureSeed } from '@/test/fixtures/furniture'
import { materialsSeed, MDF_BACK_6, MDF_FREIJO_18, MDF_WHITE_15, TUBE_30 } from '@/test/fixtures/materials'
import { analysisSeed } from '@/test/fixtures/settings'
import { MaterialRefit } from './MaterialRefit'
import { MiterJoin } from './MiterJoin'

const materials = new Map(materialsSeed.map(m => [m.id, m]))
const TUBE_15 = 900
const TUBE_50 = 901
const MDF_25 = 902
register(TUBE_15, TUBE_30, { width_mm: 15 })
register(TUBE_50, TUBE_30, { width_mm: 50 })
register(MDF_25, MDF_FREIJO_18, { thickness_mm: 25 })

function register(id: number, like: number, patch: Partial<Material>) {
  materials.set(id, { ...materials.get(like)!, id, ...patch })
}

function part(uid: string, material_id: number, x: [number, number], y: [number, number], z: [number, number], more: Partial<FurniturePart> = {}): FurniturePart {
  return makePart({ uid, name: uid, material_id, x_mm: x[0], width_mm: x[1] - x[0], y_mm: y[0], height_mm: y[1] - y[0], z_mm: z[0], depth_mm: z[1] - z[0], ...more })
}

function refit(parts: FurniturePart[], uids: string[], material: number, mechanisms: FurnitureInput['mechanisms'] = []) {
  return new MaterialRefit({ parts, mechanisms, mounting: 'floor' }, uids, materials.get(material)!, materials)
}

/** Where each part starts and ends on the three axes. */
const spans = (parts: FurniturePart[]) => Object.fromEntries(parts.map(p => [p.uid, [
  [p.x_mm, p.x_mm + p.width_mm],
  [p.y_mm, p.y_mm + p.height_mm],
  [p.z_mm, p.z_mm + p.depth_mm],
]]))

const cabinet = () => [
  part('left', MDF_WHITE_15, [0, 15], [0, 700], [6, 400]),
  part('right', MDF_WHITE_15, [785, 800], [0, 700], [6, 400]),
  part('bottom', MDF_WHITE_15, [15, 785], [0, 15], [6, 400]),
  part('top', MDF_WHITE_15, [15, 785], [685, 700], [6, 400]),
  part('divider', MDF_WHITE_15, [392.5, 407.5], [15, 685], [6, 400]),
  part('shelf', MDF_WHITE_15, [15, 392.5], [300, 315], [6, 380], { role: 'shelf' }),
  part('back', MDF_BACK_6, [0, 800], [0, 700], [0, 6], { role: 'back' }),
]

/** Standing on the floor, one bar on each side. */
const frame = (thick: number, material: number) => [
  part('left', material, [0, thick], [0, 400], [0, thick]),
  part('right', material, [600 - thick, 600], [0, 400], [0, thick]),
  part('bottom', material, [thick, 600 - thick], [0, thick], [0, thick]),
  part('top', material, [thick, 600 - thick], [400 - thick, 400], [0, thick]),
]

describe('changing the material of a furniture', () => {
  it('keeps the outside of a cabinet and makes what is inside shorter', () => {
    const parts = cabinet()
    const { parts: after, followed } = refit(parts, parts.filter(p => p.uid !== 'back').map(p => p.uid), MDF_FREIJO_18)

    expect(boundingBox(after)).toEqual(boundingBox(parts))
    expect(spans(after)).toEqual({
      left: [[0, 18], [0, 700], [6, 400]],
      right: [[782, 800], [0, 700], [6, 400]],
      bottom: [[18, 782], [0, 18], [6, 400]],
      top: [[18, 782], [682, 700], [6, 400]],
      divider: [[391, 409], [18, 682], [6, 400]],
      shelf: [[18, 391], [298.5, 316.5], [6, 380]],
      back: [[0, 800], [0, 700], [0, 6]],
    })
    expect(followed).toEqual([])
  })

  it('makes the neighbours give way when only one part changes', () => {
    const { parts, followed } = refit(cabinet(), ['left'], MDF_FREIJO_18)

    expect(spans(parts)).toMatchObject({ left: [[0, 18], [0, 700], [6, 400]], bottom: [[18, 785], [0, 15], [6, 400]], shelf: [[18, 392.5], [300, 315], [6, 380]] })
    expect(followed).toEqual(['bottom', 'top', 'shelf'])
  })

  it('leaves the kickboard as tall as it was, and thickens the base upwards', () => {
    const parts = [
      part('left', MDF_WHITE_15, [0, 15], [0, 700], [0, 400]),
      part('right', MDF_WHITE_15, [785, 800], [0, 700], [0, 400]),
      part('kickboard', MDF_WHITE_15, [15, 785], [0, 80], [350, 365]),
      part('base', MDF_WHITE_15, [15, 785], [80, 95], [0, 400]),
      part('top', MDF_WHITE_15, [15, 785], [685, 700], [0, 400]),
    ]
    const after = spans(refit(parts, parts.map(p => p.uid), MDF_FREIJO_18).parts)

    expect(after.kickboard![1]).toEqual([0, 80])
    expect(after.base![1]).toEqual([80, 98])
  })

  it('closes a frame of tubes again in the new section', () => {
    const { parts } = refit(frame(15, TUBE_15), ['left', 'right', 'bottom', 'top'], TUBE_30)
    expect(spans(parts)).toEqual(spans(frame(30, TUBE_30)))
  })

  it('brings back what it changed when the first material is chosen again', () => {
    const uids = cabinet().map(p => p.uid).filter(uid => uid !== 'back')
    const there = refit(cabinet(), uids, MDF_25).parts
    expect(spans(refit(there, uids, MDF_WHITE_15).parts)).toEqual(spans(cabinet()))
  })

  it('cuts mitred corners again for the new width', () => {
    const square = frame(15, TUBE_15).map(p => (p.width_mm > 15 ? { ...p, x_mm: 0, width_mm: 600 } : p))
    const { parts: mitred } = MiterJoin.joinAll(square, materials)
    const { parts } = refit(mitred, ['bottom', 'top'], TUBE_30)

    expect(parts.find(p => p.uid === 'top')).toMatchObject({ x_mm: 0, width_mm: 600, y_mm: 370, height_mm: 30 })
    expect(analyzeFurniture({ parts, mounting: 'floor', load_profile: 'light' }, materials, analysisSeed).checks.filter(c => c.code === 'collision')).toEqual([])
    expect(new Set(parts.flatMap(p => p.cuts.map(c => c.angle_deg)))).toEqual(new Set([26.57, 63.43]))
  })

  it('brings a door forward with its handle, and leaves the cabinet alone', () => {
    const parts = [
      ...cabinet(),
      part('door', MDF_WHITE_15, [1.5, 398.5], [1.5, 698.5], [400, 415], { role: 'door' }),
      part('handle', TUBE_15, [370, 385], [300, 400], [415, 430]),
    ]
    const hinge = { uid: 'h', kind: 'hinge' as const, part_uids: ['door', 'handle'], edge: 'left' as const, limit: 90, count: null, clearance_mm: null, anchor_uid: null }
    const { parts: after, followed } = refit(parts, ['door'], MDF_25, [hinge])

    expect(spans(after)).toMatchObject({ door: [[1.5, 398.5], [1.5, 698.5], [400, 425]], handle: [[370, 385], [300, 400], [425, 440]] })
    expect(followed).toEqual(['handle'])
  })

  it('keeps fasteners put by hand at the same distance from the ends', () => {
    const parts = cabinet().map(p => (p.uid === 'bottom'
      ? { ...p, fasteners: [{ uid: 'f', kind: 'screw' as const, face: 'top' as const, u_mm: 740, v_mm: 50, diameter_mm: 4, length_mm: 40 }] }
      : p))
    const { parts: after } = refit(parts, ['left', 'right'], MDF_FREIJO_18)
    const bottom = after.find(p => p.uid === 'bottom')!

    expect(bottom.width_mm - bottom.fasteners[0]!.u_mm).toBe(30)
  })
})

/** What a refit must never break: parts apart or into each other, doors that scrape, slides without room. */
const BROKEN = ['collision', 'floating', 'behind_wall', 'no_wall', 'door_gap', 'drawer_slide', 'cut']

describe('every module and example', () => {
  const all: Array<Pick<FurnitureInput, 'name' | 'parts' | 'mechanisms' | 'mounting' | 'load_profile'>> = [...modulesSeed, ...furnitureSeed]

  it.each([
    ['15 → 18 mm', MDF_WHITE_15, MDF_FREIJO_18],
    ['15 → 25 mm', MDF_WHITE_15, MDF_25],
    ['30 → 50 mm tube', TUBE_30, TUBE_50],
    ['30 → 15 mm tube', TUBE_30, TUBE_15],
  ])('still works in another material: %s', (_, from, to) => {
    const broken = all.filter(f => f.parts.some(p => p.material_id === from)).flatMap((f) => {
      const problems = (parts: FurniturePart[]) => analyzeFurniture({ ...f, parts }, materials, analysisSeed).checks
        .filter(c => BROKEN.includes(c.code) && !c.message.includes('kg'))
      const known = new Set(problems(f.parts).map(c => c.id))
      const { parts } = new MaterialRefit(f, f.parts.filter(p => p.material_id === from).map(p => p.uid), materials.get(to)!, materials)
      const [before, after] = [boundingBox(f.parts), boundingBox(parts)]

      return [
        ...problems(parts).filter(c => !known.has(c.id)).map(c => `${f.name}: ${c.message}`),
        ...(Math.abs(before.width_mm - after.width_mm) > 0.15 ? [`${f.name}: ${before.width_mm} → ${after.width_mm} mm wide`] : []),
      ]
    })

    expect(broken).toEqual([])
  })
})
