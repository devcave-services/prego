import { describe, expect, it } from 'vitest'
import { housesSeed } from '@/test/fixtures/houses'
import { FloorPlan } from './FloorPlan'
import { HouseDocument } from './HouseDocument'
import { toHouseInput } from './input'
import { averageLux, LightPlanner, recommendedLux } from './Lighting'

const setup = () => {
  const doc = new HouseDocument(toHouseInput(structuredClone(housesSeed[0]!)))
  const plan = new FloorPlan(doc.data, new Map())
  return { doc, plan, planner: new LightPlanner(plan), sala: doc.room('room-sala')!, cozinha: doc.room('room-cozinha')! }
}

describe('LightPlanner', () => {
  it('spreads enough light over the room, inside its walls', () => {
    const { planner, plan, sala, cozinha } = setup()
    for (const room of [sala, cozinha]) {
      for (const kind of ['ceiling', 'spot'] as const) {
        const lights = planner.layout(room, kind)
        expect(averageLux(room, lights)).toBeGreaterThanOrEqual(recommendedLux(room))
        expect(planner.lightsIn(room, lights)).toHaveLength(lights.length)
        expect(lights.every(l => l.height_mm === room.height_mm)).toBe(true)
        const inner = plan.innerRect(room)
        const middle = lights.reduce((sum, l) => sum + l.x_mm, 0) / lights.length
        expect(middle).toBeCloseTo((inner.minX + inner.maxX) / 2, 0)
      }
    }
    expect(recommendedLux(cozinha)).toBeGreaterThan(recommendedLux(sala))
  })

  it('puts a sconce on the nearest wall, facing the room', () => {
    const { planner, plan, sala } = setup()
    const inner = plan.innerRect(sala)
    expect(planner.create('wall', { x: 2000, z: 300 })).toMatchObject({ x_mm: 2000, z_mm: inner.minZ, rotation_deg: 0 })
    expect(planner.create('wall', { x: 4300, z: 2000 })).toMatchObject({ x_mm: inner.maxX, rotation_deg: -90 })
  })

  it('lines a light up with the middle of the room, unless the magnet is off', () => {
    const { planner } = setup()
    expect(planner.create('pendant', { x: 2200, z: 1000 })).toMatchObject({ x_mm: 2250, z_mm: 1000, height_mm: 1700 })
    expect(planner.create('pendant', { x: 2200, z: 1000 }, false).x_mm).toBe(2200)
  })
})

describe('HouseDocument lights', () => {
  it('replaces the ceiling lights of a room and keeps the others', () => {
    const { doc, planner, sala } = setup()
    const lamp = doc.addLight(planner.create('floor', { x: 500, z: 500 }))
    const old = doc.addLight(planner.create('ceiling', { x: 2000, z: 2000 }))
    const elsewhere = doc.addLight(planner.create('ceiling', { x: 6000, z: 2000 }))

    doc.replaceCeilingLights(planner.lightsIn(sala, doc.data.lights), planner.layout(sala, 'spot'))

    expect(doc.light(old.uid)).toBeUndefined()
    expect(doc.light(lamp.uid)).toBeDefined()
    expect(doc.light(elsewhere.uid)).toBeDefined()
  })

  it('takes flush lights along when the ceiling moves', () => {
    const { doc, planner, sala } = setup()
    const flush = doc.addLight(planner.create('spot', { x: 2000, z: 2000 }))
    const other = doc.addLight(planner.create('spot', { x: 6000, z: 2000 }))

    doc.updateRoom(sala.uid, { height_mm: 3000 })

    expect(doc.light(flush.uid)!.height_mm).toBe(3000)
    expect(doc.light(other.uid)!.height_mm).toBe(2700)
  })
})
