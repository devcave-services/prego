import type { BuiltModule, FurnitureCategory, FurnitureInput, FurnitureModuleInput, ModuleSection, Mounting } from '@/types'
import { blankFurniture, FurnitureDocument, toFurnitureInput } from '@/domain/furniture'

/** What tells one module from another in the lists. */
export type ModuleDetails = Pick<FurnitureModuleInput, 'name' | 'description' | 'section' | 'rooms'>

/** Key of a room type, or all of them. */
export type RoomFilter = string | 'all'

/** Sizes a module can be made in; below them the parts stop making sense. */
export const MODULE_SIZE_LIMITS = { min: 150, max: 6000 }

export const SECTION_MOUNTING: Record<ModuleSection, Mounting> = {
  base: 'floor_wall',
  wall: 'wall',
  tall: 'floor_wall',
  standalone: 'floor',
}

/** Taller than this it's a tower. */
const TALL_MM = 1200

/** A module of fixed parts: the furniture, or some of its parts (see `FurnitureDocument.toModule`). */
export function moduleFrom({ category: _, ...input }: FurnitureInput, details: ModuleDetails): FurnitureModuleInput {
  return { ...input, ...details, recipe: null, material_id: null, back_material_id: null }
}

/** A module with nothing in it yet, to be drawn in the designer. */
export function emptyModule(details: ModuleDetails): FurnitureModuleInput {
  const blank = new FurnitureDocument({ ...blankFurniture(), mounting: SECTION_MOUNTING[details.section] })

  return moduleFrom(blank.toInput(), details)
}

/** What is sent back to the API to save a module; one with a recipe makes its own parts. */
export function moduleInput(module: BuiltModule): FurnitureModuleInput {
  const { name, description, section, rooms, recipe, material_id, back_material_id } = module
  const fixed = moduleFrom(toFurnitureInput({ ...module, category: 'other' }), { name, description, section, rooms: [...rooms] })

  return recipe ? { ...fixed, recipe, material_id, back_material_id, parts: [], mechanisms: [], joint_overrides: [] } : fixed
}

/** A new piece of furniture that starts as a copy of the module. */
export function furnitureFromModule(module: BuiltModule): FurnitureInput {
  return { ...toFurnitureInput({ ...module, category: categoryOf(module) }), name: module.name }
}

/** The section a piece drawn by the user most likely belongs to. */
export function sectionOf({ mounting, height_mm }: Pick<FurnitureInput, 'mounting' | 'height_mm'>): ModuleSection {
  if (mounting === 'wall')
    return 'wall'
  if (height_mm > TALL_MM)
    return 'tall'

  return mounting === 'floor_wall' ? 'base' : 'standalone'
}

/** Whether something meant for these rooms is offered in one of them; without rooms it is for all. */
export function suitsRoom(rooms: string[], room: RoomFilter): boolean {
  return room === 'all' || !rooms.length || rooms.includes(room)
}

function categoryOf({ section, rooms }: BuiltModule): FurnitureCategory {
  if (section === 'standalone')
    return 'other'

  return rooms.includes('wardrobe') ? 'wardrobe' : 'cabinet'
}
