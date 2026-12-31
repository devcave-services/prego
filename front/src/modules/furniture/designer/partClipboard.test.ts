import { describe, expect, it } from 'vitest'
import { FurnitureDocument } from '@/domain/furniture'
import { furnitureExample } from '@/test/fixtures/catalog'
import { partClipboard } from './partClipboard'

const positions = (parts: Array<{ x_mm: number, y_mm: number, z_mm: number }>) => parts.map(p => [p.x_mm, p.y_mm, p.z_mm])

describe('pasting parts', () => {
  it('lands exactly on the original when asked to, without moving the next paste further away', () => {
    const doc = new FurnitureDocument(furnitureExample('Armário 2 portas'))
    const originals = doc.parts.slice(0, 2)
    const total = doc.parts.length
    partClipboard.copy(doc, originals.map(p => p.uid))

    const first = partClipboard.paste(doc, { inPlace: true })
    const second = partClipboard.paste(doc, { inPlace: true })
    const beside = partClipboard.paste(doc)

    expect(positions(first)).toEqual(positions(originals))
    expect(positions(second)).toEqual(positions(originals))
    expect(positions(beside)).toEqual(positions(originals).map(([x, y, z]) => [x! + 50, y, z]))
    expect(new Set(doc.parts.map(p => p.uid)).size).toBe(total + 6)
  })
})
