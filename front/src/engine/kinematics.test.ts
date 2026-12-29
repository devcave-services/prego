import type { FurnitureInput, FurniturePart, Mechanism, PartRole } from '@/types'
import { NO_ROTATION } from '@/engine/rotation'
import { describe, expect, it } from 'vitest'
import { furnitureExample } from '@/test/fixtures/catalog'
import { MDF_WHITE_15, materialsSeed } from '@/test/fixtures/materials'
import { analysisSeed } from '@/test/fixtures/settings'
import { analyzeFurniture } from './index'
import { createMotionScene, loadPoint, mechanismFrames, poseStatics, sweep, transformAt, applyTransform, valueToward } from './kinematics'

const materials = new Map(materialsSeed.map(m => [m.id, m]))

let next = 0
function part(name: string, size: [number, number, number], at: [number, number, number], role: PartRole = 'structure'): FurniturePart {
  return { uid: `k${next++}`, name, role, material_id: MDF_WHITE_15, width_mm: size[0], height_mm: size[1], depth_mm: size[2], x_mm: at[0], y_mm: at[1], z_mm: at[2], rotation: NO_ROTATION, banded_edges: [], cuts: [], fasteners: [], module: null }
}

function hinge(door: FurniturePart, edge: Mechanism['edge'], limit = 110): Mechanism {
  return { uid: `m-${door.uid}`, kind: 'hinge', part_uids: [door.uid], anchor_uid: null, edge, limit, count: null, clearance_mm: null }
}

/** 600 × 400 × 300 carcass with an overlay door in front. */
function cabinet(edge: Mechanism['edge'] = 'left') {
  const parts = [
    part('Lateral esquerda', [15, 400, 300], [0, 0, 0]),
    part('Lateral direita', [15, 400, 300], [585, 0, 0]),
    part('Base', [570, 15, 300], [15, 0, 0]),
    part('Tampo', [570, 15, 300], [15, 385, 0]),
  ]
  const door = part('Porta', [594, 394, 15], [3, 3, 300], 'door')
  return { parts: [...parts, door], door, mechanisms: [hinge(door, edge)] }
}

function analyze(input: Pick<FurnitureInput, 'parts' | 'mechanisms'> & Partial<FurnitureInput>) {
  return analyzeFurniture({ mounting: 'floor', load_profile: 'medium', ...input }, materials, analysisSeed)
}

describe('mechanisms in the analysis', () => {
  it('uses the hinge edge the user chose', () => {
    const { parts, door, mechanisms } = cabinet('right')
    const analysis = analyze({ parts, mechanisms })
    const joint = analysis.joints.find(j => j.method === 'hinges')!

    expect(joint.b).toBe(parts[1]!.uid)
    expect(analysis.mechanisms).toMatchObject([{ uid: `m-${door.uid}`, edge: 'right', auto: false, hinges: 2 }])
  })

  it('infers a hinge for doors without one, and slides for drawers', () => {
    const wardrobe = furnitureExample('Armário branco')
    const nightstand = furnitureExample('Criado-mudo 2 gavetas')

    expect(analyze(wardrobe).mechanisms.map(m => m.edge)).toEqual(['left', 'right'])
    expect(analyze({ ...wardrobe, mechanisms: [] }).mechanisms.every(m => m.auto)).toBe(true)
    expect(analyze(nightstand).mechanisms).toMatchObject([{ kind: 'slide', limit: 350 }, { kind: 'slide', limit: 350 }])
  })

  it('reports a door whose hinge side touches nothing', () => {
    const { parts, door } = cabinet()
    const floating = { ...door, x_mm: 100, width_mm: 300 }
    const analysis = analyze({ parts: [...parts.slice(0, -1), floating], mechanisms: [hinge(floating, 'left')] })

    expect(analysis.checks.some(c => c.code === 'hinge' && c.level === 'error')).toBe(true)
  })

  it('adds a gas strut to a lift-up flap and warns about too few hinges', () => {
    const { parts, door } = cabinet()
    const analysis = analyze({ parts, mechanisms: [{ ...hinge(door, 'top'), count: 1 }] })
    const joint = analysis.joints.find(j => j.method === 'hinges')!

    expect(joint.extras.some(l => l.kind === 'stay' && l.spec.startsWith('Pistão a gás'))).toBe(true)
    expect(analysis.checks.some(c => c.title === 'Poucas dobradiças')).toBe(true)
  })

  it('screws parts that move together to each other', () => {
    const { parts, door } = cabinet()
    const knob = part('Puxador', [20, 120, 25], [540, 140, 315])
    const analysis = analyze({ parts: [...parts, knob], mechanisms: [{ ...hinge(door, 'left'), part_uids: [door.uid, knob.uid] }] })

    expect(analysis.checks.filter(c => c.code === 'floating')).toEqual([])
    expect(analysis.joints.find(j => j.a === door.uid && j.b === knob.uid)?.structural).toBe(true)
  })
})

describe('kinematics', () => {
  it('swings a left-hinged door out of the front', () => {
    const { parts, mechanisms } = cabinet('left')
    const [frame] = mechanismFrames(parts, analyze({ parts, mechanisms }).mechanisms)
    const freeEdge = applyTransform(transformAt(frame!, 90), [597, 200, 315])

    expect(frame!.pivot).toEqual([3, 200, 315])
    expect(freeEdge[0]).toBeCloseTo(3)
    expect(freeEdge[2]).toBeCloseTo(315 + 594)
    expect(valueToward(frame!, freeEdge, [0, 0, 0], 0)).toBeCloseTo(90)
  })

  it('lifts a lid hinged at the back', () => {
    const box = [
      part('Lateral esquerda', [15, 400, 300], [0, 0, 0]),
      part('Lateral direita', [15, 400, 300], [585, 0, 0]),
    ]
    const lid = part('Tampa', [600, 15, 300], [0, 400, 0], 'door')
    const analysis = analyze({ parts: [...box, lid], mechanisms: [hinge(lid, 'back', 95)] })
    const [frame] = mechanismFrames([...box, lid], analysis.mechanisms)

    expect(frame!.swing).toBe('lift')
    expect(loadPoint(frame!, new Map(), 90)[1]).toBeGreaterThan(700)
  })

  it('stops the door when it hits another part, and clamps to the limit', () => {
    const { parts, mechanisms } = cabinet('left')
    const analysis = analyze({ parts, mechanisms })
    const free = createMotionScene(parts, analysis.mechanisms, 'floor')
    const uid = analysis.mechanisms[0]!.uid

    expect(sweep(free, uid, 0, 170, new Map())).toEqual({ value: 110, blocker: null })

    const post = part('Coluna', [50, 400, 50], [300, 0, 450])
    const blocked = createMotionScene([...parts, post], analysis.mechanisms, 'floor')
    const result = sweep(blocked, uid, 0, 110, new Map())

    expect(result.blocker).toBe('"Coluna"')
    expect(result.value).toBeGreaterThan(10)
    expect(result.value).toBeLessThan(60)
  })

  it('stops a lid at the wall, unless it already starts past it', () => {
    const lidAt = (z: number) => {
      const lid = part('Tampa', [600, 15, 300], [0, 400, z], 'door')
      const parts = [part('Lateral', [15, 400, 300], [0, 0, 0]), lid]
      const analysis = analyze({ parts, mechanisms: [hinge(lid, 'back', 120)] })

      return sweep(createMotionScene(parts, analysis.mechanisms, 'floor_wall'), analysis.mechanisms[0]!.uid, 0, 120, new Map())
    }

    expect(lidAt(0).blocker).toBe('a parede')
    expect(lidAt(0).value).toBeLessThan(120)
    expect(lidAt(-10)).toEqual({ value: 120, blocker: null })
  })

  it('pulls a drawer out up to its slide length', () => {
    const nightstand = furnitureExample('Criado-mudo 2 gavetas')
    const analysis = analyze(nightstand)
    const scene = createMotionScene(nightstand.parts, analysis.mechanisms, 'floor')

    expect(sweep(scene, analysis.mechanisms[0]!.uid, 0, 2000, new Map())).toEqual({ value: 350, blocker: null })
  })
})

describe('statics in the current pose', () => {
  const nightstand = furnitureExample('Criado-mudo 2 gavetas')
  const analysis = analyze(nightstand)
  const frames = mechanismFrames(nightstand.parts, analysis.mechanisms)
  const top = frames[1]!

  it('tips forward with the drawer out and someone leaning on it', () => {
    const closed = poseStatics(nightstand, materials, frames, new Map(), { frameUid: top.uid, kg: 22 }, analysisSeed)
    const open = poseStatics(nightstand, materials, frames, new Map([[top.uid, 350]]), { frameUid: top.uid, kg: 22 }, analysisSeed)

    expect(closed.tipping!.factor).toBeGreaterThan(1)
    expect(open.tipping).toMatchObject({ edge: 'frente' })
    expect(open.tipping!.factor).toBeLessThan(1)
    expect(open.slides.find(s => s.uid === top.uid)!.loadKg).toBeGreaterThan(22)
  })

  it('reports the pull on the wall when the furniture is tied to it', () => {
    const tied = poseStatics({ ...nightstand, mounting: 'floor_wall' }, materials, frames, new Map([[top.uid, 350]]), { frameUid: top.uid, kg: 22 }, analysisSeed)

    expect(tied.tipping).toBeNull()
    expect(tied.anchorKgf).toBeGreaterThan(0)
  })

  it('loads the top hinge more when someone hangs on the open door', () => {
    const { parts, mechanisms } = cabinet('left')
    const doorFrames = mechanismFrames(parts, analyze({ parts, mechanisms }).mechanisms)
    const input = { parts, mechanisms, mounting: 'floor_wall' as const, load_profile: 'medium' as const }
    const empty = poseStatics(input, materials, doorFrames, new Map([[doorFrames[0]!.uid, 90]]), null, analysisSeed)
    const loaded = poseStatics(input, materials, doorFrames, new Map([[doorFrames[0]!.uid, 90]]), { frameUid: doorFrames[0]!.uid, kg: 22 }, analysisSeed)

    expect(empty.hinges[0]!.ok).toBe(true)
    expect(empty.hinges[0]!.holdNm).toBeCloseTo(0)
    expect(loaded.hinges[0]!.pullKgf).toBeGreaterThan(empty.hinges[0]!.pullKgf * 5)
    expect(loaded.hinges[0]!.ok).toBe(false)
  })
})
