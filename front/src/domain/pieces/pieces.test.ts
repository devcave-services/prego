import type { Builder } from './PiecePlacer'
import type { BuildRequest } from '@/api'
import type { FurniturePart } from '@/types'
import { describe, expect, it, vi } from 'vitest'
import { blankFurniture, FurnitureDocument } from '@/domain/furniture'
import { insertModule } from '@/domain/modules'
import { makePart } from '@/lib/parts'
import { moduleSeed, pieceSeed, piecesSeed } from '@/test/fixtures/catalog'
import { FurnitureSpace, numberedAfter, PiecePlacer, PlacementError, sketchPiece } from '.'

const BOARD = 15
/** Thin along X, Y or Z. */
const THIN_AXIS: Record<string, 0 | 1 | 2> = { side: 0, divider: 0, back: 2, front: 2, bay: 2, facing: 2 }

/** Stands in for the API: every piece is one board across the space it was given. */
const boards: Builder = async orders => orders.map((order) => {
  const piece = piecesSeed.find(p => p.id === order.piece_id)!
  const size = [order.width_mm, order.height_mm, order.depth_mm]
  size[THIN_AXIS[piece.placement] ?? 1] = BOARD
  const [width_mm, height_mm, depth_mm] = size as [number, number, number]

  return { parts: [makePart({ name: piece.name, material_id: 1, width_mm, height_mm, depth_mm, x_mm: 0, y_mm: 0, z_mm: 0 })], mechanisms: [], joint_overrides: [] }
})

const kitchen = (...keys: string[]) => {
  const doc = new FurnitureDocument(blankFurniture())
  keys.forEach(key => insertModule(doc, moduleSeed(key)))

  return doc
}

const place = (key: string, parts: FurniturePart[], build = boards) => new PiecePlacer(build).place(pieceSeed(key), parts)
const board = (name: string, size: [number, number, number], at: [number, number, number]) =>
  makePart({ name, material_id: 1, width_mm: size[0], height_mm: size[1], depth_mm: size[2], x_mm: at[0], y_mm: at[1], z_mm: at[2] })

/** The orders a piece makes for its spots. */
async function ordersFor(key: string, parts: FurniturePart[]): Promise<BuildRequest[]> {
  const build = vi.fn(boards)
  await place(key, parts, build)

  return build.mock.calls[0]![0]
}

describe('the space in a furniture', () => {
  it('is the bay between the sides, in front of the back and over the base', () => {
    const { bay } = new FurnitureSpace(moduleSeed('base-door').parts)

    expect(bay!.min).toEqual([15, 15, 6])
    expect(bay!.max[0]).toBe(385)
    expect(bay!.max[1]).toBeGreaterThan(600)
  })

  it('gives the tallest gap no shelf takes', () => {
    const parts = [
      board('Lateral esquerda', [15, 700, 300], [0, 0, 0]),
      board('Lateral direita', [15, 700, 300], [585, 0, 0]),
      { ...board('Prateleira', [570, 15, 300], [15, 200, 0]), role: 'shelf' as const },
    ]

    expect(new FurnitureSpace(parts).gap).toEqual({ min: [15, 215, 0], max: [585, 700, 300] })
    expect(new FurnitureSpace(parts.slice(0, 1)).bay).toBeNull()
  })

  it('is made of runs of low cabinets, on each side of a tower', () => {
    const runs = new FurnitureSpace(kitchen('base-2-doors', 'tall-oven', 'base-3-drawers', 'wall-door').parts).counters

    expect(runs.map(run => [run.min[0], run.max[0], run.max[1]])).toEqual([[0, 800, 720], [1400, 2000, 720]])
  })
})

describe('placing a piece', () => {
  it('puts a shelf halfway up, between the sides and in front of the back', async () => {
    const { parts: [shelf] } = await place('shelf', [
      board('Lateral esquerda', [15, 700, 300], [0, 0, 0]),
      board('Lateral direita', [15, 700, 300], [585, 0, 0]),
      { ...board('Fundo', [600, 700, 6], [0, 0, 0]), role: 'back' as const },
    ])

    expect(shelf).toMatchObject({ x_mm: 15, width_mm: 570, z_mm: 6, depth_mm: 294 })
    expect(shelf!.y_mm).toBe(343)
  })

  it('asks for a pair of doors on a wide cabinet: the second one takes the other half', async () => {
    const { parts } = moduleSeed('base-open')
    const wide = parts.map(p => (p.name === 'Lateral direita' ? { ...p, x_mm: 785 } : p.width_mm > 400 ? { ...p, width_mm: p.width_mm + 200 } : p))
    const [first] = await ordersFor('door', wide)
    expect(first).toMatchObject({ width_mm: 400, params: { beside_right: 1 } })

    const { parts: [door] } = await place('door', wide)
    const [second] = await ordersFor('door', [...wide, { ...door!, role: 'door' }])
    expect(second).toMatchObject({ width_mm: 400, params: { beside_left: 1 } })
  })

  it('puts one counter on each run of low cabinets', async () => {
    const { parts } = await place('countertop', kitchen('base-2-doors', 'tall-oven', 'base-3-drawers').parts)

    expect(parts.map(p => [p.x_mm, p.width_mm, p.y_mm])).toEqual([[0, 800, 720], [1400, 600, 720]])
  })

  it('raises the furniture instead of going under the floor, and moves it forward instead of into the wall', async () => {
    const { parts } = moduleSeed('base-door')

    expect(await place('plinth', parts)).toMatchObject({ lifted: BOARD, shifted: 0, parts: [{ y_mm: 0 }] })
    expect(await place('back', parts)).toMatchObject({ lifted: 0, shifted: BOARD, parts: [{ z_mm: 0 }] })
  })

  it('completes the sides: the second one stands where the furniture is as wide as usual', async () => {
    const { parts: [left] } = await place('side', [])
    const { parts: [right] } = await place('side', [left!])

    expect(left).toMatchObject({ x_mm: 0, y_mm: 0 })
    expect(right!.x_mm + right!.width_mm).toBe(600)
  })

  it('tells what is missing: the sides, or a material', async () => {
    await expect(place('drawer', [])).rejects.toThrow(/laterais/)
    await expect(place('glass_door', moduleSeed('base-open').parts, async orders => orders.map(() => ({ error: 'Cadastre uma chapa de vidro' })))).rejects.toThrow(PlacementError)
  })

  it.each(piecesSeed.map(p => [p.key]))('draws %s on a sample furniture', async (key) => {
    const shape = await sketchPiece(pieceSeed(key), new PiecePlacer(boards))

    expect(shape!.faces.some(f => f.tone === 'piece')).toBe(true)
    expect(shape!.faces.every(f => !f.d.includes('NaN'))).toBe(true)
  })
})

describe('numbering', () => {
  const names = (...list: string[]) => list.map(name => board(name, [1, 1, 1], [0, 0, 0]))
  const numbered = (existing: string[], added: string[]) => numberedAfter(names(...existing), names(...added)).map(p => p.name)

  it('counts on from the parts of the same name', () => {
    expect(numbered([], ['Rodabanca'])).toEqual(['Rodabanca'])
    expect(numbered([], ['Porta', 'Porta'])).toEqual(['Porta 1', 'Porta 2'])
    expect(numbered(['Porta', 'Base'], ['Porta'])).toEqual(['Porta 2'])
  })

  it('never repeats a number when one was deleted', () => {
    expect(numbered(['Porta 1', 'Porta 3'], ['Porta'])).toEqual(['Porta 4'])
  })
})
