import type { FurniturePart, PartFastener } from '@/types'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { EndTrim, FurnitureDocument, GroupStretch, MaterialRefit, normalizeFurniture, rotated, rotatedTogether, settled, tilted, withFaceAt } from '@/domain/furniture'
import { blankFurniture } from '@/domain/furniture/input'
import { AngledCuts } from '@/domain/production'
import { makePart, splitToFitStock } from '@/lib/parts'
import { MDF_WHITE_15, materialsSeed, TUBE_30 } from '@/test/fixtures/materials'
import { analysisSeed } from '@/test/fixtures/settings'
import { findContacts, partBox } from './geometry'
import { analyzeFurniture, FixingDesigner, PartSolid } from './index'
import { createMotionScene } from './kinematics'
import { aboutAxis, anglesOf, compose, matrixOf, middleOf, NO_ROTATION, ownDirection, quaternionOf, toFurniture, toOwnFrame, turn } from './rotation'

const materials = new Map(materialsSeed.map(m => [m.id, m]))
type Triple = [number, number, number]

function part(uid: string, material_id: number, size: Triple, at: Triple, extra: Partial<FurniturePart> = {}): FurniturePart {
  return makePart({ uid, name: uid, material_id, width_mm: size[0], height_mm: size[1], depth_mm: size[2], x_mm: at[0], y_mm: at[1], z_mm: at[2], ...extra })
}
const z = (deg: number) => ({ ...NO_ROTATION, z_deg: deg })
const sizes = (p: FurniturePart) => [p.width_mm, p.height_mm, p.depth_mm]
const analyze = (parts: FurniturePart[], more = {}) => analyzeFurniture({ parts, mounting: 'floor', load_profile: 'light', ...more }, materials, analysisSeed)
const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - b[i]!))

/** A leg with a rail on top, and a bar between them, roughly where a brace goes. */
function bracket(size = 30) {
  return [
    part('perna', TUBE_30, [size, 700, size], [0, 0, 0]),
    part('travessa', TUBE_30, [800, size, size], [0, 700, 0]),
    part('escora', TUBE_30, [350, size, size], [0, 520, 0], { rotation: z(45) }),
  ]
}

describe('rotation maths', () => {
  it('turns about X, then Y, then Z, like three.js does with ZYX', () => {
    for (const angles of [[30, 0, 0], [0, 45, 0], [12.5, -70, 160], [-90, 20, 5]] as Triple[]) {
      const rotation = { x_deg: angles[0], y_deg: angles[1], z_deg: angles[2] }
      const euler = new THREE.Euler(...angles.map(THREE.MathUtils.degToRad) as Triple, 'ZYX')
      const point: Triple = [3, -7, 11]
      const there = new THREE.Vector3(...point).applyEuler(euler).toArray()

      expect(distance(turn(matrixOf(rotation), point), there)).toBeLessThan(1e-9)
      expect(distance(new THREE.Vector3(...point).applyQuaternion(new THREE.Quaternion(...quaternionOf(rotation))).toArray(), there)).toBeLessThan(1e-9)
      expect(anglesOf(matrixOf(rotation))).toEqual(rotation)
    }
  })

  it('survives looking straight up', () => {
    const matrix = compose(aboutAxis(2, 30), compose(aboutAxis(1, 90), aboutAxis(0, 20)))
    const same = matrixOf(anglesOf(matrix))
    matrix.forEach((value, i) => expect(same[i]).toBeCloseTo(value, 3))
  })
})

describe('turning a part', () => {
  const bar = () => part('barra', TUBE_30, [600, 30, 30], [0, 500, 0])

  it('keeps the angle, and swaps the sizes only at right angles', () => {
    const once = rotated(bar(), aboutAxis(2, 45))
    expect(once.rotation).toEqual(z(45))
    expect(sizes(once)).toEqual([600, 30, 30])
    expect(middleOf(once)).toEqual(middleOf(bar()))

    const twice = rotated(once, aboutAxis(2, 45))
    expect(twice.rotation).toEqual(NO_ROTATION)
    expect(sizes(twice)).toEqual([30, 600, 30])

    const around = Array.from({ length: 24 }).reduce<FurniturePart>(p => rotated(p, aboutAxis(2, 15)), bar())
    expect([around.rotation, sizes(around), middleOf(around)]).toEqual([NO_ROTATION, [600, 30, 30], middleOf(bar())])
  })

  it('takes a quarter turn out of an angle typed by hand', () => {
    const typed = settled(tilted(bar(), { x_deg: 90, y_deg: 0, z_deg: 45 }))
    expect(Object.values(typed.rotation).filter(Boolean)).toHaveLength(1)
    expect(typed.rotation.x_deg).toBe(0)
  })

  it('stands on the floor, not in it', () => {
    const low = rotated(part('barra', TUBE_30, [600, 30, 30], [0, 0, 0]), aboutAxis(2, 45))
    const { min, max } = partBox(low)
    expect(min[1]).toBeGreaterThanOrEqual(0)
    expect(min[1]).toBeLessThan(0.2)
    expect(max[1] - min[1]).toBeCloseTo((600 + 30) * Math.SQRT1_2, 3)
  })

  it('takes its fasteners along', () => {
    const fastener: PartFastener = { uid: 'f', kind: 'screw', face: 'top', u_mm: 100, v_mm: 15, diameter_mm: null, length_mm: null }
    const turned = rotated({ ...bar(), fasteners: [fastener] }, aboutAxis(2, 30))
    expect(turned.fasteners).toEqual([fastener])

    const { marker } = FixingDesigner.for({ parts: [turned], mounting: 'floor', load_profile: 'light' }, materials, analysisSeed).design(turned, fastener)
    const [dx, dy] = marker.tip.map((v, i) => v - marker.head[i]!) as Triple
    expect(Math.atan2(-dx, dy) * 180 / Math.PI).toBeCloseTo(-150, 3)
    expect(distance(toOwnFrame(turned, marker.head), [100, 530, 15])).toBeLessThan(0.01)
  })

  it('stretches along itself, from the end that stays', () => {
    const leaning = rotated(bar(), aboutAxis(2, 45))
    const end = (p: FurniturePart, side: 1 | -1) => toFurniture(p, middleOf(p).map((v, a) => (a === 0 ? v + side * p.width_mm / 2 : v)) as Triple)

    const longer = withFaceAt(leaning, 0, 1, leaning.x_mm + 900)
    expect(longer.width_mm).toBe(900)
    expect(distance(end(longer, -1), end(leaning, -1))).toBeLessThan(0.2)

    const [dragged] = new GroupStretch([leaning], materials, 0, -1).to(leaning.x_mm - 100) as [FurniturePart]
    expect(dragged.width_mm).toBe(700)
    expect(distance(end(dragged, 1), end(leaning, 1))).toBeLessThan(0.2)

    // The floor stops it...
    const down = withFaceAt(leaning, 0, -1, leaning.x_mm - 5000)
    expect(partBox(down).min[1]).toBeGreaterThanOrEqual(-0.1)
    expect(down.width_mm).toBeGreaterThan(600)
  })

  it('splits into pieces that stay in line', () => {
    const long = rotated(part('barra', TUBE_30, [9000, 30, 30], [0, 0, 0]), aboutAxis(2, 20))
    const pieces = splitToFitStock(long, materials.get(TUBE_30)!)
    expect(pieces.length).toBeGreaterThan(1)
    expect(findContacts(pieces).contacts).toHaveLength(pieces.length - 1)
    expect(partBox(pieces[0]!).min[0]).toBeCloseTo(partBox(long).min[0], 0)
  })

  it('keeps parts turned together touching, at any angle', () => {
    const doc = new FurnitureDocument({ ...blankFurniture(), parts: bracket().slice(0, 2) })
    const before = findContacts(doc.parts).contacts.length
    for (const matrix of [aboutAxis(1, 30), aboutAxis(2, 17), compose(aboutAxis(0, 33), aboutAxis(2, 71))]) {
      const turned = rotatedTogether(doc.parts, matrix)
      const { contacts, collisions } = findContacts(turned)
      expect([contacts.length, collisions.length]).toEqual([before, 0])
      expect(Math.min(...turned.map(p => partBox(p).min[1]))).toBeGreaterThanOrEqual(-0.05)
    }
  })

  it('reads old furniture, and right angles from elsewhere', () => {
    const { rotation: _, ...old } = part('a', TUBE_30, [30, 700, 30], [0, 0, 0])
    const [first, second] = normalizeFurniture({ ...blankFurniture(), parts: [old as FurniturePart, { ...bar(), rotation: z(90) }] }).parts
    expect(first!.rotation).toEqual(NO_ROTATION)
    expect([second!.rotation, sizes(second!)]).toEqual([NO_ROTATION, [30, 600, 30]])
  })
})

describe('a brace', () => {
  it('has its ends cut to lie flat against the leg and the rail', () => {
    const parts = bracket()
    const { part: brace, against } = EndTrim.of(parts[2]!, parts, 'floor')

    expect(against).toEqual(['"perna"', '"travessa"'])
    expect(brace.cuts.map(c => [c.end, c.long_side, c.angle_deg])).toEqual([['left', 'bottom', 45], ['right', 'bottom', 45]])
    expect(new AngledCuts(brace).label).toContain('2 pontas a 45°')
    expect(partBox(brace).min[0]).toBeCloseTo(30, 0)
    expect(partBox(brace).max[1]).toBeCloseTo(700, 0)
    expect(EndTrim.flush(brace, [parts[0]!, parts[1]!, brace], 'floor')).toEqual([-1, 1])
    // Trimmed again, it stays as it is...
    expect(EndTrim.of(brace, parts, 'floor').part).toEqual(brace)
  })

  it('is welded where it leans, and holds nothing before it is trimmed', () => {
    const parts = bracket()
    const loose = analyze([...parts.slice(0, 2), { ...parts[2]!, x_mm: 60, y_mm: 480, width_mm: 250 }])
    expect(loose.checks.find(c => c.code === 'floating')?.hint).toContain('Ajustar pontas')

    const report = analyze([parts[0]!, parts[1]!, EndTrim.of(parts[2]!, parts, 'floor').part])
    const joints = report.joints.filter(j => j.a === 'escora' || j.b === 'escora')
    expect(joints.map(j => j.method)).toEqual(['weld', 'weld'])
    expect(report.supported.has('escora')).toBe(true)
    expect(report.checks.filter(c => c.code === 'collision' || c.code === 'floating')).toEqual([])
    // Four beads around the 30 × 42 mm the cut leaves...
    const bead = joints[0]!.markers.reduce((sum, m) => sum + distance(m.head, m.tip), 0)
    expect(bead).toBeCloseTo(2 * (30 + 30 * Math.SQRT2), 0)
  })

  it.each([33, 60, 70])('meets them at %d°', (deg) => {
    const parts = bracket()
    const brace = EndTrim.of({ ...parts[2]!, rotation: z(deg) }, parts, 'floor').part
    const { contacts, collisions } = findContacts([parts[0]!, parts[1]!, brace])
    expect(collisions).toEqual([])
    expect(contacts.filter(c => c.a.uid === 'escora' || c.b.uid === 'escora').length).toBeGreaterThan(0)
    expect(brace.cuts.map(c => c.angle_deg).sort()).toEqual([90 - deg, deg].filter(a => a <= 80).sort())
  })

  it('stays flush when the tubes get thicker', () => {
    const parts = bracket()
    parts[2] = EndTrim.of(parts[2]!, parts, 'floor').part
    const tube = { ...materials.get(TUBE_30)!, id: 900, width_mm: 50, section_height_mm: null }
    const catalog = new Map([...materials, [900, tube]])

    const refit = new MaterialRefit({ parts, mechanisms: [], mounting: 'floor' }, parts.map(p => p.uid), tube, catalog)
    const { contacts, collisions } = findContacts(refit.parts)
    expect(collisions).toEqual([])
    expect(contacts).toHaveLength(3)
    expect(sizes(refit.parts[2]!).slice(1)).toEqual([50, 50])
    expect(refit.parts.map(p => partBox(p).min[2])).toEqual([0, 0, 0])

    // Only the leg: the brace follows...
    const leg = new MaterialRefit({ parts, mechanisms: [], mounting: 'floor' }, ['perna'], tube, catalog)
    expect(findContacts(leg.parts).collisions).toEqual([])
    expect(findContacts(leg.parts).contacts).toHaveLength(3)
    expect(leg.followed).toContain('escora')
  })
})

describe('tilted sheets', () => {
  const sides = () => [part('esq', MDF_WHITE_15, [15, 800, 300], [0, 0, 0]), part('dir', MDF_WHITE_15, [15, 800, 300], [585, 0, 0])]

  it('are screwed through the sides, along their edge', () => {
    const shelf = part('prateleira', MDF_WHITE_15, [570, 15, 250], [15, 400, 20], { role: 'shelf', rotation: { ...NO_ROTATION, x_deg: 20 } })
    const report = analyze([...sides(), shelf])
    const joints = report.joints.filter(j => j.b === 'prateleira')

    expect(joints.map(j => [j.a, j.method, j.level])).toEqual([['esq', 'screws', 'ok'], ['dir', 'screws', 'ok']])
    for (const { markers } of joints) {
      expect(markers.length).toBeGreaterThan(1)
      for (const { head, tip } of markers) {
        expect(tip[1]).toBeCloseTo(head[1], 6)
        // On the middle of the shelf's thickness, wherever along its slope...
        expect(toOwnFrame(shelf, head)[1]).toBeCloseTo(407.5, 1)
      }
    }
    expect(report.stats.content_kg).toBeGreaterThan(0)
  })

  it('weigh what they weigh, however they stand', () => {
    const board = part('tábua', MDF_WHITE_15, [600, 15, 300], [0, 300, 0])
    const weight = (p: FurniturePart) => analyze([p]).stats.weight_kg
    expect(weight(rotated(board, aboutAxis(0, 40)))).toBeCloseTo(weight(board), 9)
    expect(analyze([rotated(board, aboutAxis(0, 60))]).stats.content_kg).toBe(0)
    expect(new PartSolid(rotated(board, aboutAxis(0, 40))).fraction).toBe(1)
  })
})

describe('doors and tilted parts', () => {
  it('are told apart by their real shapes, not their boxes', () => {
    const brace = part('escora', TUBE_30, [600, 30, 30], [0, 300, 0], { rotation: z(45) })
    const scene = createMotionScene([brace], [], 'floor')
    const { half, axes } = scene.shapes.get('escora')!
    expect(half).toEqual([300, 15, 15])
    expect(distance(axes[0], ownDirection(brace, 0))).toBe(0)
  })
})
