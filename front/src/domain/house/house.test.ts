import type { HouseInput } from '@/types'
import { describe, expect, it } from 'vitest'
import { clone } from '@/stores'
import { furnitureSeed } from '@/test/fixtures/furniture'
import { housesSeed } from '@/test/fixtures/houses'
import { Footprint } from './geometry'
import { FloorPlan } from './FloorPlan'
import { HouseAnalyzer } from './HouseAnalyzer'
import { HouseDocument } from './HouseDocument'
import { toHouseInput } from './input'
import { PlacementConstraints } from './PlacementConstraints'

const furniture = new Map(furnitureSeed.map(f => [f.id, f]))
const fresh = () => clone(housesSeed[0]!) as HouseInput
const analyze = (house: HouseInput) => new HouseAnalyzer().analyze(new FloorPlan(house, furniture))

describe('footprints', () => {
  it('turn like three.js: at -90° the front faces -X', () => {
    const fp = new Footprint({ x: 0, z: 0 }, 900, 500, -90)

    expect(fp.front.x).toBeCloseTo(-1)
    expect(fp.bounds()).toEqual({ minX: -250, maxX: 250, minZ: -450, maxZ: 450 })
  })

  it('overlap only when they really cross (separating axes)', () => {
    const a = new Footprint({ x: 0, z: 0 }, 1000, 1000, 45)
    // The diamond reaches x = 707 only at its tip; its bounding box would say "overlap" for both...
    expect(a.overlaps(new Footprint({ x: 920, z: 0 }, 400, 400, 0))).toBe(false)
    expect(a.overlaps(new Footprint({ x: 800, z: 0 }, 400, 400, 0))).toBe(true)
  })
})

describe('house analysis', () => {
  it('finds nothing wrong in the sample apartment', () => {
    expect(analyze(fresh()).issues).toEqual([])
  })

  it('reports furniture pushed into a wall, and keeps it out while dragging', () => {
    const house = fresh()
    house.placements.find(p => p.uid === 'placement-estante')!.z_mm = 170

    expect(analyze(house).issues.map(i => i.code)).toEqual(['in_wall'])

    const constraints = new PlacementConstraints(new FloorPlan(house, furniture))
    // Pushed out of the back wall, and pulled onto the side wall 40 mm away...
    expect(constraints.constrain('placement-estante', { x: 4000, z: 170 })).toEqual({ x_mm: 4040, z_mm: 210, room_uid: 'room-sala' })
  })

  it('reports two pieces in the same spot, but not a wall cabinet above a floor one', () => {
    const house = fresh()
    const tv = house.placements.find(p => p.uid === 'placement-tv')!
    const estante = house.placements.find(p => p.uid === 'placement-estante')!
    estante.x_mm = tv.x_mm

    expect(analyze(house).issues.find(i => i.code === 'collision')?.placement_uids).toEqual(['placement-tv', 'placement-estante'])

    tv.elevation_mm = 1850
    expect(analyze(house).issues.some(i => i.code === 'collision')).toBe(false)
  })

  it('reports a door swinging into furniture', () => {
    const house = fresh()
    // The bedroom door (left wall, z 2500–3300) opens into the bedroom...
    Object.assign(house.placements.find(p => p.uid === 'placement-armario')!, { x_mm: 4850, z_mm: 2900, rotation_deg: 90 })

    const issue = analyze(house).issues.find(i => i.code === 'door_swing')
    expect(issue).toMatchObject({ opening_uid: 'porta-quarto', placement_uids: ['placement-armario'] })
  })

  it('reports a tall piece covering a window and a wall piece with no wall behind it', () => {
    const house = fresh()
    // The wardrobe against the bedroom's top wall, under the window (x 6000–7200)...
    Object.assign(house.placements.find(p => p.uid === 'placement-armario')!, { x_mm: 6600, z_mm: 336, rotation_deg: 0 })
    // The TV panel in the middle of the living room...
    Object.assign(house.placements.find(p => p.uid === 'placement-tv')!, { z_mm: 2000 })

    const codes = analyze(house).issues.map(i => `${i.code}:${i.placement_uids[0]}`)
    expect(codes).toContain('covers_window:placement-armario')
    expect(codes).toContain('no_wall:placement-tv')
  })

  it('cuts a door declared by the neighbour into the shared wall', () => {
    const plan = new FloorPlan(fresh(), furniture)
    const sala = plan.room('room-sala')!

    expect(plan.openingsOn(plan.wall(sala, 'right')).map(o => o.uid)).toEqual(['porta-quarto'])
    expect(plan.openingsOn(plan.wall(sala, 'bottom')).map(o => o.uid).sort()).toEqual(['passagem-cozinha', 'porta-banheiro'])
  })
})

describe('house document', () => {
  it('slides furniture back onto the nearest wall, facing the room', () => {
    const house = fresh()
    Object.assign(house.placements.find(p => p.uid === 'placement-estante')!, { x_mm: 2000, z_mm: 3500, rotation_deg: 30 })

    const moved = new PlacementConstraints(new FloorPlan(house, furniture)).againstNearestWall('placement-estante')
    expect(moved).toEqual({ x_mm: 2000, z_mm: 3790, rotation_deg: 180, room_uid: 'room-sala' })
  })

  it('adds an opening on the longest free stretch and keeps edits inside the wall', () => {
    const doc = new HouseDocument(fresh())
    const window = doc.addOpening('room-cozinha', 'window')!

    expect(window).toMatchObject({ kind: 'window', sill_mm: 1000 })
    doc.updateOpening('room-cozinha', window.uid, { offset_mm: 99999, width_mm: 5000 })
    const fitted = doc.opening('room-cozinha', window.uid)!
    const wall = window.wall === 'top' || window.wall === 'bottom' ? 3000 : 2600
    expect(fitted.offset_mm + fitted.width_mm).toBeLessThanOrEqual(wall - 60)
  })

  it('unlinks the furniture of a removed room', () => {
    const doc = new HouseDocument(fresh())
    doc.removeRoom('room-cozinha')

    expect(doc.placement('placement-mesa')?.room_uid).toBeNull()
  })

  it('turns and duplicates placements, keeping angles in -180..180 and heights in range', () => {
    const doc = new HouseDocument(fresh())
    doc.rotatePlacement('placement-estante', 270)
    doc.updatePlacement('placement-tv', { elevation_mm: 9000 })
    const copy = doc.duplicatePlacement('placement-mesa')!

    expect(doc.placement('placement-estante')!.rotation_deg).toBe(-90)
    expect(doc.placement('placement-tv')!.elevation_mm).toBe(3000)
    expect(copy).toMatchObject({ furniture_id: 6, x_mm: 1700, z_mm: 5650 })
    expect(copy.uid).not.toBe('placement-mesa')
  })

  it('turns a turned piece back inside the room when it is settled against a wall', () => {
    const house = fresh()
    const plan = () => new FloorPlan(house, furniture)
    const wall = new PlacementConstraints(plan()).againstNearestWall('placement-estante')!
    const doc = new HouseDocument(house)
    doc.updatePlacement('placement-estante', wall)
    doc.rotatePlacement('placement-estante', 90)

    const settled = new PlacementConstraints(plan()).constrain('placement-estante', { x: wall.x_mm, z: wall.z_mm })
    doc.updatePlacement('placement-estante', settled)
    expect(analyze(house).issues.filter(i => i.code === 'in_wall' && i.placement_uids.includes('placement-estante'))).toEqual([])
  })

  it('sends the API only what it accepts, filling fields older records lack', () => {
    const legacy = { ...fresh(), id: 9, created_at: 'x', updated_at: 'y' } as HouseInput & Record<string, unknown>
    delete (legacy.rooms[0] as Partial<typeof legacy.rooms[0]>).openings
    delete (legacy.placements[0] as Partial<typeof legacy.placements[0]>).elevation_mm

    const input = toHouseInput(legacy)
    expect(Object.keys(input)).toEqual(['name', 'description', 'rooms', 'walls', 'lights', 'placements', 'objects'])
    expect(input.rooms[0]!.openings).toEqual([])
    expect(input.placements[0]!.elevation_mm).toBe(0)
  })

  it('finds a free spot for a new piece instead of stacking it on the ones already there', () => {
    const house = fresh()
    const doc = new HouseDocument(house)
    const niche = doc.addPlacement(furniture.get(4)!, doc.room('room-sala'))
    const nightstand = doc.addPlacement(furniture.get(5)!, doc.room('room-quarto'))

    for (const added of [niche, nightstand]) {
      const spot = new PlacementConstraints(new FloorPlan(house, furniture)).freeSpot(added.uid)
      expect(spot).not.toBeNull()
      doc.updatePlacement(added.uid, spot!)
    }

    const issues = analyze(house).issues.filter(i => i.level !== 'info')
    expect(issues).toEqual([])
    expect(doc.placement(niche.uid)!.elevation_mm).toBeGreaterThan(0)
  })

  it('gives up when the room is full, and when the piece is too big for any free wall', () => {
    const house = fresh()
    const doc = new HouseDocument(house)
    let placed = 0
    for (; placed < 12; placed++) {
      const added = doc.addPlacement(furniture.get(3)!, doc.room('room-banheiro'))
      const spot = new PlacementConstraints(new FloorPlan(house, furniture)).freeSpot(added.uid)
      if (!spot)
        break
      doc.updatePlacement(added.uid, spot)
    }
    expect(placed).toBeGreaterThan(0)
    expect(placed).toBeLessThan(12)

    // A 3 m TV panel: the living room's free walls are all shorter...
    const panel = doc.addPlacement(furniture.get(1)!, doc.room('room-sala'))
    expect(new PlacementConstraints(new FloorPlan(house, furniture)).freeSpot(panel.uid)).toBeNull()
  })

  it('keeps openings within what the API accepts', () => {
    const doc = new HouseDocument(fresh())
    const door = doc.addOpening('room-sala', 'door')!
    doc.updateOpening('room-sala', door.uid, { width_mm: 50, height_mm: 9000 })
    expect(doc.opening('room-sala', door.uid)).toMatchObject({ width_mm: 200, height_mm: 2700 })

    const window = doc.addOpening('room-sala', 'window')!
    doc.updateOpening('room-sala', window.uid, { sill_mm: 2650, height_mm: 10 })
    const fitted = doc.opening('room-sala', window.uid)!
    expect(fitted.height_mm).toBeGreaterThanOrEqual(200)
    expect(fitted.sill_mm + fitted.height_mm).toBeLessThanOrEqual(2700)
  })
})
