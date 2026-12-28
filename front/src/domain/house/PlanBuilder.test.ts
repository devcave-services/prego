import type { HouseInput } from '@/types'
import { describe, expect, it } from 'vitest'
import { HouseDocument, LooseWall, PlanBuilder, PlanSnapper } from '.'

const p = (x: number, z: number) => ({ x, z })
const empty = (): HouseInput => ({ name: 'Teste', description: null, rooms: [], walls: [], lights: [], placements: [], objects: [] })

function build() {
  const doc = new HouseDocument(empty())
  const rects = () => doc.data.rooms.map(r => [r.x_mm, r.z_mm, r.width_mm, r.depth_mm])
  return { doc, builder: new PlanBuilder(doc), rects }
}

describe('PlanBuilder', () => {
  it('draws rooms side by side and refuses overlapping ones', () => {
    const { doc, builder, rects } = build()
    expect(builder.drawRoom(p(4000, 3000), p(0, 0)).ok).toBe(true)
    expect(builder.drawRoom(p(4000, 0), p(7000, 3000)).ok).toBe(true)
    expect(builder.drawRoom(p(3000, 2000), p(5000, 5000))).toMatchObject({ ok: false })
    expect(builder.drawRoom(p(0, 5000), p(200, 9000))).toMatchObject({ ok: false })
    expect(rects()).toEqual([[0, 0, 4000, 3000], [4000, 0, 3000, 3000]])
    expect(new Set(doc.data.rooms.map(r => r.name)).size).toBe(2)
  })

  it('turns four walls into a room only when they close', () => {
    const { doc, builder, rects } = build()
    builder.drawWall(p(0, 0), p(3000, 0))
    builder.drawWall(p(3000, 0), p(3000, 2000))
    builder.drawWall(p(3000, 2000), p(0, 2000))
    expect(doc.data.rooms).toHaveLength(0)
    expect(doc.data.walls).toHaveLength(3)

    const closed = builder.drawWall(p(0, 2000), p(0, 0))
    expect(closed).toMatchObject({ ok: true, rooms: [{ width_mm: 3000 }] })
    expect(rects()).toEqual([[0, 0, 3000, 2000]])
    expect(doc.data.walls).toHaveLength(0)
  })

  it('splits a room with a wall across it, keeping doors and windows in place', () => {
    const { doc, builder, rects } = build()
    builder.drawRoom(p(0, 0), p(6000, 3000))
    const room = doc.data.rooms[0]!
    doc.addOpeningAt(room.uid, 'top', 'window', 1500)
    doc.addOpeningAt(room.uid, 'bottom', 'door', 5000)

    builder.drawWall(p(4000, 100), p(4000, 2950))
    expect(rects().sort()).toEqual([[0, 0, 4000, 3000], [4000, 0, 2000, 3000]])
    expect(doc.data.walls).toHaveLength(0)
    const at = doc.data.rooms.flatMap(r => r.openings.map(o => [o.kind, r.x_mm + o.offset_mm + o.width_mm / 2]))
    expect(at.sort()).toEqual([['door', 5000], ['window', 1500]])
  })

  it('splits every room a long wall goes through and keeps what sticks out', () => {
    const { doc, builder } = build()
    builder.drawRoom(p(0, 0), p(3000, 4000))
    builder.drawRoom(p(3000, 0), p(6000, 4000))
    builder.drawWall(p(0, 2000), p(7000, 2000))
    expect(doc.data.rooms).toHaveLength(4)
    expect(doc.data.walls).toMatchObject([{ x1_mm: 6000, x2_mm: 7000, z1_mm: 2000 }])
  })

  it('closes a corner of a room and leaves the rest as one open space', () => {
    const { doc, builder, rects } = build()
    builder.drawRoom(p(0, 0), p(6000, 5000))
    builder.drawWall(p(2000, 0), p(2000, 2000))
    expect(doc.data.rooms).toHaveLength(1)
    builder.drawWall(p(2000, 2000), p(0, 2000))

    expect(rects().sort()).toEqual([[0, 0, 2000, 2000], [0, 2000, 6000, 3000], [2000, 0, 4000, 2000]])
    const passages = doc.data.rooms.flatMap(r => r.openings)
    expect(passages).toMatchObject([{ kind: 'passage', height_mm: 2700, width_mm: 3880 }])
  })

  it('leaves half walls and angled walls loose', () => {
    const { doc, builder } = build()
    builder.drawRoom(p(0, 0), p(4000, 4000))
    builder.drawWall(p(0, 2000), p(4000, 2000), 1100)
    builder.drawWall(p(0, 1000), p(1000, 0))
    expect(doc.data.rooms).toHaveLength(1)
    expect(doc.data.walls).toHaveLength(2)
    expect(new LooseWall(doc.data.walls[1]!).footprint().contains(p(500, 500))).toBe(true)
    expect(builder.drawWall(p(0, 0), p(4000, 0))).toMatchObject({ ok: false })
  })

  it('demolishes walls, walls openings up and places doors where clicked', () => {
    const { doc, builder } = build()
    builder.drawRoom(p(0, 0), p(4000, 3000))
    builder.drawRoom(p(4000, 0), p(7000, 5000))
    const shared = builder.wallNear(p(4010, 1500), 200)!
    expect(shared).toMatchObject({ kind: 'room' })

    const door = builder.placeOpening(shared, 'door')!
    expect(door.opening).toMatchObject({ kind: 'door', offset_mm: 1100 })
    expect(builder.placeOpening(shared, 'window')).toBeNull()
    builder.demolish(shared)
    expect(doc.data.rooms.flatMap(r => r.openings)).toHaveLength(0)

    builder.demolish(shared)
    expect(doc.data.rooms.flatMap(r => r.openings)).toMatchObject([{ kind: 'passage', width_mm: 2880 }])
  })

  it('moves a wall together with the room behind it', () => {
    const { doc, builder, rects } = build()
    builder.drawRoom(p(0, 0), p(4000, 3000))
    builder.drawRoom(p(4000, 0), p(7000, 3000))
    const [a, b] = doc.data.rooms
    doc.addOpeningAt(b!.uid, 'top', 'window', 2000)
    expect(builder.moveWall(a!.uid, 'right', 4600)).toBe(true)
    expect(rects()).toEqual([[0, 0, 4600, 3000], [4600, 0, 2400, 3000]])
    expect(b!.x_mm + b!.openings[0]!.offset_mm + b!.openings[0]!.width_mm / 2).toBe(6000)

    builder.moveWall(a!.uid, 'right', 99_000)
    expect(b!.width_mm).toBe(500)
    builder.drawRoom(p(0, 4000), p(3000, 6000))
    expect(builder.moveWall(a!.uid, 'bottom', 5000)).toBe(false)
  })
})

describe('PlanSnapper', () => {
  it('pulls to walls, then to the grid, and keeps walls straight or at 45°', () => {
    const { doc, builder } = build()
    builder.drawRoom(p(0, 0), p(3170, 3000))
    const snapper = new PlanSnapper(doc.data)
    expect(snapper.snap(p(3100, 4120))).toEqual(p(3170, 4100))
    expect(snapper.snap(p(3104, 4123), { free: true })).toEqual(p(3100, 4120))
    expect(snapper.wallEnd(p(0, 5000), p(2020, 5150))).toEqual(p(2000, 5000))
    expect(snapper.wallEnd(p(0, 5000), p(1040, 6010))).toEqual(p(1000, 6000))
  })
})
