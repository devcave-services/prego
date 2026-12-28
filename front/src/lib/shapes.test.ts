import type { ShapeBox } from './shapes'
import { describe, expect, it } from 'vitest'
import { modulesSeed } from '@/test/fixtures/catalog'
import { materialsSeed } from '@/test/fixtures/materials'
import { drawShape, moduleShape } from './shapes'

const materials = new Map(materialsSeed.map(m => [m.id, m]))
const box = (at: ShapeBox['at'], size: ShapeBox['size'], tone: ShapeBox['tone'] = 'panel'): ShapeBox => ({ at, size, tone })

describe('drawings of pieces and modules', () => {
  it('draws every ready-made module, differently from the others', () => {
    const drawings = modulesSeed.map(m => JSON.stringify(moduleShape(m, materials)))

    expect(drawings.every(d => !d.includes('NaN') && !d.includes('null'))).toBe(true)
    expect(new Set(drawings).size).toBe(drawings.length)
  })

  it('has nothing to draw of an empty module', () => {
    expect(moduleShape({ parts: [], mechanisms: [] }, materials)).toBeNull()
  })

  it('gives each door and drawer of a module a handle', () => {
    const handles = (key: string) => moduleShape(modulesSeed.find(m => m.key === key)!, materials)!.faces.filter(f => f.side === 'handle').length

    expect(handles('base-2-doors')).toBe(2)
    expect(handles('base-3-drawers')).toBe(3)
    expect(handles('base-open')).toBe(0)
  })

  it('paints what is in front, above or to the right last', () => {
    const last = (boxes: ShapeBox[]) => drawShape(boxes).faces.at(-1)!.tone

    expect(last([box([0, 0, 100], [100, 100, 10], 'front'), box([0, 0, 0], [100, 100, 100])])).toBe('front')
    expect(last([box([0, 100, 0], [100, 10, 100], 'front'), box([0, 0, 0], [100, 100, 100])])).toBe('front')
    expect(last([box([100, 0, 0], [10, 100, 100], 'front'), box([0, 0, 0], [100, 100, 100])])).toBe('front')
  })

  it('draws fewer slats when they would run together, and as wide a row', () => {
    const slats = Array.from({ length: 60 }, (_, i) => box([i * 20, 0, 0], [15, 1200, 15]))
    const fronts = drawShape(slats).faces.filter(f => f.side === 'front')
    expect(fronts.length).toBeGreaterThan(4)
    expect(fronts.length).toBeLessThan(30)

    const xs = fronts.flatMap(f => [...f.d.matchAll(/[ML](\S+)/g)].map(m => Number(m[1])))
    expect(Math.max(...xs)).toBeGreaterThan(95)
  })
})
