import type { LibraryModel, SceneObject } from '@/types'
import { describe, expect, it } from 'vitest'
import { SceneObjects, scaled, searchLibrary } from '.'

const vase = { id: 7, name: 'Vaso', width_mm: 200, height_mm: 300, depth_mm: 200 }

describe('imported models in a scene', () => {
  it('keeps its proportions when one size changes', () => {
    const items: SceneObject[] = []
    const objects = new SceneObjects(items)
    const { uid } = objects.add(vase, { x_mm: 0, y_mm: 0, z_mm: 0 })
    objects.resize(uid, 'height_mm', 600)
    expect(items[0]).toMatchObject({ model_id: 7, width_mm: 400, height_mm: 600, depth_mm: 400 })
  })

  it('stays within what the API accepts', () => {
    expect(scaled(vase, 1e6)).toEqual({ width_mm: 13333.3, height_mm: 20000, depth_mm: 13333.3 })
    expect(scaled(vase, 1e-9).width_mm).toBe(1)
    const items: SceneObject[] = []
    const objects = new SceneObjects(items)
    objects.update(objects.add(vase, { x_mm: 0, y_mm: 0, z_mm: 0 }).uid, { y_mm: -50, rotation_deg: 270 })
    expect(items[0]).toMatchObject({ y_mm: 0, rotation_deg: -90 })
  })

  it('clones beside the original and removes in place', () => {
    const items: SceneObject[] = []
    const objects = new SceneObjects(items)
    const first = objects.add(vase, { x_mm: 0, y_mm: 0, z_mm: 0 })
    expect(objects.duplicate(first.uid)!.x_mm).toBe(250)
    objects.remove(first.uid)
    expect(items).toHaveLength(1)
  })
})

describe('searching the library', () => {
  const model = (name: string, categories: string[], tags: string[] = []) => ({ id: name, name, categories, tags }) as unknown as LibraryModel
  const all = [model('Arm Chair 01', ['seating'], ['couch']), model('Potted Plant 02', ['potted plants']), model('Desk Lamp', ['lighting'])]
  const names = (query: string, group: string | null = null) => searchLibrary(all, query, group).map(m => m.name)

  it('understands Portuguese, with or without accents and plurals', () => {
    expect(names('cadeiras')).toEqual(['Arm Chair 01'])
    expect(names('luminária')).toEqual(['Desk Lamp'])
    expect(names('sofá')).toEqual(['Arm Chair 01'])
    expect(names('chair')).toEqual(['Arm Chair 01'])
    expect(names('foguete')).toEqual([])
  })

  it('filters by group', () => {
    expect(names('', 'plants')).toEqual(['Potted Plant 02'])
    expect(names('lamp', 'plants')).toEqual([])
  })
})
