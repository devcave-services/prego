import type { FurnitureInput } from '@/types'
import { describe, expect, it } from 'vitest'
import { clone } from '@/stores'
import { furnitureSeed } from '@/test/fixtures/furniture'
import { materialsSeed, MDF_FREIJO_18 } from '@/test/fixtures/materials'
import { FurnitureDocument } from './FurnitureDocument'
import { blankFurniture, jointKey } from './input'

const wardrobe = () => new FurnitureDocument(clone(furnitureSeed.find(f => f.name === 'Armário 2 portas')!) as FurnitureInput)

describe('furniture document', () => {
  it('saves a furniture without parts as 1 mm, since the API needs a size', () => {
    expect(new FurnitureDocument(blankFurniture()).toInput()).toMatchObject({ width_mm: 1, height_mm: 1, depth_mm: 1 })
    expect(wardrobe().toInput().width_mm).toBeGreaterThan(1)
  })

  it('removing a part drops its hinge and the joint settings that name it', () => {
    const doc = wardrobe()
    const door = doc.parts.find(p => p.role === 'door')!
    const side = doc.parts.find(p => p.name === 'Lateral esquerda')!
    doc.setOverride(jointKey(door.uid, side.uid), { count: 4 })
    const hinges = doc.data.mechanisms.length

    doc.removePart(door.uid)

    expect(doc.part(door.uid)).toBeUndefined()
    expect(doc.data.mechanisms).toHaveLength(hinges - 1)
    expect(doc.data.joint_overrides).toEqual([])
  })

  it('keeps an override only while something is set on it', () => {
    const doc = wardrobe()
    const key = jointKey(doc.parts[0]!.uid, doc.parts[1]!.uid)

    doc.setOverride(key, { method: 'dowels', count: 3 })
    expect(doc.override(key)).toEqual({ key, method: 'dowels', count: 3, diameter_mm: null, length_mm: null })

    doc.setOverride(key, { method: null })
    expect(doc.override(key)?.count).toBe(3)

    doc.setOverride(key, { count: null })
    expect(doc.override(key)).toBeUndefined()
  })

  it('splits an oversize door into pieces that keep opening together', () => {
    const doc = wardrobe()
    const door = doc.parts.find(p => p.role === 'door')!
    door.height_mm = 3000
    const material = materialsSeed.find(m => m.id === MDF_FREIJO_18)!

    const pieces = doc.splitPart(door.uid, material)

    expect(pieces.length).toBeGreaterThan(1)
    expect(doc.mechanismOf(pieces[0]!.uid)?.part_uids).toEqual(pieces.map(p => p.uid))
  })

  it('lifts and pushes the existing parts to make room for new ones', () => {
    const doc = wardrobe()
    const before = doc.parts.map(p => [p.y_mm, p.z_mm])

    doc.addParts([], [], { y: 150, z: 6 })

    expect(doc.parts.map(p => [p.y_mm, p.z_mm])).toEqual(before.map(([y, z]) => [y! + 150, z! + 6]))
  })

  it('clones several parts together with the hinge that moves them', () => {
    const doc = wardrobe()
    const mechanism = doc.data.mechanisms[0]!
    const copies = doc.duplicateParts(mechanism.part_uids)

    expect(copies).toHaveLength(mechanism.part_uids.length)
    expect(doc.data.mechanisms.at(-1)).toMatchObject({ kind: 'hinge', part_uids: copies.map(p => p.uid) })
    expect(doc.data.mechanisms.at(-1)!.uid).not.toBe(mechanism.uid)
  })

  it('moves several parts by the same offset, stopping them together at the floor', () => {
    const doc = wardrobe()
    const [a, b] = [doc.parts[0]!, doc.parts.find(p => p.y_mm > 100)!]
    const gap = b.y_mm - a.y_mm
    const x = [a.x_mm, b.x_mm]

    doc.moveParts([a.uid, b.uid], [25, -5000, 0])

    expect([a.x_mm, b.x_mm]).toEqual(x.map(v => v + 25))
    expect(Math.min(a.y_mm, b.y_mm)).toBe(0)
    expect(b.y_mm - a.y_mm).toBe(gap)
  })

  it('sets a size on several parts, leaving out those whose thickness it would be', () => {
    const doc = wardrobe()
    const side = doc.parts.find(p => p.name === 'Lateral esquerda')!
    const shelf = doc.parts.find(p => p.name === 'Prateleira 1')!
    const thickness = side.width_mm

    doc.resizeParts([side.uid, shelf.uid], 0, 500, new Map(materialsSeed.map(m => [m.id, m])))

    expect(doc.part(side.uid)!.width_mm).toBe(thickness)
    expect(doc.part(shelf.uid)!.width_mm).toBe(500)
  })

  it('pastes copied parts in another furniture, with the hinge that moves them', () => {
    const source = wardrobe()
    const hinge = source.data.mechanisms.find(m => m.kind === 'hinge')!
    const clip = source.copyParts(hinge.part_uids)
    source.removeParts(hinge.part_uids)

    const target = wardrobe()
    const before = target.parts.length
    const first = target.pasteParts(clip, 50)
    const second = target.pasteParts(clip, 100)

    expect(target.parts).toHaveLength(before + 2 * clip.parts.length)
    expect(second[0]!.x_mm - first[0]!.x_mm).toBe(50)
    expect(target.data.mechanisms.at(-1)!.part_uids).toEqual(second.map(p => p.uid))
  })

  it('names a copy of a copy once', () => {
    const doc = wardrobe()
    const [copy] = doc.duplicateParts([doc.parts[0]!.uid])
    const [again] = doc.duplicateParts([copy!.uid])

    expect(again!.name).toBe(copy!.name)
  })
})
