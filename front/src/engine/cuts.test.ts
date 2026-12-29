import type { FurniturePart, PartFastener } from '@/types'
import { describe, expect, it } from 'vitest'
import { FurnitureDocument, jointKey, MiterJoin, refitted, rotated } from '@/domain/furniture'
import { AngledCuts } from '@/domain/production'
import { makePart } from '@/lib/parts'
import { MDF_WHITE_15, materialsSeed, TUBE_30 } from '@/test/fixtures/materials'
import { analysisSeed } from '@/test/fixtures/settings'
import { findContacts } from './geometry'
import { analyzeFurniture, PartSolid } from './index'
import { aboutAxis } from './rotation'

const materials = new Map(materialsSeed.map(m => [m.id, m]))

function part(name: string, material_id: number, size: [number, number, number], at: [number, number, number], extra: Partial<FurniturePart> = {}): FurniturePart {
  return { ...makePart({ name, material_id, width_mm: size[0], height_mm: size[1], depth_mm: size[2], x_mm: at[0], y_mm: at[1], z_mm: at[2], ...extra }), uid: name }
}
const fastener = (fields: Partial<PartFastener>): PartFastener => ({ uid: 'f', kind: 'screw', face: 'front', u_mm: 0, v_mm: 0, diameter_mm: null, length_mm: null, ...fields })
const analyze = (parts: FurniturePart[], more = {}) => analyzeFurniture({ parts, mounting: 'floor', load_profile: 'light', ...more }, materials, analysisSeed)

/** A tube frame standing up: two uprights and two rails between them. */
const frame = () => [
  part('esq', TUBE_30, [30, 600, 30], [0, 0, 0]),
  part('dir', TUBE_30, [30, 600, 30], [570, 0, 0]),
  part('baixo', TUBE_30, [540, 30, 30], [30, 0, 0]),
  part('cima', TUBE_30, [540, 30, 30], [30, 570, 0]),
]
const mitred = () => MiterJoin.joinAll(frame(), materials)

describe('PartSolid', () => {
  it('takes the corner off and knows what is left', () => {
    const cut = part('a', TUBE_30, [300, 30, 30], [0, 0, 0], { cuts: [{ end: 'left', long_side: 'top', angle_deg: 45 }] })

    expect(new PartSolid(cut).fraction).toBeCloseTo(1 - 15 / 300, 5)
    expect(new PartSolid({ ...cut, cuts: [] }).fraction).toBe(1)
    // Through the middle of the cut, the tube starts 15 mm in...
    expect(new PartSolid(cut).crossing([0, 15, 15], [1, 0, 0])![0]).toBeCloseTo(15)
  })

  it('shares the length between two cuts that no longer fit', () => {
    const short = part('a', TUBE_30, [40, 30, 30], [0, 0, 0], { cuts: [{ end: 'left', long_side: 'top', angle_deg: 45 }, { end: 'right', long_side: 'top', angle_deg: 45 }] })

    expect(new PartSolid(short).fraction).toBeGreaterThan(0.4)
    expect(analyze([short]).checks.map(c => c.code)).toContain('cut')
  })
})

describe('mitred corners', () => {
  it('joins the four corners of a frame at 45° without overlaps', () => {
    const { parts, corners } = mitred()
    const { contacts, collisions } = findContacts(parts)

    expect(corners).toBe(4)
    expect(parts.map(p => Math.max(p.width_mm, p.height_mm))).toEqual([600, 600, 600, 600])
    expect(parts.every(p => p.cuts.length === 2 && p.cuts.every(c => c.angle_deg === 45))).toBe(true)
    expect(collisions).toEqual([])
    expect(contacts).toHaveLength(4)
    expect(contacts.every(c => c.miter)).toBe(true)
  })

  it('welds around the cut, and everything stays held up', () => {
    const analysis = analyze(mitred().parts)

    expect(analysis.joints.filter(j => j.contact?.miter).map(j => [j.method, j.markers.length])).toEqual(Array.from({ length: 4 }, () => ['weld', 4]))
    expect(analysis.supported.size).toBe(4)
    expect(analysis.checks.filter(c => c.level === 'error')).toEqual([])
  })

  it('uses the angle that splits the corner when the parts are not equally wide', () => {
    const a = part('a', MDF_WHITE_15, [600, 60, 15], [0, 0, 0])
    const b = part('b', MDF_WHITE_15, [40, 500, 15], [0, 60, 0])
    const joined = MiterJoin.between(a, b, materials)!.apply()

    expect(joined[0].cuts[0]!.angle_deg).toBeCloseTo(33.69, 1)
    expect(joined[1].cuts[0]!.angle_deg).toBeCloseTo(56.31, 1)
    expect(findContacts(joined)).toMatchObject({ collisions: [], contacts: [{ miter: {} }] })
  })

  it('bevels two panels along the edge and screws them, inside the wood', () => {
    const side = part('lateral', MDF_WHITE_15, [15, 700, 400], [0, 0, 0])
    const top = part('tampo', MDF_WHITE_15, [785, 15, 400], [15, 685, 0])
    const joined = MiterJoin.between(side, top, materials)!.apply()
    const joint = analyze(joined).joints.find(j => j.key === jointKey('lateral', 'tampo'))!

    expect(joined[0].cuts).toEqual([{ end: 'top', long_side: 'left', angle_deg: 45 }])
    expect(joint).toMatchObject({ method: 'screws', auto: 'screws', structural: true })
    expect(joint.markers.length).toBeGreaterThanOrEqual(2)
  })

  it('refuses parts that are parallel or far apart', () => {
    const [left, right, , top] = frame()

    expect(MiterJoin.between(left!, right!, materials)).toBeNull()
    expect(MiterJoin.between(left!, { ...top!, x_mm: 300 }, materials)).toBeNull()
  })

  it('keeps a real overlap an error', () => {
    const [a, , b] = mitred().parts
    expect(findContacts([a!, { ...b!, y_mm: 10, x_mm: 5 }]).collisions).toHaveLength(1)
  })
})

describe('cuts and fasteners follow the part', () => {
  const tube = part('a', TUBE_30, [300, 30, 30], [0, 0, 0], {
    cuts: [{ end: 'right', long_side: 'top', angle_deg: 45 }],
    fasteners: [fastener({ u_mm: 20, v_mm: 15 })],
  })

  it('turns them four times back to where they were', () => {
    const once = rotated(tube, aboutAxis(2, 90))
    const back = [0, 1, 2].reduce(p => rotated(p, aboutAxis(2, 90)), once)

    expect(once.cuts[0]!.end).not.toBe('right')
    expect(once.fasteners[0]!.face).toBe('front')
    expect(back.cuts).toEqual(tube.cuts)
    expect(back.fasteners).toEqual(tube.fasteners)
  })

  it('moves the fastener to the matching face', () => {
    expect(rotated(tube, aboutAxis(1, 90)).fasteners[0]!.face).toMatch(/left|right/)
  })
})

describe('manual fasteners', () => {
  const back = () => part('atras', TUBE_30, [30, 600, 30], [0, 0, 0])
  const front = (fasteners: PartFastener[]) => part('frente', TUBE_30, [600, 30, 30], [0, 300, 30], { fasteners })

  it('bolts two tubes exactly where it was put, instead of the automatic joint', () => {
    const { joints, fixings, checks } = analyze([back(), front([fastener({ kind: 'bolt', u_mm: 15, v_mm: 15 })])])
    const joint = joints.find(j => j.key === jointKey('atras', 'frente'))!

    expect(joint).toMatchObject({ method: 'manual', auto: 'weld', structural: true, fastener: { kind: 'bolt', quantity: 1 } })
    expect(joint.markers[0]!.head).toEqual([15, 315, 60])
    expect(fixings[0]).toMatchObject({ level: 'ok', pairs: [['frente', 'atras']], diameter_mm: 8 })
    expect(fixings[0]!.length_mm).toBeGreaterThanOrEqual(68)
    expect(checks.some(c => c.code === 'floating')).toBe(false)
  })

  it('adds to the joint when the user also picked a method for it', () => {
    const joint = analyze([back(), front([fastener({ u_mm: 15, v_mm: 15 })])], {
      joint_overrides: [{ key: jointKey('atras', 'frente'), method: 'weld', count: null, diameter_mm: null, length_mm: null }],
    }).joints.find(j => j.key === jointKey('atras', 'frente'))!

    expect(joint.method).toBe('weld')
    expect(joint.extras).toMatchObject([{ kind: 'screw', quantity: 1 }])
  })

  it('warns when it reaches nothing, but still counts it', () => {
    const { fixings, checks, fasteners } = analyze([back(), front([fastener({ u_mm: 400, v_mm: 15 })])])

    expect(fixings[0]).toMatchObject({ level: 'warning', pairs: [], title: 'Fixação sem par' })
    expect(checks.some(c => c.code === 'fixing')).toBe(true)
    expect(fasteners.find(l => l.kind === 'screw')?.quantity).toBe(1)
  })

  it('says when a typed length is too short or comes out the other side', () => {
    const title = (length_mm: number) => analyze([back(), front([fastener({ u_mm: 15, v_mm: 15, length_mm })])]).fixings[0]!.title

    expect(title(20)).toBe('Fixação sem par')
    expect(title(90)).toBe('Fixação atravessa')
    expect(title(45)).toBe('')
  })

  it('welds only metal, along the seam', () => {
    const weld = (at: number) => analyze([back(), front([fastener({ kind: 'weld', face: 'bottom', u_mm: at, v_mm: 0 })])]).fixings[0]!

    expect(weld(15)).toMatchObject({ level: 'ok', pairs: [['frente', 'atras']] })
    expect(weld(400).level).toBe('warning')
  })

  it('refuses to screw a door shut', () => {
    const side = part('lateral', MDF_WHITE_15, [15, 600, 300], [0, 0, 0])
    const door = part('porta', MDF_WHITE_15, [400, 600, 15], [0, 0, 300], { role: 'door', fasteners: [fastener({ u_mm: 7, v_mm: 300 })] })

    expect(analyze([side, door]).fixings[0]).toMatchObject({ level: 'error', title: 'Fixação trava a peça móvel' })
  })

  it('keeps its distance to the end when the part is stretched', () => {
    const doc = new FurnitureDocument({ name: 'x', category: 'other', width_mm: 1, height_mm: 1, depth_mm: 1, parts: [front([fastener({ u_mm: 585, v_mm: 15 }), fastener({ uid: 'g', u_mm: 300, v_mm: 15 })])] } as never)
    doc.replacePart(refitted(doc.part('frente')!, { ...doc.part('frente')!, width_mm: 800 }))

    expect(doc.part('frente')!.fasteners.map(f => f.u_mm)).toEqual([785, 400])
  })
})

describe('angled cuts in production', () => {
  it('puts the four sides of a frame on one line, whichever way they stand', () => {
    const parts = mitred().parts
    const signatures = new Set(parts.map(p => new AngledCuts(p).signature))

    expect(signatures.size).toBe(1)
    expect(new AngledCuts(parts[0]!).label).toBe('2 pontas a 45° (lado curto 540 mm)')
    expect(new AngledCuts(parts[2]!).barEnds.map(e => ({ ...e, depth: Math.round(e!.depth) }))).toEqual([{ depth: 30, longAbove: false }, { depth: 30, longAbove: false }])
  })

  it('tells a brace with parallel cuts from the side of a frame', () => {
    const side = mitred().parts[2]!
    const brace = { ...side, cuts: [side.cuts[0]!, { ...side.cuts[1]!, long_side: 'top' as const }] }

    expect(new AngledCuts(brace).signature).not.toBe(new AngledCuts(side).signature)
    expect(new AngledCuts(brace).label).toBe('2 pontas a 45°, paralelas')
  })
})
