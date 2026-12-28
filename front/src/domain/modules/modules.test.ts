import type { InsertableModule } from './insertion'
import { describe, expect, it } from 'vitest'
import { blankFurniture, FurnitureDocument } from '@/domain/furniture'
import { analyzeFurniture } from '@/engine'
import { boundingBox } from '@/lib/parts'
import { largerModulesSeed, moduleSeed, modulesSeed } from '@/test/fixtures/catalog'
import { materialsSeed } from '@/test/fixtures/materials'
import { analysisSeed } from '@/test/fixtures/settings'
import { emptyModule, furnitureFromModule, insertModule, moduleFrom, moduleInput, sectionOf, sharedModule, suitsRoom } from '.'

const materials = new Map(materialsSeed.map(m => [m.id, m]))
/** Advice that depends on the sheet's thickness and on where the furniture stands, not on how the module is built. */
const ADVICE = ['sag', 'tipping', 'anti_tip', 'short_screw', 'butt_joint', 'door_width']

function furnitureOf(...modules: InsertableModule[]): FurnitureDocument {
  const doc = new FurnitureDocument(blankFurniture())
  modules.forEach(module => insertModule(doc, module))

  return doc
}

const named = (...keys: string[]) => furnitureOf(...keys.map(moduleSeed))
const analyze = (doc: FurnitureDocument) => analyzeFurniture(doc.data, materials, analysisSeed)
const errors = (doc: FurnitureDocument) => analyze(doc).checks.filter(c => c.level === 'error').map(c => c.message)

describe('ready-made modules, as the API builds them', () => {
  const cases = [
    ...modulesSeed.map(module => [module.key, module, { door: 3, edge: 1.5 }] as const),
    // Bigger, in thicker sheets and with other gaps...
    ...largerModulesSeed.map(module => [`${module.key} (larger)`, module, { door: 4, edge: 2 }] as const),
  ]

  it.each(cases)('%s is held together, opens freely and has its size', (_, module, gaps) => {
    const analysis = analyzeFurniture(module, materials, { ...analysisSeed, gaps })
    const problems = analysis.checks.filter(c => c.level === 'error' || (c.level === 'warning' && !ADVICE.includes(c.code) && !c.id.startsWith('slide-load')))

    expect(problems.map(c => `${c.code}: ${c.message}`)).toEqual([])
    expect(boundingBox(module.parts)).toMatchObject({ width_mm: module.width_mm, height_mm: module.height_mm })
    expect(analysis.mechanisms).toHaveLength(module.mechanisms.length)
  })
})

describe('what is sent to save a module', () => {
  it('leaves the parts to the recipe, when there is one', () => {
    const module = moduleSeed('base-2-doors')
    expect(moduleInput(module)).toMatchObject({ recipe: module.recipe, parts: [], mechanisms: [], joint_overrides: [], rooms: module.rooms })

    const { parts } = module
    expect(moduleInput({ ...module, recipe: null })).toMatchObject({ recipe: null, parts })
  })

  it('is the drawing itself for one made by hand', () => {
    const { category: _, ...furniture } = furnitureFromModule(moduleSeed('base-open'))
    const details = { name: 'Meu', description: null, section: 'base' as const, rooms: ['kitchen'] }

    expect(moduleFrom({ ...furniture, category: 'cabinet' }, details)).toEqual({ ...furniture, ...details, recipe: null, material_id: null, back_material_id: null })
  })

  it('is something the API takes even with no parts yet', () => {
    const details = { name: 'Novo', description: null, section: 'wall' as const, rooms: [] }

    expect(emptyModule(details)).toMatchObject({ ...details, mounting: 'wall', width_mm: 1, height_mm: 1, depth_mm: 1, parts: [], recipe: null })
  })

  it('starts a furniture of the right category', () => {
    expect(furnitureFromModule(moduleSeed('base-open'))).toMatchObject({ category: 'cabinet', name: 'Módulo inferior' })
    expect(furnitureFromModule(moduleSeed('closet-shelves')).category).toBe('wardrobe')
    expect(furnitureFromModule(moduleSeed('desk-drawers')).category).toBe('other')
    expect(furnitureFromModule(moduleSeed('base-open'))).not.toHaveProperty('rooms')
  })
})

describe('modules in a furniture', () => {
  it('stand side by side on the floor, with the wall ones hung over them', () => {
    const doc = named('base-2-doors', 'base-3-drawers', 'wall-2-doors', 'wall-hood')
    const sides = doc.parts.filter(p => p.name === 'Lateral esquerda')

    // The hood cabinet is lower, and its top lines up with its neighbour's...
    expect(sides.map(p => [p.x_mm, p.y_mm])).toEqual([[0, 0], [800, 0], [0, 1400], [800, 1750]])
    expect(doc.data.mounting).toBe('floor_wall')
    expect(errors(doc)).toEqual([])
  })

  it('go under a furniture that hangs on the wall', () => {
    const doc = named('wall-door')
    expect(doc.data).toMatchObject({ mounting: 'wall' })
    insertModule(doc, moduleSeed('base-door'))

    expect(doc.data.mounting).toBe('floor_wall')
    expect(doc.parts.filter(p => p.name === 'Lateral esquerda').map(p => [p.x_mm, p.y_mm])).toEqual([[0, 1400], [0, 0]])
    expect(errors(doc)).toEqual([])
  })

  it('are bolted to the one beside, with nothing to warn about where they meet', () => {
    const doc = named('base-door', 'base-door', 'base-door')
    expect(doc.data.joint_overrides.filter(o => o.method === 'bolts')).toHaveLength(2)
    expect(doc.data.joint_overrides.filter(o => o.method === 'none')).toHaveLength(2)

    const { checks, joints } = analyze(doc)
    expect(checks.filter(c => c.level !== 'info')).toEqual([])
    expect(joints.filter(j => j.method === 'bolts')).toHaveLength(2)
  })

  it('are fixed to the wall each on its own when nothing holds them together', () => {
    for (const keys of [['living-tv-panel', 'wall-open'], ['wall-open', 'slat-panel'], ['tool-panel', 'tool-panel'], ['tool-cabinet', 'tool-panel']]) {
      const { checks, joints } = analyze(named(...keys))
      expect(checks.filter(c => c.level === 'error'), keys.join(' + ')).toEqual([])
      expect(joints.filter(j => j.b === 'wall').length, keys.join(' + ')).toBeGreaterThan(1)
    }
  })

  it('leave room for the doors next to an open one', () => {
    for (const [open, closed] of [['base-open', 'base-door'], ['base-bottles', 'base-2-doors'], ['wall-open', 'wall-door']] as const) {
      for (const keys of [[open, closed], [closed, open]])
        expect(analyze(named(...keys)).checks.filter(c => c.code === 'door_gap'), keys.join(' + ')).toEqual([])
    }
  })

  it('tell their parts apart', () => {
    const doc = named('base-door', 'base-door')
    const names = new Set(doc.parts.map(p => p.module!.name))
    expect([...names]).toEqual(['Inferior 1 porta', 'Inferior 1 porta 2'])

    const [first] = doc.parts
    expect(sharedModule(doc.parts.filter(p => p.module!.uid === first!.module!.uid))).toEqual(first!.module)
    expect(sharedModule(doc.parts)).toBeNull()
    expect(sharedModule([])).toBeNull()
  })

  it('bring new uids, joint settings and hardware', () => {
    const slats = { ...moduleSeed('slat-panel'), accessories: [{ material_id: 9, quantity: 2 }] }
    const { data, parts } = furnitureOf(slats, slats)
    const uids = new Set(parts.map(p => p.uid))

    expect(uids.size).toBe(parts.length)
    expect(data.joint_overrides.filter(o => o.method === 'nails')).toHaveLength(slats.joint_overrides.length * 2)
    expect(data.joint_overrides.every(o => o.key.split('|').every(uid => uids.has(uid)))).toBe(true)
    expect(data.accessories).toEqual([{ material_id: 9, quantity: 4 }])
  })

  it('can be taken from it again: the parts, their doors and drawers, moved to the origin', () => {
    const doc = named('base-2-doors', 'base-3-drawers')
    const second = doc.parts.filter(p => p.x_mm >= 800)
    const module = doc.toModule(second.map(p => p.uid))

    expect(module.parts).toHaveLength(second.length)
    expect(module.parts.every(p => p.module === null)).toBe(true)
    expect(module.mechanisms).toHaveLength(3)
    expect(Math.min(...module.parts.map(p => p.x_mm))).toBe(0)
    expect(module).toMatchObject({ width_mm: 600, height_mm: 720 })
    // The original stays as it was...
    expect(doc.parts.find(p => p.uid === second[0]!.uid)!.x_mm).toBeGreaterThanOrEqual(800)
  })
})

describe('where modules belong', () => {
  it('guesses the section of what the user drew', () => {
    expect(sectionOf({ mounting: 'wall', height_mm: 700 })).toBe('wall')
    expect(sectionOf({ mounting: 'floor_wall', height_mm: 2100 })).toBe('tall')
    expect(sectionOf({ mounting: 'floor_wall', height_mm: 720 })).toBe('base')
    expect(sectionOf({ mounting: 'floor', height_mm: 750 })).toBe('standalone')
  })

  it('offers what has no rooms in all of them', () => {
    expect(suitsRoom([], 'workshop')).toBe(true)
    expect(suitsRoom(['kitchen'], 'workshop')).toBe(false)
    expect(suitsRoom(['kitchen'], 'all')).toBe(true)
  })
})
