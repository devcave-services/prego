import { describe, expect, it } from 'vitest'
import { analyzeFurniture } from '@/engine'
import { mechanismFrames } from '@/engine/kinematics'
import { furnitureExample } from '@/test/fixtures/catalog'
import { materialsSeed } from '@/test/fixtures/materials'
import { analysisSeed } from '@/test/fixtures/settings'
import { FurnitureSimulation, loadRapier } from './simulation'

const materials = new Map(materialsSeed.map(m => [m.id, m]))

function run(simulation: FurnitureSimulation, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60)
    simulation.step(1 / 60)
  return simulation.readout()
}

describe('furniture simulation (Rapier)', async () => {
  const rapier = await loadRapier()
  const nightstand = furnitureExample('Criado-mudo 2 gavetas')
  const frames = mechanismFrames(nightstand.parts, analyzeFurniture(nightstand, materials, analysisSeed).mechanisms)
  const top = frames[1]!

  function simulate(mounting: 'floor' | 'floor_wall') {
    return new FurnitureSimulation(rapier, { parts: nightstand.parts, materials, frames, values: new Map(), mounting })
  }

  it('stands still with everything closed, even when pulled at the top', () => {
    const simulation = simulate('floor')
    simulation.push = true
    const readout = run(simulation, 2)

    expect(readout.status).toBe('stable')
    expect(readout.values.get(top.uid)).toBeCloseTo(0, 0)
    simulation.dispose()
  })

  it('pulls the drawer out to its stop and tips over with someone leaning on it', () => {
    const simulation = simulate('floor')
    simulation.setTarget(top.uid, 1000)
    const open = run(simulation, 1)

    expect(open.values.get(top.uid)).toBeGreaterThan(340)
    expect(open.values.get(top.uid)).toBeLessThan(352)

    simulation.testLoad = { frameUid: top.uid, kg: 22 }
    expect(run(simulation, 2).status).toBe('fallen')
    // ...and lands next to where it stood instead of being thrown away.
    const base = simulation.transforms().get(nightstand.parts.find(p => p.name === 'Base')!.uid)!
    expect(Math.hypot(base.t[0], base.t[2])).toBeLessThan(2500)
    simulation.dispose()
  })

  it('rests on the lower drawer when it is open too', () => {
    const simulation = simulate('floor')
    for (const frame of frames)
      simulation.setTarget(frame.uid, frame.limit)
    run(simulation, 1)
    simulation.testLoad = { frameUid: top.uid, kg: 22 }

    const readout = run(simulation, 2)
    expect(readout.status).not.toBe('fallen')
    expect(readout.tiltDeg).toBeLessThan(10)
    simulation.dispose()
  })

  it('stays put when tied to the wall', () => {
    const simulation = simulate('floor_wall')
    simulation.setTarget(top.uid, 350)
    simulation.testLoad = { frameUid: top.uid, kg: 22 }

    expect(run(simulation, 2).status).toBe('stable')
    simulation.dispose()
  })

  it('swings a door on its hinge up to the limit', () => {
    const wardrobe = furnitureExample('Armário branco')
    const doors = mechanismFrames(wardrobe.parts, analyzeFurniture(wardrobe, materials, analysisSeed).mechanisms)
    const simulation = new FurnitureSimulation(rapier, { parts: wardrobe.parts, materials, frames: doors, values: new Map(), mounting: 'floor_wall' })

    simulation.setTarget(doors[0]!.uid, 90)
    expect(run(simulation, 1.5).values.get(doors[0]!.uid)).toBeCloseTo(90, -1)

    simulation.setTarget(doors[0]!.uid, 180)
    expect(run(simulation, 1.5).values.get(doors[0]!.uid)).toBeLessThan(112)
    simulation.dispose()
  })
})
